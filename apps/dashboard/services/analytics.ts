import { apiClient, getAuthToken } from "../lib/api-client";

export interface DashboardStats {
  todayRevenue: number;
  todayRevenueDiff: number | null;
  todayOrders: number;
  todayOrdersDiff: number | null;
  activeOrders: number;
  averageOrderValue: number;
  averageOrderValueDiff: number | null;
}

export interface RevenueTrendPoint {
  date: string;
  revenue: number;
  orders: number;
}

export interface CategorySales {
  name: string;
  value: number;
  revenue: number;
}

export interface TopItemPoint {
  name: string;
  salesCount: number;
  revenue: number;
  category: string;
}

export interface PeakHourPoint {
  hour: string;
  orders: number;
}

export type AnalyticsTimeframe = 'today' | '7d' | '30d' | '12m';

export interface SalesSummary {
  generatedAt: string;
  timeZone: string;
  range: { from: string; to: string };
  stats: DashboardStats;
  periodStats: {
    revenue: number;
    orders: number;
    averageOrderValue: number;
    revenueDiff: number | null;
    ordersDiff: number | null;
    averageOrderValueDiff: number | null;
  };
  revenueTrend: RevenueTrendPoint[];
  topItems: TopItemPoint[];
  categorySales: CategorySales[];
  peakHours: PeakHourPoint[];
}

export const analyticsService = {
  getSalesSummary(timeframe: AnalyticsTimeframe = 'today'): Promise<SalesSummary> {
    return apiClient.get<SalesSummary>(`/metrics/sales-summary?timeframe=${timeframe}`, { cache: 'no-store' });
  },
  getRevenueTrend(timeframe: '7d' | '30d' | '12m' = '7d'): Promise<RevenueTrendPoint[]> {
    return apiClient.get<RevenueTrendPoint[]>(`/metrics/revenue-trend?timeframe=${timeframe}`, { cache: 'no-store' });
  },
};

/**
 * Downloads the end-of-day report.
 *
 * Fetched by hand rather than via apiClient because the response is CSV text,
 * not JSON, and the browser needs it as a Blob to save. A plain <a href> would
 * not work either — the endpoint is authenticated and an anchor sends no
 * Authorization header.
 */
export async function downloadZReport(date?: string): Promise<{ blob: Blob; filename: string }> {
  const token = getAuthToken();
  const base = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000/api/v1";
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";

  const res = await fetch(`${base}/metrics/z-report${qs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!res.ok) {
    throw new Error(
      res.status === 401
        ? "Your session expired. Sign in again and retry."
        : `The server returned ${res.status}.`,
    );
  }

  // Prefer the filename the server chose; it carries the report's date.
  const disposition = res.headers.get("content-disposition") ?? "";
  const match = /filename="?([^"]+)"?/.exec(disposition);
  const filename = match?.[1] ?? `end-of-day-${date ?? "today"}.csv`;

  return { blob: await res.blob(), filename };
}
