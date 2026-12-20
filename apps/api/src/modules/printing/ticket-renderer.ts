/**
 * Renders a kitchen ticket as plain text.
 *
 * Deliberately pure and printer-free: rendering is the part with all the
 * business rules (allergies, modifiers, totals) and the part most likely to be
 * wrong, so it must be testable without hardware. The PrinterService turns this
 * text into ESC/POS; nothing here knows about a printer.
 */

export interface TicketModifier {
  modifierName: string;
  quantity: number;
}

export interface TicketItem {
  menuItemName: string;
  quantity: number;
  notes?: string | null;
  modifiers?: TicketModifier[];
}

export interface TicketOrder {
  orderNumber: string;
  type: string;
  source?: string | null;
  customerName: string;
  customerPhone?: string | null;
  createdAt: Date | string;
  estimatedPrepMinutes: number;
  subtotal: number | string;
  tax: number | string;
  total: number | string;
  notes?: string | null;
  items: TicketItem[];
}

/** Words that make an order note a safety issue rather than a preference. */
const ALLERGY_MARKERS = [
  "allerg",
  "anaphyla",
  "coeliac",
  "celiac",
  "intoleran",
  "gluten",
  "peanut",
  "nut ",
  "nuts",
  "shellfish",
  "dairy",
  "lactose",
  "sesame",
  "epipen",
];

export function looksLikeAllergy(note: string | null | undefined): boolean {
  if (!note) return false;
  const s = note.toLowerCase();
  return ALLERGY_MARKERS.some((m) => s.includes(m));
}

function money(v: number | string): string {
  const n = typeof v === "string" ? Number(v) : v;
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
}

function line(char: string, width: number): string {
  return char.repeat(width);
}

/** Left text, right text, padded to width. Truncates the left if it would collide. */
function pad(left: string, right: string, width: number): string {
  const space = width - right.length;
  const l = left.length > space - 1 ? `${left.slice(0, Math.max(0, space - 2))}…` : left;
  return l + " ".repeat(Math.max(1, width - l.length - right.length)) + right;
}

function center(text: string, width: number): string {
  if (text.length >= width) return text.slice(0, width);
  const left = Math.floor((width - text.length) / 2);
  return " ".repeat(left) + text;
}

function formatTime(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Builds the ticket. Layout priorities, in order, because a cook reads this in
 * about two seconds under time pressure:
 *   1. order number (how the order is called out)
 *   2. items and quantities
 *   3. allergies — banner-boxed so they cannot be skimmed past
 *   4. everything else
 */
export function renderTicket(order: TicketOrder, width = 48, businessName = "KITCHEN TICKET"): string {
  const out: string[] = [];

  const rawTitle = (businessName || "KITCHEN TICKET").trim().toUpperCase();
  const maxInner = Math.max(1, width - 8);
  const clippedTitle = rawTitle.length > maxInner ? `${rawTitle.slice(0, maxInner - 1)}…` : rawTitle;

  out.push(center(`*** ${clippedTitle} ***`, width));
  out.push(center(order.type === "DELIVERY" ? "DELIVERY" : "TAKEAWAY", width));
  out.push(line("=", width));
  out.push(center(`ORDER ${order.orderNumber}`, width));
  out.push(line("=", width));
  out.push(pad(formatTime(order.createdAt), `${order.estimatedPrepMinutes} min`, width));

  const via = order.source === "AI" ? "PHONE (voice)" : (order.source ?? "COUNTER");
  out.push(pad(order.customerName, via, width));
  if (order.customerPhone) out.push(order.customerPhone);

  out.push(line("-", width));

  for (const item of order.items) {
    out.push(pad(`${item.quantity} x ${item.menuItemName}`, "", width).trimEnd());

    for (const mod of item.modifiers ?? []) {
      const label = mod.quantity > 1 ? `${mod.quantity}x ${mod.modifierName}` : mod.modifierName;
      out.push(`    + ${label}`);
    }

    if (item.notes) {
      // Per-item notes are instructions to whoever is making THAT item, so they
      // sit under it rather than being collected at the bottom.
      out.push(`    >> ${item.notes.toUpperCase()}`);
    }
  }

  out.push(line("-", width));

  if (order.notes) {
    if (looksLikeAllergy(order.notes)) {
      // Boxed and shouted. A missed allergy note is the one failure on this
      // ticket that can put someone in hospital.
      out.push(line("*", width));
      out.push(center("!! ALLERGY / SAFETY !!", width));
      out.push(line("*", width));
      for (const chunk of wrap(order.notes.toUpperCase(), width)) out.push(chunk);
      out.push(line("*", width));
    } else {
      out.push("NOTES:");
      for (const chunk of wrap(order.notes, width)) out.push(chunk);
      out.push(line("-", width));
    }
  }

  out.push(pad("Subtotal", `Rs.${money(order.subtotal)}`, width));
  out.push(pad("Tax", `Rs.${money(order.tax)}`, width));
  out.push(pad("TOTAL", `Rs.${money(order.total)}`, width));
  out.push(center("PAY ON PICKUP", width));
  out.push("");

  return out.join("\n");
}

/** Hard-wraps to width, breaking on spaces where possible. */
export function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (word.length > width) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += width) lines.push(word.slice(i, i + width));
      continue;
    }
    if (!current) current = word;
    else if (current.length + 1 + word.length <= width) current += ` ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}
