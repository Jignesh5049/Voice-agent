import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { renderZReportCsv } from "./z-report";
import { storeDate, storeDayBounds, shiftDay, reportRange, previousReportRange, Timeframe, STORE_TZ } from "../../common/store-time";
import { itemPerformance, percentageChange, revenueTrend } from "./sales";

@Injectable()
export class MetricsService {
  private failedRequestsCounter = 0;

  constructor(private prisma: PrismaService) {}

  incrementFailedRequests() {
    this.failedRequestsCounter += 1;
  }

  /**
   * End-of-day report for one trading day, as CSV.
   *
   * The day is bounded in Australia/Adelaide. UTC midnight falls during the
   * local trading day, so UTC windows do not reconcile against the local till.
   */
  async getZReportCsv(dateStr?: string, restaurantId?: string | null): Promise<{ csv: string; filename: string }> {
    const day = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : storeDate();
    const { start, end } = storeDayBounds(day);

    const [orders, restaurant] = await Promise.all([
      this.prisma.order.findMany({
        where: { createdAt: { gte: start, lt: end } },
        orderBy: { createdAt: "asc" },
        include: { items: true },
      }),
      restaurantId
        ? this.prisma.restaurant.findUnique({
            where: { id: restaurantId },
            include: { branding: { select: { businessName: true } } },
          })
        : this.prisma.restaurant.findFirst({
            orderBy: { createdAt: "asc" },
            include: { branding: { select: { businessName: true } } },
          }),
    ]);

    const businessName = restaurant?.branding?.businessName || restaurant?.name || "Restaurant";
    const fileSlug =
      businessName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "restaurant";

    const csv = renderZReportCsv(
      orders.map((o) => ({
        orderNumber: o.orderNumber,
        status: o.status,
        type: o.type,
        source: o.source,
        createdAt: o.createdAt,
        subtotal: String(o.subtotal),
        tax: String(o.tax),
        total: String(o.total),
        paymentStatus: o.paymentStatus,
        items: o.items.map((i) => ({
          menuItemName: i.menuItemName,
          quantity: i.quantity,
          totalPrice: String(i.totalPrice),
        })),
      })),
      day,
      businessName,
    );

    return { csv, filename: `${fileSlug}-end-of-day-${day}.csv` };
  }

  async getMetrics() {
    const memoryUsage = process.memoryUsage();
    const uptimeSeconds = process.uptime();

    let ordersCreatedTotal = 0;
    let ordersCompletedTotal = 0;
    let totalLoyaltyPointsAwarded = 0;

    try {
      ordersCreatedTotal = await this.prisma.order.count();
      ordersCompletedTotal = await this.prisma.order.count({
        where: { status: "COMPLETED" },
      });
      const pointsAggregate = await this.prisma.loyaltyTransaction.aggregate({
        _sum: { points: true },
        where: { type: "EARN" },
      });
      totalLoyaltyPointsAwarded = Number(pointsAggregate._sum.points ?? 0);
    } catch {
      // Database may be offline during startup/testing
    }

    return {
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(uptimeSeconds),
      process: {
        memoryHeapUsedMb: Math.round(memoryUsage.heapUsed / 1024 / 1024),
        memoryRssMb: Math.round(memoryUsage.rss / 1024 / 1024),
        nodeVersion: process.version,
      },
      metrics: {
        ordersCreatedTotal,
        ordersCompletedTotal,
        totalLoyaltyPointsAwarded,
        failedRequestsTotal: this.failedRequestsCounter,
      },
    };
  }

  async getSalesSummary(timeframe: Timeframe = "today", now = new Date()) {
    const today = storeDate(now);
    const { start, end } = storeDayBounds(today);
    const yesterday = storeDayBounds(shiftDay(today, -1));
    const range = reportRange(timeframe, now);
    const previousRange = previousReportRange(timeframe, now);
    // Gross order sales include unpaid orders and exclude cancellations.
    // Payment collection is a separate measure from order sales.
    const aggregate = (from: Date, to: Date) => this.prisma.order.aggregate({
      where: { status: { not: "CANCELLED" }, createdAt: { gte: from, lt: to } },
      _sum: { total: true }, _count: { _all: true },
    });
    // Every KPI and chart in this response reads the same database snapshot.
    const [current, previous, activeOrders, orders, menu, period, previousPeriod] = await this.prisma.$transaction([
      aggregate(start, end), aggregate(yesterday.start, yesterday.end),
      this.prisma.order.count({ where: { status: { in: ["PENDING", "CONFIRMED", "PREPARING", "READY"] } } }),
      this.prisma.order.findMany({
        where: { status: { not: "CANCELLED" }, createdAt: { gte: range.start, lt: range.end } },
        select: { createdAt: true, total: true, items: { select: {
          menuItemId: true, menuItemName: true, quantity: true, totalPrice: true,
        } } },
      }),
      this.prisma.menuItem.findMany({ select: { id: true, category: { select: { name: true } } } }),
      aggregate(range.start, range.end),
      aggregate(previousRange.start, previousRange.end),
    ], { isolationLevel: "RepeatableRead" });
    const revenue = Number(current._sum.total ?? 0);
    const previousRevenue = Number(previous._sum.total ?? 0);
    const count = current._count._all;
    const previousCount = previous._count._all;
    const aov = count ? revenue / count : 0;
    const previousAov = previousCount ? previousRevenue / previousCount : 0;
    const periodRevenue = Number(period._sum.total ?? 0);
    const periodOrders = period._count._all;
    const periodAov = periodOrders ? periodRevenue / periodOrders : 0;
    const previousPeriodRevenue = Number(previousPeriod._sum.total ?? 0);
    const previousPeriodOrders = previousPeriod._count._all;
    const previousPeriodAov = previousPeriodOrders ? previousPeriodRevenue / previousPeriodOrders : 0;
    return {
      generatedAt: now.toISOString(), timeZone: STORE_TZ,
      range: { from: range.start.toISOString(), to: new Date(range.end.getTime() - 1).toISOString() },
      periodStats: {
        revenue: Number(periodRevenue.toFixed(2)), orders: periodOrders,
        averageOrderValue: Number(periodAov.toFixed(2)),
        revenueDiff: percentageChange(periodRevenue, previousPeriodRevenue),
        ordersDiff: percentageChange(periodOrders, previousPeriodOrders),
        averageOrderValueDiff: percentageChange(periodAov, previousPeriodAov),
      },
      stats: {
        todayRevenue: Number(revenue.toFixed(2)), todayOrders: count, activeOrders,
        averageOrderValue: Number(aov.toFixed(2)),
        todayRevenueDiff: percentageChange(revenue, previousRevenue),
        todayOrdersDiff: percentageChange(count, previousCount),
        averageOrderValueDiff: percentageChange(aov, previousAov),
      },
      revenueTrend: revenueTrend(orders, timeframe, now),
      ...itemPerformance(orders, new Map(menu.map(m => [m.id, m.category.name]))),
    };
  }

  async getRevenueTrend(timeframe: "7d" | "30d" | "12m" = "7d") {
    const now = new Date();
    const { start, end } = reportRange(timeframe, now);
    const orders = await this.prisma.order.findMany({
      where: { status: { not: "CANCELLED" }, createdAt: { gte: start, lt: end } },
      select: { createdAt: true, total: true },
    });
    return revenueTrend(orders, timeframe, now);
  }
}
