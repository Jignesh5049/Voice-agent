'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { StatCard } from '@/components/ui/StatCard';
import { useBranding } from '@/components/BrandingProvider';
import { analyticsService, AnalyticsTimeframe } from '@/services/analytics';
import { orderService } from '@/services/orders';
import { settingsService } from '@/services/settings';
import {
  cn,
  DEFAULT_TIMEZONE,
  formatPrice,
  formatTimezoneLabel,
  getLocalISODate,
} from '@/lib/utils';
import { slugifyBrand } from '@/lib/branding';
import { toast } from '@/hooks/use-toast';
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { FileSpreadsheet, IndianRupee, ShoppingBag, Coins } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';

const subscribe = () => () => {};

export default function AnalyticsPage() {
  const { branding } = useBranding();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const [timeframe, setTimeframe] = useState<AnalyticsTimeframe>('7d');
  const [isExporting, setIsExporting] = useState(false);

  const { data: storeSettings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => settingsService.getSettings(),
    staleTime: 60000,
  });

  const timeZone = storeSettings?.timezone || branding.timezone || DEFAULT_TIMEZONE;
  const tzLabel = formatTimezoneLabel(timeZone);

  const { data: summary, isError } = useQuery({
    queryKey: ['metrics', 'summary', timeframe],
    queryFn: () => analyticsService.getSalesSummary(timeframe),
    staleTime: 10000,
    refetchInterval: 30000,
  });

  const stats = summary?.periodStats;
  const periodLabel = {
    today: 'Today',
    '7d': 'Last 7 days',
    '30d': 'Last 30 days',
    '12m': 'Last 12 months',
  }[timeframe];
  const comparisonLabel = {
    today: 'vs yesterday',
    '7d': 'vs previous 7 days',
    '30d': 'vs previous 30 days',
    '12m': 'vs previous 12 months',
  }[timeframe];

  const revenueTrend = summary?.revenueTrend ?? [];
  const categorySales = summary?.categorySales ?? [];
  const peakHours = summary?.peakHours ?? [];

  // Harmonious Burgundy, Champagne & warm hospitality chart palette
  const CATEGORY_COLORS = [
    branding.primaryColor,
    branding.accentColor,
    branding.primaryDarkColor,
    branding.secondaryColor,
    '#7D6052',
    '#A87C78',
    branding.textSecondaryColor,
  ];

  const csvCell = (value: unknown): string => {
    const s = value === null || value === undefined ? '' : String(value);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const handleExportCSV = async () => {
    if (!summary || isExporting) return;
    setIsExporting(true);
    try {
      const orders = [];
      let page = 1;
      let totalPages = 1;
      do {
        const result = await orderService.getOrders({ page, limit: 100, ...summary.range });
        orders.push(...result.data);
        totalPages = result.meta.totalPages;
        page++;
      } while (page <= totalPages);

      if (orders.length === 0) {
        toast('Nothing to export', { description: 'No orders in the selected range.', type: 'warning' });
        return;
      }

      const rows: string[] = [
        ['Order Number', 'Customer Name', 'Phone', 'Type', 'Total (INR)', 'Status', 'Date', 'Time'].join(','),
      ];

      for (const order of orders) {
        const when = new Date(order.createdAt);
        const valid = !Number.isNaN(when.getTime());
        rows.push(
          [
            csvCell(order.orderNumber),
            csvCell(order.customerName),
            csvCell(order.customerPhone),
            csvCell(order.type),
            csvCell(order.total),
            csvCell(order.status),
            csvCell(valid ? when.toLocaleDateString('en-CA', { timeZone }) : ''),
            csvCell(valid ? when.toLocaleTimeString('en-IN', { timeZone, hour12: false }) : ''),
          ].join(','),
        );
      }

      const blob = new Blob([rows.join('\n') + '\n'], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const filePrefix = slugifyBrand(branding.businessName);
      link.href = url;
      link.download = `${filePrefix}_orders_export_${getLocalISODate(new Date(), timeZone)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      toast('Export downloaded', {
        description: `${orders.length} order${orders.length === 1 ? '' : 's'} exported.`,
        type: 'success',
      });
    } catch (err) {
      toast('Export failed', {
        description: err instanceof Error ? err.message : 'Could not load orders.',
        type: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  };

  if (isError && !stats) {
    return (
      <div role="alert" className="p-6 text-xs text-[var(--status-danger)]">
        Could not load analytics. Retrying automatically.
      </div>
    );
  }

  if (!mounted || !stats) {
    return (
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-[var(--brand-bg)]">
        <div className="flex justify-between items-center">
          <div className="h-8 w-48 bg-[var(--brand-border)]/70 rounded-lg animate-pulse" />
          <div className="h-9 w-36 bg-[var(--brand-border)]/70 rounded-lg animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-32 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-80 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-[var(--brand-bg)]">
      {isError && (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-lg bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-xs text-[var(--status-warning)]"
        >
          Live refresh failed. Showing the last successful update.
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="font-heading text-2xl font-medium text-[var(--brand-text)]">
            Performance analytics
          </h2>
          <p className="text-xs text-[var(--brand-text-muted)] mt-1">
            KPIs, trends, and CSV exports aligned to the selected period in {tzLabel} time
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Analytics timeframe"
            className="flex flex-wrap items-center gap-1 bg-[var(--brand-surface)] p-1 rounded-lg border border-[var(--brand-border)] shadow-[var(--shadow-card)]"
          >
            {(
              [
                ['today', 'Today'],
                ['7d', '7 days'],
                ['30d', '30 days'],
                ['12m', '12 months'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setTimeframe(value)}
                aria-pressed={timeframe === value}
                className={cn(
                  'px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer',
                  timeframe === value
                    ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
                    : 'text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            disabled={isExporting}
            className="flex items-center gap-2 h-9 px-4 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-dark)] text-[var(--brand-on-primary)] font-medium rounded-lg text-xs transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4 stroke-[1.5]" />
            {isExporting ? 'Exporting…' : 'Export orders CSV'}
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title={`Gross sales (${periodLabel})`}
          value={formatPrice(stats.revenue)}
          trendLabel={comparisonLabel}
          trend={stats.revenueDiff ?? undefined}
          icon={<IndianRupee className="h-4 w-4" />}
        />
        <StatCard
          title={`Orders (${periodLabel})`}
          value={stats.orders}
          trendLabel={comparisonLabel}
          trend={stats.ordersDiff ?? undefined}
          icon={<ShoppingBag className="h-4 w-4" />}
        />
        <StatCard
          title={`Average order value (${periodLabel})`}
          value={formatPrice(stats.averageOrderValue)}
          trendLabel={comparisonLabel}
          trend={stats.averageOrderValueDiff ?? undefined}
          icon={<Coins className="h-4 w-4" />}
        />
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Revenue Progression */}
        <div className="bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-6 shadow-[var(--shadow-card)]">
          <div className="mb-4">
            <h3 className="font-heading text-sm font-medium text-[var(--brand-text)]">
              Revenue progression
            </h3>
            <p className="text-xs text-[var(--brand-text-muted)] mt-1">
              {timeframe === 'today' && `Gross revenue today (${tzLabel})`}
              {timeframe === '7d' && 'Daily gross revenue over the last 7 days'}
              {timeframe === '30d' && 'Daily gross revenue over the last 30 days'}
              {timeframe === '12m' && 'Monthly gross revenue over the last 12 months'}
            </p>
          </div>
          <div className="h-72 w-full text-xs font-mono tabular-nums">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueTrend} margin={{ top: 12, right: 20, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="analyticsRevenueGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={branding.primaryColor} stopOpacity={0.2} />
                    <stop offset="95%" stopColor={branding.primaryColor} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={branding.borderColor} vertical={false} />
                <XAxis dataKey="date" stroke={branding.textSecondaryColor} axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                <YAxis stroke={branding.textSecondaryColor} axisLine={false} tickLine={false} width={56} tickFormatter={(v) => `₹${v}`} tick={{ fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: branding.surfaceColor,
                    borderColor: branding.borderColor,
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue (₹)"
                  stroke={branding.primaryColor}
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#analyticsRevenueGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Peak Operating Hours */}
        <div className="bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-6 shadow-[var(--shadow-card)]">
          <div className="mb-4">
            <h3 className="font-heading text-sm font-medium text-[var(--brand-text)]">
              Peak operating hours
            </h3>
            <p className="text-xs text-[var(--brand-text-muted)] mt-1">
              Non-cancelled orders by hour ({tzLabel})
            </p>
          </div>
          <div className="h-72 w-full text-xs font-mono tabular-nums">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={peakHours} margin={{ top: 12, right: 20, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={branding.borderColor} vertical={false} />
                <XAxis dataKey="hour" stroke={branding.textSecondaryColor} axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                <YAxis
                  stroke={branding.textSecondaryColor}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  tick={{ fontSize: 12 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: branding.surfaceColor,
                    borderColor: branding.borderColor,
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="orders"
                  name="Order count"
                  fill={branding.primaryDarkColor}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Performance */}
        <div className="bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-6 shadow-[var(--shadow-card)] flex flex-col justify-between">
          <div className="mb-4">
            <h3 className="font-heading text-sm font-medium text-[var(--brand-text)]">
              Category performance
            </h3>
            <p className="text-xs text-[var(--brand-text-muted)] mt-1">
              Items sold by menu category in the selected period
            </p>
          </div>
          <div className="h-72 w-full text-xs flex flex-col md:flex-row items-center justify-center">
            {categorySales.length === 0 ? (
              <div className="text-[var(--brand-text-muted)]">No sales recorded in this period</div>
            ) : (
              <>
                <div className="h-56 w-56 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categorySales}
                        cx="50%"
                        cy="50%"
                        innerRadius={56}
                        outerRadius={78}
                        paddingAngle={2}
                        dataKey="value"
                      >
                        {categorySales.map((entry, index) => (
                          <Cell
                            key={`cell-${entry.name}`}
                            fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value, _name, props) => [
                          `${value} items sold`,
                          props.payload?.name ?? '',
                        ]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2 mt-4 md:mt-0 md:ml-5 text-xs w-full max-w-[260px]">
                  {categorySales.map((entry, index) => (
                    <div key={entry.name} className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: CATEGORY_COLORS[index % CATEGORY_COLORS.length] }}
                      />
                      <span className="truncate font-medium text-[var(--brand-text)]" title={entry.name}>
                        {entry.name}
                      </span>
                      <span className="text-[var(--brand-text-muted)] tabular-nums ml-auto">
                        {entry.value}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Order Volume */}
        <div className="bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-6 shadow-[var(--shadow-card)]">
          <div className="mb-4">
            <h3 className="font-heading text-sm font-medium text-[var(--brand-text)]">
              Order volume
            </h3>
            <p className="text-xs text-[var(--brand-text-muted)] mt-1">
              Non-cancelled orders across the selected period
            </p>
          </div>
          <div className="h-72 w-full text-xs font-mono tabular-nums">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueTrend} margin={{ top: 12, right: 20, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={branding.borderColor} vertical={false} />
                <XAxis dataKey="date" stroke={branding.textSecondaryColor} axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                <YAxis
                  stroke={branding.textSecondaryColor}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  tick={{ fontSize: 12 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: branding.surfaceColor,
                    borderColor: branding.borderColor,
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="orders"
                  name="Orders"
                  fill={branding.accentColor}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
