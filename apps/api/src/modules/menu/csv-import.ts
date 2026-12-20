/**
 * Menu CSV import: parsing, validation and planning.
 *
 * Deliberately pure — no Prisma, no HTTP. All the rules that can be wrong live
 * here (what a valid price is, which rows collide, what counts as a change), so
 * they are testable without a database. The service does the writing.
 *
 * Shape of the file:
 *
 *   category,name,price,description,available,imageUrl
 *   Burgers,Veg Burger,10.00,Salad and sauce,true,https://...
 *
 * category, name and price are required. Everything else is optional.
 */

export interface MenuCsvRow {
  /** 1-based line number in the ORIGINAL file, so errors point at what the operator sees. */
  line: number;
  category: string;
  name: string;
  price: number;
  description?: string;
  isAvailable: boolean;
  imageUrl?: string;
  /** Group NAMES from the pipe-separated `modifierGroups` column. Resolved to
   *  ids against the modifier file at import time. */
  modifierGroups?: string[];
}

export interface RowError {
  line: number;
  /** The offending column, when it can be pinned to one. */
  column?: string;
  message: string;
}

export type RowAction = "create" | "update" | "unchanged";

export interface PlannedRow {
  line: number;
  action: RowAction;
  category: string;
  name: string;
  price: number;
  /** Set when the category does not exist yet and will be created. */
  createsCategory: boolean;
  /** Human-readable diff for an update, e.g. ["price 10.00 -> 12.50"]. */
  changes: string[];
  /** Existing item id, when updating. */
  menuItemId?: string;
}

export interface ImportPlan {
  rows: PlannedRow[];
  errors: RowError[];
  categoriesToCreate: string[];
  summary: {
    total: number;
    create: number;
    update: number;
    unchanged: number;
    failed: number;
  };
}

/** Columns we understand. Unknown columns are ignored, not an error. */
const REQUIRED_COLUMNS = ["category", "name", "price"] as const;

/**
 * RFC 4180-ish CSV parser.
 *
 * Hand-written rather than pulling a dependency, because the hard parts are few
 * and well defined: quoted fields containing commas or newlines, doubled quotes
 * as an escape, CRLF, and a UTF-8 BOM from Excel. Excel is what an operator
 * will actually use, and it emits all four.
 */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (i < text.length) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'; // escaped quote
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ",") {
      endField();
      i++;
      continue;
    }
    if (ch === "\r") {
      // Swallow CR; the LF that follows ends the row.
      i++;
      continue;
    }
    if (ch === "\n") {
      endRow();
      i++;
      continue;
    }
    field += ch;
    i++;
  }

  // Trailing field/row, unless the file ended on a newline.
  if (field.length > 0 || row.length > 0) endRow();

  // Drop entirely blank lines — a trailing newline is normal, not a row.
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/**
 * Money parsing, deliberately strict.
 *
 * Accepts "10", "10.5", "₹250.00", "Rs. 250", "$10.50", " 12.00 ". Rejects "ten", "1.2.3", negatives
 * and anything with more than two decimals — a price that silently rounds is a
 * price the customer is charged wrongly.
 */
export function parsePrice(raw: string): { value: number } | { error: string } {
  const cleaned = String(raw ?? "").trim().replace(/^(?:₹|Rs\.?\s*|\$)/i, "").replace(/,/g, "");
  if (cleaned === "") return { error: "price is required" };
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return { error: `"${raw}" is not a valid price (expected e.g. 10 or 10.50)` };
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return { error: `"${raw}" is not a valid price` };
  if (value > 100000) return { error: `price ${value} looks wrong — over ₹100000` };
  return { value };
}

/** "true"/"yes"/"1"/"y" → true. Blank defaults to available. */
export function parseAvailable(raw: string | undefined): boolean {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "") return true;
  return ["true", "yes", "y", "1", "available", "in stock"].includes(s);
}

/** Case- and whitespace-insensitive key used to match rows to existing records. */
export function matchKey(category: string, name: string): string {
  return `${category.trim().toLowerCase()}||${name.trim().toLowerCase()}`;
}

export interface ParseResult {
  rows: MenuCsvRow[];
  errors: RowError[];
}

/**
 * Parses and validates the file into typed rows.
 *
 * A row that fails validation is reported and skipped — the rest still import.
 * "Row 14 is missing a price" is actionable; "import failed" is not.
 */
export function parseMenuCsv(input: string): ParseResult {
  const table = parseCsv(input);
  const errors: RowError[] = [];

  if (table.length === 0) {
    return { rows: [], errors: [{ line: 0, message: "The file is empty." }] };
  }

  const header = table[0].map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length > 0) {
    return {
      rows: [],
      errors: [
        {
          line: 1,
          message:
            `Missing required column(s): ${missing.join(", ")}. ` +
            `Expected a header row with at least: ${REQUIRED_COLUMNS.join(", ")}.`,
        },
      ],
    };
  }

  const idx = (name: string) => header.indexOf(name);
  const col = (r: string[], name: string) => {
    const i = idx(name);
    return i === -1 ? "" : (r[i] ?? "").trim();
  };

  const rows: MenuCsvRow[] = [];
  const seen = new Map<string, number>();

  for (let r = 1; r < table.length; r++) {
    const line = r + 1; // 1-based, counting the header
    const raw = table[r];

    const category = col(raw, "category");
    const name = col(raw, "name");

    if (!category) {
      errors.push({ line, column: "category", message: "category is required" });
      continue;
    }
    if (!name) {
      errors.push({ line, column: "name", message: "name is required" });
      continue;
    }

    const price = parsePrice(col(raw, "price"));
    if ("error" in price) {
      errors.push({ line, column: "price", message: price.error });
      continue;
    }

    // A file that lists the same item twice would otherwise apply both, and the
    // last one would silently win.
    const key = matchKey(category, name);
    const firstSeen = seen.get(key);
    if (firstSeen !== undefined) {
      errors.push({
        line,
        message: `duplicate of "${category} / ${name}" on line ${firstSeen} — remove one`,
      });
      continue;
    }
    seen.set(key, line);

    rows.push({
      line,
      category,
      name,
      price: price.value,
      description: col(raw, "description") || undefined,
      isAvailable: parseAvailable(col(raw, "available")),
      imageUrl: col(raw, "imageurl") || col(raw, "image") || undefined,
      modifierGroups: parseGroupList(col(raw, "modifiergroups") || col(raw, "modifiers")),
    });
  }

  return { rows, errors };
}

/** "Protein Choice | Salad Choice 1" -> ["Protein Choice", "Salad Choice 1"] */
export function parseGroupList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Modifier groups
// ---------------------------------------------------------------------------

/**
 * Shape of the modifier file:
 *
 *   groupId,groupName,required,minSelections,maxSelections,groupOrder,modifierName,priceAdjustment,modifierOrder
 *   grp_protein,Protein Choice,true,1,1,0,Chicken,0,0
 *   grp_protein,Protein Choice,true,1,1,0,Lamb,0,1
 *
 * One row per OPTION. Rows sharing a groupId belong to the same group — that is
 * what lets one group be attached to many items without repeating its options
 * once per item.
 */
export interface ModifierCsvRow {
  line: number;
  groupId: string;
  groupName: string;
  required: boolean;
  minSelections: number;
  maxSelections: number;
  groupOrder: number;
  modifierName: string;
  priceAdjustment: number;
  modifierOrder: number;
}

export interface ParsedGroup {
  groupId: string;
  name: string;
  required: boolean;
  minSelections: number;
  maxSelections: number;
  displayOrder: number;
  modifiers: Array<{ name: string; priceAdjustment: number; displayOrder: number }>;
}

const MODIFIER_REQUIRED_COLUMNS = ["groupname", "modifiername"] as const;

/** Placeholder left in the file for options the shop has not supplied yet. */
export const MODIFIER_TODO_SENTINEL = "TODO_ASK_STORE";

export function parseModifierCsv(input: string): {
  groups: ParsedGroup[];
  errors: RowError[];
} {
  const table = parseCsv(input);
  const errors: RowError[] = [];
  if (table.length === 0) return { groups: [], errors: [{ line: 0, message: "The file is empty." }] };

  const header = table[0].map((h) => h.trim().toLowerCase());
  const missing = MODIFIER_REQUIRED_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length > 0) {
    return {
      groups: [],
      errors: [{ line: 1, message: `missing required column(s): ${missing.join(", ")}` }],
    };
  }

  const col = (row: string[], name: string) => {
    const i = header.indexOf(name);
    return i === -1 ? "" : (row[i] ?? "").trim();
  };
  const int = (v: string, fallback: number) => {
    const n = Number(v);
    return Number.isInteger(n) ? n : fallback;
  };

  const byId = new Map<string, ParsedGroup>();

  for (let r = 1; r < table.length; r++) {
    const raw = table[r];
    const line = r + 1;
    if (raw.every((c) => c.trim() === "")) continue;

    const groupName = col(raw, "groupname");
    const modifierName = col(raw, "modifiername");
    if (!groupName) {
      errors.push({ line, column: "groupName", message: "groupName is required" });
      continue;
    }
    if (!modifierName) {
      errors.push({ line, column: "modifierName", message: "modifierName is required" });
      continue;
    }

    // The API rejects a negative priceAdjustment (@Min(0)). Catching it here
    // means the operator sees the offending line instead of a 400 halfway
    // through a partially-applied import.
    const priceAdjustment = Number(col(raw, "priceadjustment") || "0");
    if (!Number.isFinite(priceAdjustment) || priceAdjustment < 0) {
      errors.push({
        line,
        column: "priceAdjustment",
        message: `"${col(raw, "priceadjustment")}" is not a valid price adjustment — must be 0 or more`,
      });
      continue;
    }

    const groupId = col(raw, "groupid") || groupName.toLowerCase();
    let group = byId.get(groupId);
    if (!group) {
      group = {
        groupId,
        name: groupName,
        required: /^(true|yes|y|1)$/i.test(col(raw, "required") || "false"),
        minSelections: int(col(raw, "minselections"), 0),
        maxSelections: int(col(raw, "maxselections"), 1),
        displayOrder: int(col(raw, "grouporder"), byId.size),
        modifiers: [],
      };
      byId.set(groupId, group);
    }

    if (group.modifiers.some((m) => m.name.toLowerCase() === modifierName.toLowerCase())) {
      errors.push({ line, message: `duplicate option "${modifierName}" in group "${groupName}"` });
      continue;
    }

    group.modifiers.push({
      name: modifierName,
      priceAdjustment,
      displayOrder: int(col(raw, "modifierorder"), group.modifiers.length),
    });
  }

  // A required group whose only option is the placeholder would silently
  // auto-select that placeholder at checkout, putting "TODO_ASK_STORE" on a
  // kitchen ticket. Refuse it here.
  for (const g of byId.values()) {
    const real = g.modifiers.filter((m) => m.name !== MODIFIER_TODO_SENTINEL);
    if (real.length === 0) {
      errors.push({
        line: 0,
        message:
          `group "${g.name}" has no real options (only ${MODIFIER_TODO_SENTINEL}). ` +
          `Ask the store what the choices are before importing it.`,
      });
    }
  }

  return { groups: [...byId.values()], errors };
}

/**
 * Cross-check: every group an item references must exist in the modifier file.
 *
 * This is the check that matters most. checkout auto-selects the first option
 * of any required group, so importing items whose groups are missing does not
 * fail loudly — it quietly sells every Signature Wrap as whichever protein happens
 * to be first, regardless of what the caller asked for.
 */
export function findUndefinedGroups(
  itemRows: MenuCsvRow[],
  groups: ParsedGroup[],
): RowError[] {
  const defined = new Set(groups.map((g) => g.name.trim().toLowerCase()));
  const errors: RowError[] = [];
  for (const row of itemRows) {
    for (const name of row.modifierGroups ?? []) {
      if (!defined.has(name.trim().toLowerCase())) {
        errors.push({
          line: row.line,
          column: "modifierGroups",
          message: `"${name}" is not defined in the modifier file`,
        });
      }
    }
  }
  return errors;
}

export interface ExistingItem {
  id: string;
  name: string;
  categoryName: string;
  price: number;
  description?: string | null;
  isAvailable: boolean;
  imageUrl?: string | null;
}

/**
 * Builds the plan: what would be created, updated, or left alone.
 *
 * Nothing is written here. The same plan is what a dry run shows and what an
 * apply executes, so the preview cannot disagree with the outcome.
 */
export function buildImportPlan(
  parsed: ParseResult,
  existingItems: ExistingItem[],
  existingCategories: string[],
): ImportPlan {
  const byKey = new Map(existingItems.map((i) => [matchKey(i.categoryName, i.name), i]));
  const knownCategories = new Set(existingCategories.map((c) => c.trim().toLowerCase()));
  const newCategories = new Set<string>();

  const rows: PlannedRow[] = parsed.rows.map((row) => {
    const existing = byKey.get(matchKey(row.category, row.name));
    const categoryKnown = knownCategories.has(row.category.trim().toLowerCase());
    const createsCategory = !categoryKnown && !newCategories.has(row.category.trim().toLowerCase());
    if (!categoryKnown) newCategories.add(row.category.trim().toLowerCase());

    if (!existing) {
      return {
        line: row.line,
        action: "create",
        category: row.category,
        name: row.name,
        price: row.price,
        createsCategory,
        changes: [],
      };
    }

    // Only report fields the CSV actually carried. A blank description column
    // means "not specified", not "clear the description".
    const changes: string[] = [];
    if (Math.abs(Number(existing.price) - row.price) > 0.001) {
      changes.push(`price ${Number(existing.price).toFixed(2)} -> ${row.price.toFixed(2)}`);
    }
    if (existing.isAvailable !== row.isAvailable) {
      changes.push(`available ${existing.isAvailable} -> ${row.isAvailable}`);
    }
    if (row.description !== undefined && (existing.description ?? "") !== row.description) {
      changes.push("description changed");
    }
    if (row.imageUrl !== undefined && (existing.imageUrl ?? "") !== row.imageUrl) {
      changes.push("image changed");
    }

    return {
      line: row.line,
      action: changes.length === 0 ? "unchanged" : "update",
      category: row.category,
      name: row.name,
      price: row.price,
      createsCategory: false,
      changes,
      menuItemId: existing.id,
    };
  });

  const categoriesToCreate = rows.filter((r) => r.createsCategory).map((r) => r.category);

  return {
    rows,
    errors: parsed.errors,
    categoriesToCreate,
    summary: {
      total: rows.length + parsed.errors.length,
      create: rows.filter((r) => r.action === "create").length,
      update: rows.filter((r) => r.action === "update").length,
      unchanged: rows.filter((r) => r.action === "unchanged").length,
      failed: parsed.errors.length,
    },
  };
}
