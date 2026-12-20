'use client';

import React, { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  Download,
  ArrowRight,
  UtensilsCrossed,
  Printer,
  CheckCircle2,
  PauseCircle,
} from 'lucide-react';
import { StatCard } from '@/components/ui/StatCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useStore } from '@/lib/store';
import { useBranding } from '@/components/BrandingProvider';
import { analyticsService, downloadZReport } from '@/services/analytics';
import { orderService } from '@/services/orders';
import { settingsService } from '@/services/settings';
import { cn, DEFAULT_TIMEZONE, formatPrice, formatTime, formatTimezoneLabel } from '@/lib/utils';
import { toast } from '@/hooks/use-toast';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

const subscribe = () => () => {};

export default function DashboardPage() {
  const { settings, updateSettings, menuItems } = useStore();
  const { branding } = useBranding();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const [trendPeriod, setTrendPeriod] = useState<'7d' | '30d' | '12m'>('7d');
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);
  const queryClient = useQueryClient();

  const { data: storeSettings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => settingsService.getSettings(),
    staleTime: 10000,
    refetchInterval: 30000,
  });

  const isAutoAccept = storeSettings?.isAutoAccept ?? settings.isAutoAccept;
  const timeZone = storeSettings?.timezone || branding.timezone || DEFAULT_TIMEZONE;
  const tzLabel = formatTimezoneLabel(timeZone);

  const toggleAutoAcceptMutation = useMutation({
    mutationFn: (newVal: boolean) => settingsService.updateSettings({ isAutoAccept: newVal }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      updateSettings({ isAutoAccept: updated.isAutoAccept });
      toast(updated.isAutoAccept ? 'Auto-accept enabled' : 'Auto-accept paused', {
        description: updated.isAutoAccept
          ? 'Incoming orders are accepted automatically.'
          : 'Incoming orders now require manual confirmation.',
        type: updated.isAutoAccept ? 'success' : 'warning',
      });
    },
  });

  const { data: summary, isError: statsError } = useQuery({
    queryKey: ['metrics', 'summary', 'today'],
    queryFn: () => analyticsService.getSalesSummary('today'),
    staleTime: 10000,
    refetchInterval: 30000,
  });

  const { data: trendData = [], isError: trendError } = useQuery({
    queryKey: ['metrics', 'trend', trendPeriod],
    queryFn: () => analyticsService.getRevenueTrend(trendPeriod),
    staleTime: 10000,
    refetchInterval: 30000,
  });

  const { data: ordersPageData, isError: ordersError } = useQuery({
    queryKey: ['orders', 'recent-today'],
    queryFn: () => orderService.getOrders({ page: 1, limit: 5, period: 'today' }),
    staleTime: 10000,
    refetchInterval: 30000,
  });

  const stats = summary?.stats;
  const topItems = summary?.topItems ?? [];
  const recentOrders = ordersPageData?.data || [];

  const handleDownloadEndOfDay = async () => {
    setIsDownloadingReport(true);
    try {
      const { blob, filename } = await downloadZReport();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      toast('Report downloaded', {
        description: `Saved as ${filename}`,
        type: 'success',
      });
    } catch (err: unknown) {
      toast('Could not generate report', {
        description: err instanceof Error ? err.message : 'The server did not return a report.',
        type: 'error',
      });
    } finally {
      setIsDownloadingReport(false);
    }
  };

  if (statsError && !stats) {
    return (
      <div role="alert" className="p-6 text-xs text-[var(--status-danger)]">
        Could not load dashboard metrics. Retrying automatically.
      </div>
    );
  }

  if (!mounted || !stats) {
    return (
      <div className="flex-1 overflow-y-auto p-6 bg-[var(--brand-bg)]">
        <div className="max-w-[1440px] mx-auto space-y-6">
          <div className="flex justify-between items-center">
            <div className="h-8 w-48 bg-[var(--brand-border)]/70 rounded-lg animate-pulse" />
            <div className="h-9 w-36 bg-[var(--brand-border)]/70 rounded-lg animate-pulse" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-32 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl animate-pulse" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 h-88 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl animate-pulse" />
            <div className="h-88 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-[var(--brand-bg)]">
      <div className="max-w-[1440px] mx-auto space-y-6">
        {(statsError || trendError || ordersError) && (
          <div
            role="alert"
            className="px-4 py-3 rounded-lg bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-xs text-[var(--status-warning)]"
          >
            Live refresh encountered an issue. Showing the most recent verified snapshot.
          </div>
        )}

        {/* Header Row */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="font-heading text-2xl font-medium text-[var(--brand-text)]">
              Today&apos;s service
            </h2>
            <p className="text-xs text-[var(--brand-text-muted)] mt-1">
              {branding.businessName} · {tzLabel} time
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => toggleAutoAcceptMutation.mutate(!isAutoAccept)}
              disabled={toggleAutoAcceptMutation.isPending}
              className={cn(
                'inline-flex items-center gap-2 h-9 px-3 rounded-lg border text-sm font-medium transition-colors cursor-pointer disabled:opacity-50',
                isAutoAccept
                  ? 'bg-[var(--brand-surface)] border-[var(--brand-border)] text-[var(--brand-text)] hover:bg-[var(--brand-bg)]'
                  : 'bg-[var(--status-warning-bg)] border-[var(--status-warning-border)] text-[var(--status-warning)]',
              )}
            >
              {isAutoAccept ? (
                <CheckCircle2 className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" />
              ) : (
                <PauseCircle className="h-4 w-4 stroke-[1.5]" />
              )}
              <span>{isAutoAccept ? 'Auto-accept on' : 'Auto-accept paused'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadEndOfDay}
              disabled={isDownloadingReport}
              className="inline-flex items-center gap-2 h-9 px-4 border border-[var(--brand-border)] bg-[var(--brand-surface)] rounded-lg text-sm font-medium text-[var(--brand-text)] hover:bg-[var(--brand-bg)]/70 transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              <Download className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" />
              {isDownloadingReport ? 'Preparing…' : 'End of day CSV'}
            </button>
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Today's revenue"
            value={formatPrice(stats.todayRevenue)}
            trend={stats.todayRevenueDiff ?? undefined}
          />
          <StatCard
            title="Today's orders"
            value={stats.todayOrders}
            trend={stats.todayOrdersDiff ?? undefined}
          />
          <StatCard
            title="Active orders"
            value={stats.activeOrders}
            description="Open tickets across queue"
          />
          <StatCard
            title="Average order value"
            value={formatPrice(stats.averageOrderValue)}
            trend={stats.averageOrderValueDiff ?? undefined}
          />
        </div>

        {/* Primary Analytics + Top Sellers */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-6 shadow-[var(--shadow-card)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="font-heading text-sm font-medium text-[var(--brand-text)]">
                  Revenue trend
                </h3>
                <p className="text-xs text-[var(--brand-text-muted)] mt-1">
                  Gross sales across the selected window
                </p>
              </div>

              <div className="inline-flex items-center gap-1 bg-[var(--brand-bg)] border border-[var(--brand-border)] rounded-lg p-1 shrink-0 self-start sm:self-auto">
                {(
                  [
                    ['7d', '7 days'],
                    ['30d', '30 days'],
                    ['12m', '12 months'],
                  ] as const
                ).map(([periodKey, label]) => (
                  <button
                    key={periodKey}
                    type="button"
                    onClick={() => setTrendPeriod(periodKey)}
                    className={cn(
                      'px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer',
                      trendPeriod === periodKey
                        ? 'bg-[var(--brand-surface)] text-[var(--brand-primary-dark)] border border-[var(--brand-border)] shadow-xs'
                        : 'text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-72 w-full text-xs font-mono tabular-nums">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 12, right: 24, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="brandRevenueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={branding.primaryColor} stopOpacity={0.22} />
                      <stop offset="95%" stopColor={branding.primaryColor} stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={branding.borderColor} vertical={false} />
                  <XAxis
                    dataKey="date"
                    stroke={branding.textSecondaryColor}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12 }}
                  />
                  <YAxis
                    stroke={branding.textSecondaryColor}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                    tickFormatter={(v) => `₹${v}`}
                    tick={{ fontSize: 12 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: branding.surfaceColor,
                      borderColor: branding.borderColor,
                      borderRadius: '10px',
                      boxShadow: '0 8px 24px rgba(41, 39, 37, 0.06)',
                      fontSize: '12px',
                    }}
                    labelStyle={{ color: branding.textPrimaryColor, fontWeight: 500 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue (₹)"
                    stroke={branding.primaryColor}
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#brandRevenueFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Top Selling Items */}
          <div className="bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-6 shadow-[var(--shadow-card)] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1">
                <h3 className="font-heading text-sm font-medium text-[var(--brand-text)]">
                  Top menu items
                </h3>
                <span className="text-xs text-[var(--brand-text-muted)]">Today</span>
              </div>
              <p className="text-xs text-[var(--brand-text-muted)] mb-5">
                Ranked by quantity sold ({tzLabel})
              </p>

              {topItems.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--brand-text-muted)]">
                  No completed item sales yet today
                </div>
              ) : (
                <div className="space-y-4">
                  {topItems.map((item, idx) => {
                    const maxCount = topItems[0]?.salesCount || 1;
                    const pct = (item.salesCount / maxCount) * 100;
                    const dbItem = menuItems.find(
                      (mi) => mi.name.toLowerCase() === item.name.toLowerCase(),
                    );

                    return (
                      <div key={item.name} className="flex gap-3 items-center">
                        <div className="h-9 w-9 bg-[var(--brand-bg)] rounded-lg overflow-hidden shrink-0 border border-[var(--brand-border)] flex items-center justify-center">
                          {dbItem?.image ? (
                            <img src={dbItem.image} alt={item.name} className="h-full w-full object-cover" />
                          ) : (
                            <UtensilsCrossed className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" />
                          )}
                        </div>

                        <div className="flex-1 space-y-2 min-w-0">
                          <div className="flex justify-between items-baseline gap-2 text-xs">
                            <span className="font-medium text-[var(--brand-text)] truncate">
                              <span className="text-[var(--brand-text-muted)] mr-1 tabular-nums">
                                {idx + 1}.
                              </span>
                              {item.name}
                            </span>
                            <span className="text-[var(--brand-text-muted)] shrink-0 font-mono text-xs tabular-nums">
                              {item.salesCount} sold
                            </span>
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="h-1.5 flex-1 bg-[var(--brand-bg)] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[var(--brand-primary)] rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-xs font-medium text-[var(--brand-text)] shrink-0 tabular-nums">
                              {formatPrice(item.revenue)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Operational Readiness Strip */}
            <div className="mt-6 pt-4 border-t border-[var(--brand-border)] flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-[var(--brand-text-muted)]">
                <Printer className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" />
                <span>
                  Kitchen printer:{' '}
                  <strong className="font-medium text-[var(--brand-text)]">
                    {storeSettings?.printerEnabled ? 'Enabled' : 'Disabled'}
                  </strong>
                </span>
              </div>
              <Link
                href="/settings"
                className="text-[var(--brand-primary)] font-medium hover:underline"
              >
                Configure
              </Link>
            </div>
          </div>
        </div>

        {/* Recent Orders Table */}
        <div className="bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl shadow-[var(--shadow-card)] overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--brand-border)] flex items-center justify-between gap-4">
            <div>
              <h3 className="font-heading text-sm font-medium text-[var(--brand-text)]">
                Recent orders
              </h3>
              <p className="text-xs text-[var(--brand-text-muted)] mt-1">
                Latest 5 tickets received today ({tzLabel})
              </p>
            </div>
            <Link
              href="/orders"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--brand-primary)] hover:underline shrink-0"
            >
              View all orders
              <ArrowRight className="h-4 w-4 stroke-[1.5]" />
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--brand-text-muted)]">
              No orders recorded yet today
            </div>
          ) : (
            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[var(--brand-bg)]/60 border-b border-[var(--brand-border)] text-[var(--brand-text-muted)]">
                    <th className="px-6 py-3 font-medium">Order</th>
                    <th className="px-6 py-3 font-medium">Customer</th>
                    <th className="px-6 py-3 font-medium">Items</th>
                    <th className="px-6 py-3 font-medium text-right">Total</th>
                    <th className="px-6 py-3 font-medium">Received</th>
                    <th className="px-6 py-3 font-medium">Type</th>
                    <th className="px-6 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--brand-border)] text-[var(--brand-text)]">
                  {recentOrders.map((order) => {
                    const itemsCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
                    return (
                      <tr key={order.id} className="hover:bg-[var(--brand-bg)]/40 transition-colors">
                        <td className="px-6 py-3 text-sm font-medium text-[var(--brand-primary-dark)] font-mono tabular-nums">
                          {order.orderNumber}
                        </td>
                        <td className="px-6 py-3">
                          <div className="text-sm font-medium text-[var(--brand-text)]">{order.customerName}</div>
                          {order.customerPhone && (
                            <div className="text-xs text-[var(--brand-text-muted)] font-mono">
                              {order.customerPhone}
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-3 text-[var(--brand-text-muted)] tabular-nums">
                          {itemsCount} {itemsCount === 1 ? 'item' : 'items'}
                        </td>
                        <td className="px-6 py-3 text-sm font-medium text-right tabular-nums">
                          {formatPrice(order.total)}
                        </td>
                        <td className="px-6 py-3 text-[var(--brand-text-muted)] tabular-nums">
                          {formatTime(order.createdAt, timeZone)}
                        </td>
                        <td className="px-6 py-3">
                          <StatusBadge status={order.type} />
                        </td>
                        <td className="px-6 py-3">
                          <StatusBadge status={order.status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
