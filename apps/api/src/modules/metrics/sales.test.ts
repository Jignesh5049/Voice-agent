import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { reportRange, previousReportRange, shiftDay, storeDate, storeDayBounds, Timeframe } from "../../common/store-time";
import { itemPerformance, percentageChange, revenueTrend } from "./sales";
import { MetricsService } from "./metrics.service";

describe("Adelaide trading calendar", () => {
  it("switches days at Adelaide midnight, not UTC midnight", () => {
    assert.equal(storeDate(new Date("2026-11-03T13:29:59Z")), "2026-11-03");
    assert.equal(storeDate(new Date("2026-11-03T13:30:00Z")), "2026-11-04");
    const { start, end } = storeDayBounds("2026-11-04");
    assert.equal(start.toISOString(), "2026-11-03T13:30:00.000Z");
    assert.equal(end.toISOString(), "2026-11-04T13:30:00.000Z");
  });

  it("handles both daylight saving transitions and winter offset", () => {
    const spring = storeDayBounds("2026-10-04");
    const autumn = storeDayBounds("2026-04-05");
    assert.equal((spring.end.getTime() - spring.start.getTime()) / 3600000, 23);
    assert.equal((autumn.end.getTime() - autumn.start.getTime()) / 3600000, 25);
    assert.equal(storeDayBounds("2026-07-01").start.toISOString(), "2026-06-30T14:30:00.000Z");
  });

  it("builds 7/30-day and 12-month windows across year boundaries", () => {
    const now = new Date("2026-01-01T01:00:00Z");
    assert.equal(storeDate(reportRange("7d", now).start), "2025-12-26");
    assert.equal(storeDate(reportRange("30d", now).start), "2025-12-03");
    assert.equal(storeDate(reportRange("12m", now).start), "2025-02-01");
    assert.equal(storeDate(reportRange("12m", now).end), "2026-01-02");
  });

  it("compares adjacent store-calendar periods across daylight saving", () => {
    const now = new Date("2026-10-05T01:00:00Z");
    const previous = previousReportRange("today", now);
    assert.equal(storeDate(previous.start), "2026-10-04");
    assert.equal(storeDate(previous.end), "2026-10-05");
    assert.equal((previous.end.getTime() - previous.start.getTime()) / 3600000, 23);
    for (const timeframe of ["7d", "30d", "12m"] as const) {
      assert.equal(previousReportRange(timeframe, now).end.getTime(), reportRange(timeframe, now).start.getTime());
    }
    assert.equal(storeDate(previousReportRange("12m", now).start), "2024-11-01");
  });
});

describe("sales calculations", () => {
  it("computes real changes and does not invent percentages from zero", () => {
    assert.equal(percentageChange(0, 0), 0);
    assert.equal(percentageChange(10, 0), null);
    assert.equal(percentageChange(0, 10), -100);
    assert.equal(percentageChange(125, 100), 25);
  });

  it("places sales into Adelaide daily and monthly buckets and keeps empty days", () => {
    const orders = [{ createdAt: new Date("2025-12-31T14:00:00Z"), total: "12.50" }];
    const now = new Date("2026-01-01T03:00:00Z");
    const daily = revenueTrend(orders, "7d", now);
    assert.equal(daily.length, 7);
    assert.deepEqual(daily.at(-1), { date: "1 Jan", revenue: 12.5, orders: 1 });
    assert.equal(daily[0].revenue, 0);
    const monthly = revenueTrend(orders, "12m", now);
    assert.equal(monthly.length, 12);
    assert.equal(monthly.at(-1)!.revenue, 12.5);
    assert.equal(monthly.at(-2)!.revenue, 0);
  });

  it("uses recorded line totals, actual categories, and all 24 local hours", () => {
    const result = itemPerformance([{
      createdAt: new Date("2026-11-03T13:35:00Z"),
      items: [
        { menuItemId: "burger", menuItemName: "Burger", quantity: 2, totalPrice: "27.50" },
        { menuItemId: "deleted", menuItemName: "Old item", quantity: 1, totalPrice: "5.00" },
      ],
    }], new Map([["burger", "Burgers"]]));
    assert.equal(result.topItems[0].revenue, 27.5);
    assert.deepEqual(result.categorySales, [
      { name: "Burgers", value: 2, revenue: 27.5 },
      { name: "Uncategorised", value: 1, revenue: 5 },
    ]);
    assert.equal(result.peakHours.length, 24);
    assert.equal(result.peakHours[0].orders, 1);
  });
});

describe("sales summary data source", () => {
  const makeService = (rows: { createdAt: Date; status: string; total: number; items: never[] }[]) => {
    const matching = (where: any) => rows.filter(row => {
      if (where.status?.not && row.status === where.status.not) return false;
      if (where.status?.in && !where.status.in.includes(row.status)) return false;
      return !where.createdAt || (row.createdAt >= where.createdAt.gte && row.createdAt < where.createdAt.lt);
    });
    return new MetricsService({
      $transaction: async (queries: Promise<unknown>[]) => Promise.all(queries),
      order: {
        aggregate: async ({ where }: any) => {
          const found = matching(where);
          return { _sum: { total: found.reduce((sum, r) => sum + r.total, 0) }, _count: { _all: found.length } };
        },
        count: async ({ where }: any) => matching(where).length,
        findMany: async (args: any) => {
          assert.equal(args.take, undefined, "analytics must not use a paginated sample");
          return matching(args.where);
        },
      },
      menuItem: { findMany: async () => [] },
    } as any);
  };

  it("keeps today at zero when only historical or cancelled orders exist", async () => {
    const today = storeDate();
    const result = await makeService([
      { createdAt: storeDayBounds(shiftDay(today, -1)).start, status: "COMPLETED", total: 200, items: [] },
      { createdAt: storeDayBounds(today).start, status: "CANCELLED", total: 500, items: [] },
    ]).getSalesSummary();
    assert.equal(result.stats.todayRevenue, 0);
    assert.equal(result.stats.todayOrders, 0);
    assert.equal(result.stats.averageOrderValue, 0);
    assert.equal(result.stats.todayRevenueDiff, -100);
    assert.deepEqual(result.topItems, []);
  });

  it("calculates selected-period KPIs and comparisons for every selector option", async () => {
    const rows = [
      ["2026-11-04", 20], ["2026-11-03", 40], ["2026-10-29", 10],
      ["2026-10-28", 100], ["2026-10-06", 30], ["2026-10-05", 200],
      ["2025-12-01", 50], ["2025-11-30", 300], ["2024-12-01", 400], ["2024-11-30", 999],
    ].map(([day, total]) => ({ createdAt: storeDayBounds(String(day)).start, total: Number(total), status: "COMPLETED", items: [] as never[] }));
    rows.push({ createdAt: storeDayBounds("2026-11-04").start, total: 999, status: "CANCELLED", items: [] });
    rows.push({ createdAt: storeDayBounds("2026-11-05").start, total: 999, status: "COMPLETED", items: [] });
    const service = makeService(rows);
    const cases: [Timeframe, number, number, number, number][] = [
      ["today", 20, 1, -50, 0],
      ["7d", 70, 3, -30, 200],
      ["30d", 200, 5, 0, 400],
      ["12m", 450, 7, -35.7, 250],
    ];
    for (const [timeframe, revenue, orders, revenueDiff, ordersDiff] of cases) {
      const result = await service.getSalesSummary(timeframe, new Date("2026-11-04T01:00:00Z"));
      assert.equal(result.periodStats.revenue, revenue, timeframe);
      assert.equal(result.periodStats.orders, orders, timeframe);
      assert.equal(result.periodStats.averageOrderValue, Number((revenue / orders).toFixed(2)), timeframe);
      assert.equal(result.periodStats.revenueDiff, revenueDiff, timeframe);
      assert.equal(result.periodStats.ordersDiff, ordersDiff, timeframe);
      assert.equal(result.revenueTrend.reduce((sum, point) => sum + point.revenue, 0), revenue, timeframe);
      assert.equal(result.stats.todayRevenue, 20, "dashboard daily KPIs stay daily");
    }
  });

  it("counts every order beyond 100, excludes cancellations and the next midnight", async () => {
    const { start, end } = storeDayBounds();
    const rows = Array.from({ length: 125 }, () => ({ createdAt: start, status: "COMPLETED", total: 10, items: [] as never[] }));
    rows.push({ createdAt: start, status: "CANCELLED", total: 999, items: [] });
    rows.push({ createdAt: end, status: "COMPLETED", total: 999, items: [] });
    rows.push({ createdAt: storeDayBounds(shiftDay(storeDate(), -1)).start, status: "PREPARING", total: 20, items: [] });
    const result = await makeService(rows).getSalesSummary();
    assert.equal(result.stats.todayOrders, 125);
    assert.equal(result.stats.todayRevenue, 1250);
    assert.equal(result.stats.averageOrderValue, 10);
    assert.equal(result.stats.activeOrders, 1, "unfinished previous-day tickets remain active");
    assert.equal(result.revenueTrend[0].orders, 125);
  });

  it("propagates database failures instead of returning fake or zero KPIs", async () => {
    const service = makeService([]);
    (service as any).prisma.order.aggregate = async () => { throw new Error("offline"); };
    await assert.rejects(service.getSalesSummary(), /offline/);
  });
});
