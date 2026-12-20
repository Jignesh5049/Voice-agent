import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseCsv,
  parsePrice,
  parseAvailable,
  parseMenuCsv,
  buildImportPlan,
  matchKey,
  ExistingItem,
} from "./csv-import";

const HEADER = "category,name,price,description,available,imageUrl";

describe("parseCsv", () => {
  it("handles quoted fields containing commas", () => {
    // "Salad, sauce and chips" is one field, not three. Getting this wrong
    // shifts every later column and silently imports garbage.
    const rows = parseCsv(`a,b,c\n1,"Salad, sauce and chips",3`);
    assert.deepEqual(rows[1], ["1", "Salad, sauce and chips", "3"]);
  });

  it("handles doubled quotes as an escape", () => {
    const rows = parseCsv(`a\n"He said ""hi"""`);
    assert.deepEqual(rows[1], ['He said "hi"']);
  });

  it("handles newlines inside quoted fields", () => {
    const rows = parseCsv(`a,b\n1,"line one\nline two"`);
    assert.equal(rows.length, 2);
    assert.equal(rows[1][1], "line one\nline two");
  });

  it("handles CRLF and a UTF-8 BOM", () => {
    // Both are what Excel actually emits, which is what an operator will use.
    const rows = parseCsv(`﻿a,b\r\n1,2\r\n`);
    assert.deepEqual(rows[0], ["a", "b"]);
    assert.deepEqual(rows[1], ["1", "2"]);
  });

  it("drops blank lines rather than treating them as rows", () => {
    const rows = parseCsv(`a,b\n1,2\n\n\n`);
    assert.equal(rows.length, 2);
  });
});

describe("parsePrice", () => {
  it("accepts sensible money", () => {
    assert.deepEqual(parsePrice("10"), { value: 10 });
    assert.deepEqual(parsePrice("10.50"), { value: 10.5 });
    assert.deepEqual(parsePrice(" ₹120.00 "), { value: 120 });
    assert.deepEqual(parsePrice("Rs. 250"), { value: 250 });
    assert.deepEqual(parsePrice(" $12.00 "), { value: 12 });
    assert.deepEqual(parsePrice("1,200"), { value: 1200 });
    // Thousands separators are stripped so "150,000" parses rather than failing
    // as "not a number" — it then hits the plausibility cap below, which gives
    // a far more useful error than a parse failure.
    assert.ok("error" in parsePrice("150,000"));
    assert.match((parsePrice("150,000") as { error: string }).error, /over ₹100000/);
  });

  it("rejects anything that would silently round or mean nothing", () => {
    // A price that rounds is a price the customer is charged wrongly.
    for (const bad of ["ten", "1.2.3", "-5", "10.555", "", "  "]) {
      assert.ok("error" in parsePrice(bad), `expected ${JSON.stringify(bad)} to be rejected`);
    }
  });

  it("flags an implausible price rather than importing it", () => {
    // A misplaced decimal turning ₹125.00 into ₹125000+ should be caught here, not
    // discovered by a customer.
    assert.ok("error" in parsePrice("500000"));
  });
});

describe("parseAvailable", () => {
  it("defaults blank to available", () => {
    assert.equal(parseAvailable(""), true);
    assert.equal(parseAvailable(undefined), true);
  });

  it("accepts the spellings people actually type", () => {
    for (const v of ["true", "TRUE", "yes", "y", "1", "Available", "in stock"]) {
      assert.equal(parseAvailable(v), true, `expected ${v} -> true`);
    }
    for (const v of ["false", "no", "0", "sold out"]) {
      assert.equal(parseAvailable(v), false, `expected ${v} -> false`);
    }
  });
});

describe("parseMenuCsv", () => {
  it("parses a normal file", () => {
    const { rows, errors } = parseMenuCsv(
      `${HEADER}\nBurgers,Veg Burger,10.00,Salad and sauce,true,https://x/y.png`,
    );
    assert.equal(errors.length, 0);
    assert.equal(rows.length, 1);
    assert.deepEqual(
      { ...rows[0] },
      {
        line: 2,
        category: "Burgers",
        name: "Veg Burger",
        price: 10,
        description: "Salad and sauce",
        isAvailable: true,
        imageUrl: "https://x/y.png",
        // Empty when the file carries no modifierGroups column.
        modifierGroups: [],
      },
    );
  });

  it("reports the missing header rather than importing nothing silently", () => {
    const { rows, errors } = parseMenuCsv(`name,price\nVeg Burger,10`);
    assert.equal(rows.length, 0);
    assert.match(errors[0].message, /Missing required column/);
    assert.match(errors[0].message, /category/);
  });

  it("skips a bad row and imports the rest", () => {
    // The whole point of row-level errors: one typo must not block 40 items.
    const { rows, errors } = parseMenuCsv(
      [HEADER, "Burgers,Veg Burger,10.00", "Burgers,Broken Burger,ten", "Sides,Chips,4.50"].join("\n"),
    );
    assert.equal(rows.length, 2);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].line, 3, "line number must point at the row the operator sees");
    assert.equal(errors[0].column, "price");
  });

  it("requires category and name", () => {
    const { errors } = parseMenuCsv([HEADER, ",Veg Burger,10", "Burgers,,10"].join("\n"));
    assert.equal(errors.length, 2);
    assert.equal(errors[0].column, "category");
    assert.equal(errors[1].column, "name");
  });

  it("rejects a duplicate row instead of letting the last one win", () => {
    const { rows, errors } = parseMenuCsv(
      [HEADER, "Burgers,Veg Burger,10.00", "burgers,  veg burger  ,99.00"].join("\n"),
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].price, 10, "the first row stands");
    assert.match(errors[0].message, /duplicate/);
    assert.match(errors[0].message, /line 2/);
  });

  it("reports an empty file", () => {
    assert.match(parseMenuCsv("").errors[0].message, /empty/i);
  });
});

describe("buildImportPlan", () => {
  const existing: ExistingItem[] = [
    {
      id: "item-1",
      name: "Veg Burger",
      categoryName: "Burgers",
      price: 10,
      description: "Salad and sauce",
      isAvailable: true,
      imageUrl: null,
    },
  ];

  it("marks a new item as create and a new category as creating one", () => {
    const parsed = parseMenuCsv(`${HEADER}\nSides,Chips,4.50`);
    const plan = buildImportPlan(parsed, existing, ["Burgers"]);
    assert.equal(plan.rows[0].action, "create");
    assert.equal(plan.rows[0].createsCategory, true);
    assert.deepEqual(plan.categoriesToCreate, ["Sides"]);
  });

  it("does not double-count a category used by two new rows", () => {
    const parsed = parseMenuCsv([HEADER, "Sides,Chips,4.50", "Sides,Gravy,2.00"].join("\n"));
    const plan = buildImportPlan(parsed, existing, ["Burgers"]);
    assert.deepEqual(plan.categoriesToCreate, ["Sides"]);
  });

  it("detects a price change as an update, with a readable diff", () => {
    const parsed = parseMenuCsv(`${HEADER}\nBurgers,Veg Burger,12.50`);
    const plan = buildImportPlan(parsed, existing, ["Burgers"]);
    assert.equal(plan.rows[0].action, "update");
    assert.equal(plan.rows[0].menuItemId, "item-1");
    assert.deepEqual(plan.rows[0].changes, ["price 10.00 -> 12.50"]);
  });

  it("marks an identical row as unchanged, so re-importing is a no-op", () => {
    // Idempotency: the same file twice must not create duplicates or churn.
    const parsed = parseMenuCsv(`${HEADER}\nBurgers,Veg Burger,10.00,Salad and sauce,true`);
    const plan = buildImportPlan(parsed, existing, ["Burgers"]);
    assert.equal(plan.rows[0].action, "unchanged");
    assert.equal(plan.summary.update, 0);
    assert.equal(plan.summary.create, 0);
  });

  it("matches existing items case- and whitespace-insensitively", () => {
    const parsed = parseMenuCsv(`${HEADER}\n  burgers  ,  VEG BURGER  ,10.00,Salad and sauce,true`);
    const plan = buildImportPlan(parsed, existing, ["Burgers"]);
    assert.equal(plan.rows[0].action, "unchanged", "must match, not create a duplicate");
  });

  it("does not report a description change when the column is absent", () => {
    // A file without a description column means "not specified", not "clear it".
    const parsed = parseMenuCsv(`category,name,price\nBurgers,Veg Burger,10.00`);
    const plan = buildImportPlan(parsed, existing, ["Burgers"]);
    assert.equal(plan.rows[0].action, "unchanged");
  });

  it("summarises accurately, including failed rows", () => {
    const parsed = parseMenuCsv(
      [HEADER, "Burgers,Veg Burger,12.50", "Sides,Chips,4.50", "Sides,Broken,nope"].join("\n"),
    );
    const plan = buildImportPlan(parsed, existing, ["Burgers"]);
    assert.deepEqual(plan.summary, { total: 3, create: 1, update: 1, unchanged: 0, failed: 1 });
  });
});

describe("matchKey", () => {
  it("normalises case and surrounding whitespace", () => {
    assert.equal(matchKey(" Burgers ", " Veg Burger "), matchKey("burgers", "veg burger"));
  });
});
