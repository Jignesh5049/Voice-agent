import { shiftDay, STORE_TZ, storeDate, Timeframe } from "../../common/store-time";
const hourFormatter = new Intl.DateTimeFormat("en-AU", {
  timeZone: STORE_TZ, hour: "numeric", hourCycle: "h23",
});

export function percentageChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Number(((current - previous) / previous * 100).toFixed(1));
}

export function revenueTrend(
  orders: { createdAt: Date; total: unknown }[], timeframe: Timeframe, now = new Date(),
) {
  const today = storeDate(now);
  const buckets = new Map<string, { date: string; revenue: number; orders: number }>();
  const count = timeframe === "12m" ? 12 : timeframe === "30d" ? 30 : timeframe === "today" ? 1 : 7;
  for (let i = count - 1; i >= 0; i--) {
    const date = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
    if (timeframe === "12m") date.setUTCMonth(date.getUTCMonth() - i);
    const key = timeframe === "12m" ? date.toISOString().slice(0, 7) : shiftDay(today, -i);
    const labelDate = new Date(`${key.length === 7 ? key + "-01" : key}T12:00:00Z`);
    buckets.set(key, {
      date: labelDate.toLocaleDateString("en-AU", timeframe === "12m"
        ? { timeZone: "UTC", month: "short", year: "2-digit" }
        : { timeZone: "UTC", day: "numeric", month: "short" }),
      revenue: 0, orders: 0,
    });
  }
  for (const order of orders) {
    const day = storeDate(order.createdAt);
    const bucket = buckets.get(timeframe === "12m" ? day.slice(0, 7) : day);
    if (bucket) { bucket.revenue += Number(order.total); bucket.orders++; }
  }
  return [...buckets.values()].map(b => ({ ...b, revenue: Number(b.revenue.toFixed(2)) }));
}

export function itemPerformance(
  orders: { createdAt: Date; items: { menuItemId: string; menuItemName: string; quantity: number; totalPrice: unknown }[] }[],
  categories: Map<string, string>,
) {
  const items = new Map<string, { name: string; salesCount: number; revenue: number; category: string }>();
  const categorySales = new Map<string, { name: string; value: number; revenue: number }>();
  const peakHours = Array.from({ length: 24 }, (_, hour) => ({ hour: `${hour}:00`, orders: 0 }));
  for (const order of orders) {
    const hour = Number(hourFormatter.format(order.createdAt));
    peakHours[hour].orders++;
    for (const item of order.items) {
      const category = categories.get(item.menuItemId) ?? "Uncategorised";
      const entry = items.get(item.menuItemId) ?? { name: item.menuItemName, salesCount: 0, revenue: 0, category };
      entry.salesCount += item.quantity;
      entry.revenue += Number(item.totalPrice);
      items.set(item.menuItemId, entry);
      const cat = categorySales.get(category) ?? { name: category, value: 0, revenue: 0 };
      cat.value += item.quantity;
      cat.revenue += Number(item.totalPrice);
      categorySales.set(category, cat);
    }
  }
  return {
    topItems: [...items.values()].sort((a, b) => b.salesCount - a.salesCount || a.name.localeCompare(b.name)).slice(0, 5)
      .map(i => ({ ...i, revenue: Number(i.revenue.toFixed(2)) })),
    categorySales: [...categorySales.values()].map(c => ({ ...c, revenue: Number(c.revenue.toFixed(2)) })),
    peakHours,
  };
}
