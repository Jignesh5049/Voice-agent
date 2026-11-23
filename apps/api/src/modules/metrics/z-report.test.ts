import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { summarise, renderZReportCsv, csvCell, ZReportOrder } from "./z-report";

const order = (over: Partial<ZReportOrder> = {}): ZReportOrder => ({
  orderNumber: "ORD-000001",
  status: "COMPLETED",
  type: "TAKEAWAY",
  source: "AI",
  createdAt: new Date("2026-08-30T06:30:00Z"),
  subtotal: "10.00",
  tax: "0.80",
  total: "10.80",
  paymentStatus: "PAID",
  items: [{ menuItemName: "Veg Burger", quantity: 1, totalPrice: "10.00" }],
  ...over,
});

describe("summarise", () => {
  it("adds up money across orders", () => {
    const s = summarise([order(), order({ orderNumber: "ORD-2" })], "2026-08-30");
    assert.equal(s.ordersCompleted, 2);
    assert.equal(s.grossSales, 21.6);
    assert.equal(s.tax, 1.6);
    assert.equal(s.netSales, 20);
    assert.equal(s.averageOrderValue, 10.8);
  });

  it("excludes cancelled orders from money but still counts them", () => {
    // Counting a cancelled order's total would overstate takings; dropping it
    // entirely would hide that it happened. Neither is acceptable on a document
    // someone reconciles against a till.
    const s = summarise(
      [order(), order({ orderNumber: "ORD-2", status: "CANCELLED" })],
      "2026-08-30",
    );
    assert.equal(s.ordersTotal, 2);
    assert.equal(s.ordersCancelled, 1);
    assert.equal(s.ordersCompleted, 1);
    assert.equal(s.grossSales, 10.8, "a cancelled order must not count as revenue");
  });

  it("does not divide by zero on a day with no trade", () => {
    const s = summarise([], "2026-08-30");
    assert.equal(s.grossSales, 0);
    assert.equal(s.averageOrderValue, 0, "NaN must never reach a tax document");
    assert.ok(Number.isFinite(s.averageOrderValue));
  });

  it("groups by type and source", () => {
    const s = summarise(
      [
        order(),
        order({ orderNumber: "ORD-2", source: "CASHIER" }),
        order({ orderNumber: "ORD-3", type: "DELIVERY", source: "CASHIER" }),
      ],
      "2026-08-30",
    );
    assert.equal(s.byType.TAKEAWAY.count, 2);
    assert.equal(s.byType.DELIVERY.count, 1);
    assert.equal(s.bySource.AI.count, 1);
    assert.equal(s.bySource.CASHIER.count, 2);
    assert.equal(s.bySource.CASHIER.total, 21.6);
  });

  it("tallies items across orders, ranked by revenue", () => {
    const s = summarise(
      [
        order({ items: [{ menuItemName: "Veg Burger", quantity: 2, totalPrice: "20.00" }] }),
        order({
          orderNumber: "ORD-2",
          items: [
            { menuItemName: "Veg Burger", quantity: 1, totalPrice: "10.00" },
            { menuItemName: "Small Chips", quantity: 3, totalPrice: "18.00" },
          ],
        }),
      ],
      "2026-08-30",
    );
    assert.equal(s.topItems[0].name, "Veg Burger");
    assert.equal(s.topItems[0].quantity, 3);
    assert.equal(s.topItems[0].revenue, 30);
    assert.equal(s.topItems[1].name, "Small Chips");
  });

  it("survives Decimal columns arriving as strings", () => {
    // Prisma returns Decimal as a string. Concatenating instead of adding would
    // silently produce nonsense totals.
    const s = summarise([order({ total: "10.80" }), order({ orderNumber: "O2", total: "5.20" })], "d");
    assert.equal(s.grossSales, 16);
  });
});

describe("csvCell", () => {
  it("quotes fields containing commas, quotes or newlines", () => {
    // Item names contain "&" and commas; an unescaped comma shifts every
    // following column and quietly corrupts the whole row.
    assert.equal(csvCell("Half Chicken + Chips & Gravy"), "Half Chicken + Chips & Gravy");
    assert.equal(csvCell("Lettuce, onion, tomato"), '"Lettuce, onion, tomato"');
    assert.equal(csvCell('He said "hi"'), '"He said ""hi"""');
    assert.equal(csvCell(null), "");
    assert.equal(csvCell(undefined), "");
  });
});

describe("renderZReportCsv", () => {
  it("includes the summary, the breakdowns and every order", () => {
    const csv = renderZReportCsv(
      [order(), order({ orderNumber: "ORD-2", status: "CANCELLED" })],
      "2026-08-30",
    );
    assert.match(csv, /End of Day Report/);
    assert.match(csv, /2026-08-30/);
    assert.match(csv, /Gross sales,10\.80/);
    assert.match(csv, /Orders cancelled,1/);
    assert.match(csv, /BY ORDER TYPE/);
    assert.match(csv, /ITEMS SOLD/);
    assert.match(csv, /ORD-000001/);
    // Cancelled orders still appear in the order list, just not in the totals.
    assert.match(csv, /ORD-2/);
    // "AI" means nothing to a bookkeeper.
    assert.match(csv, /AI \(phone agent\)/);
    assert.ok(csv.endsWith("\n"), "a trailing newline stops tools dropping the last row");
  });

  it("escapes an item name containing a comma", () => {
    const csv = renderZReportCsv(
      [order({ items: [{ menuItemName: "Lettuce, onion, tomato", quantity: 1, totalPrice: "1.00" }] })],
      "2026-08-30",
    );
    assert.match(csv, /"Lettuce, onion, tomato",1,1\.00/);
  });

  it("produces a valid report for a day with no orders", () => {
    const csv = renderZReportCsv([], "2026-08-30");
    assert.match(csv, /Gross sales,0\.00/);
    assert.match(csv, /Average order value,0\.00/);
    assert.doesNotMatch(csv, /NaN/);
  });
});
