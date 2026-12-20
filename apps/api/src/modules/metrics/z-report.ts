/**
 * End-of-day (Z) report.
 *
 * Pure: takes orders in, returns CSV text. No Prisma, no HTTP — the totals are
 * the part that has to be right and the part worth testing, so they are
 * testable without a database.
 *
 * CSV rather than PDF deliberately. This is a document an owner hands to a
 * bookkeeper: it needs to open in Excel and be summable, not to look nice. A
 * PDF of a table is strictly harder to use for the one job it has.
 */

import { STORE_TZ } from "../../common/store-time";

export interface ZReportOrder {
  orderNumber: string;
  status: string;
  type: string;
  source: string | null;
  createdAt: Date | string;
  subtotal: number | string;
  tax: number | string;
  total: number | string;
  paymentStatus: string;
  items: Array<{ menuItemName: string; quantity: number; totalPrice: number | string }>;
}

export interface ZReportSummary {
  date: string;
  ordersTotal: number;
  ordersCompleted: number;
  ordersCancelled: number;
  grossSales: number;
  tax: number;
  netSales: number;
  averageOrderValue: number;
  byType: Record<string, { count: number; total: number }>;
  bySource: Record<string, { count: number; total: number }>;
  topItems: Array<{ name: string; quantity: number; revenue: number }>;
}

const money = (v: number | string): number => {
  const n = typeof v === "string" ? Number(v) : v;
  return Number.isFinite(n) ? n : 0;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Escapes a CSV field: quotes it when it contains a comma, quote or newline. */
export function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvRow(cells: unknown[]): string {
  return cells.map(csvCell).join(",");
}

export function summarise(orders: ZReportOrder[], date: string): ZReportSummary {
  // Cancelled orders are counted but excluded from every money figure. Leaving
  // them in would overstate takings; dropping them entirely would hide that
  // they happened.
  const cancelled = orders.filter((o) => o.status === "CANCELLED");
  const counted = orders.filter((o) => o.status !== "CANCELLED");

  const byType: ZReportSummary["byType"] = {};
  const bySource: ZReportSummary["bySource"] = {};
  const itemTally = new Map<string, { quantity: number; revenue: number }>();

  let grossSales = 0;
  let tax = 0;

  for (const o of counted) {
    grossSales += money(o.total);
    tax += money(o.tax);

    const t = o.type || "UNKNOWN";
    byType[t] ??= { count: 0, total: 0 };
    byType[t].count++;
    byType[t].total = round2(byType[t].total + money(o.total));

    const s = o.source || "UNKNOWN";
    bySource[s] ??= { count: 0, total: 0 };
    bySource[s].count++;
    bySource[s].total = round2(bySource[s].total + money(o.total));

    for (const item of o.items ?? []) {
      const row = itemTally.get(item.menuItemName) ?? { quantity: 0, revenue: 0 };
      row.quantity += item.quantity;
      row.revenue = round2(row.revenue + money(item.totalPrice));
      itemTally.set(item.menuItemName, row);
    }
  }

  grossSales = round2(grossSales);
  tax = round2(tax);

  return {
    date,
    ordersTotal: orders.length,
    ordersCompleted: counted.length,
    ordersCancelled: cancelled.length,
    grossSales,
    tax,
    netSales: round2(grossSales - tax),
    // Guard the divide: a day with no orders is 0, not NaN on a tax document.
    averageOrderValue: counted.length > 0 ? round2(grossSales / counted.length) : 0,
    byType,
    bySource,
    topItems: [...itemTally.entries()]
      .map(([name, v]) => ({ name, quantity: v.quantity, revenue: v.revenue }))
      .sort((a, b) => b.revenue - a.revenue),
  };
}

/**
 * Renders the report.
 *
 * Sections separated by blank lines. Excel handles this fine, and it keeps the
 * summary readable at the top rather than making someone scroll past every
 * order to find the day's total.
 */
export function renderZReportCsv(orders: ZReportOrder[], date: string, businessName = "Restaurant"): string {
  const s = summarise(orders, date);
  const lines: string[] = [];

  lines.push(csvRow([`${businessName} — End of Day Report`]));
  lines.push(csvRow(["Date", s.date]));
  lines.push(csvRow(["Generated", new Date().toISOString()]));
  lines.push("");

  lines.push(csvRow(["SUMMARY"]));
  lines.push(csvRow(["Orders placed", s.ordersTotal]));
  lines.push(csvRow(["Orders counted", s.ordersCompleted]));
  lines.push(csvRow(["Orders cancelled", s.ordersCancelled]));
  lines.push(csvRow(["Gross sales", s.grossSales.toFixed(2)]));
  lines.push(csvRow(["Tax", s.tax.toFixed(2)]));
  lines.push(csvRow(["Net sales (excl. tax)", s.netSales.toFixed(2)]));
  lines.push(csvRow(["Average order value", s.averageOrderValue.toFixed(2)]));
  lines.push("");

  lines.push(csvRow(["BY ORDER TYPE"]));
  lines.push(csvRow(["Type", "Orders", "Total"]));
  for (const [type, v] of Object.entries(s.byType)) {
    lines.push(csvRow([type, v.count, v.total.toFixed(2)]));
  }
  lines.push("");

  lines.push(csvRow(["BY SOURCE"]));
  lines.push(csvRow(["Source", "Orders", "Total"]));
  for (const [src, v] of Object.entries(s.bySource)) {
    // AI is what the voice agent records itself as; spell it out for a human.
    lines.push(csvRow([src === "AI" ? "AI (phone agent)" : src, v.count, v.total.toFixed(2)]));
  }
  lines.push("");

  lines.push(csvRow(["ITEMS SOLD"]));
  lines.push(csvRow(["Item", "Quantity", "Revenue"]));
  for (const item of s.topItems) {
    lines.push(csvRow([item.name, item.quantity, item.revenue.toFixed(2)]));
  }
  lines.push("");

  lines.push(csvRow(["ORDERS"]));
  lines.push(csvRow(["Order", "Time", "Status", "Type", "Source", "Subtotal", "Tax", "Total", "Payment"]));
  for (const o of orders) {
    const when = new Date(o.createdAt);
    lines.push(
      csvRow([
        o.orderNumber,
        Number.isNaN(when.getTime())
          ? ""
          : when.toLocaleTimeString("en-IN", { timeZone: STORE_TZ, hour12: false }),
        o.status,
        o.type,
        o.source === "AI" ? "AI (phone agent)" : (o.source ?? ""),
        money(o.subtotal).toFixed(2),
        money(o.tax).toFixed(2),
        money(o.total).toFixed(2),
        o.paymentStatus,
      ]),
    );
  }

  // Trailing newline: some tools drop the last row without one.
  return lines.join("\n") + "\n";
}
