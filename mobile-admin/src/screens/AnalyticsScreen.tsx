import React, { useCallback, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  BarChart3,
  Coins,
  FileSpreadsheet,
  IndianRupee,
  ShoppingBag,
} from 'lucide-react-native';
import {
  price,
  type Api,
  type Order,
  type Page,
  type Summary,
} from '../api';
import { AreaLineChart, ColumnBarChart, DonutChart } from '../components/Charts';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingView,
  SegmentedControl,
  StatCard,
  StatusBadge,
} from '../components/ui';
import { monoFont, radii, type ThemePalette } from '../theme';
import { useResource } from '../useResource';
import { errorNote, formatTimezoneShort } from '../utils';

type Period = 'today' | '7d' | '30d' | '12m';

const PERIOD_LABELS: Record<Period, string> = {
  today: 'Today',
  '7d': '7 days',
  '30d': '30 days',
  '12m': '12 mo',
};

const PERIOD_TITLES: Record<Period, string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '12m': 'Last 12 months',
};

const COMPARE_LABELS: Record<Period, string> = {
  today: 'vs yesterday',
  '7d': 'vs previous 7 days',
  '30d': 'vs previous 30 days',
  '12m': 'vs previous 12 months',
};

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function compactRupee(val: number): string {
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`;
  return `₹${Math.round(val)}`;
}

export function AnalyticsScreen({
  api,
  timezone,
  theme,
}: {
  api: Api;
  timezone?: string | null;
  theme: ThemePalette;
}) {
  const [period, setPeriod] = useState<Period>('7d');
  const [exporting, setExporting] = useState(false);

  const load = useCallback(
    () => api.get<Summary>('/metrics/sales-summary?timeframe=' + period),
    [api, period],
  );
  const { data, loading, refreshing, error, reload } = useResource(load, 30000);

  const activeTz = timezone || data?.timeZone || 'Asia/Kolkata';
  const tzLabel = formatTimezoneShort(activeTz);
  const periodTitle = PERIOD_TITLES[period];
  const compareLabel = COMPARE_LABELS[period];

  const revenueTrend = data?.revenueTrend ?? [];
  const peakHours = data?.peakHours ?? [];
  const categorySales = [...(data?.categorySales ?? [])].sort(
    (a, b) => b.value - a.value,
  );
  const totalCategoryRevenue = categorySales.reduce(
    (sum, c) => sum + c.revenue,
    0,
  );

  // Exact harmonious Burgundy, Champagne & warm hospitality chart palette from web
  const CATEGORY_COLORS = [
    theme.primary,
    theme.accent,
    theme.primaryDark,
    theme.secondary,
    '#7D6052',
    '#A87C78',
    theme.textMuted,
  ];

  const busiestHour = peakHours.reduce<{ hour: string; orders: number } | null>(
    (best, cur) =>
      cur.orders > 0 && (!best || cur.orders > best.orders) ? cur : best,
    null,
  );

  async function exportCsv() {
    if (!data || exporting) return;
    setExporting(true);
    try {
      const orders: Order[] = [];
      let page = 1;
      let totalPages = 1;
      const rangeParams = data.range
        ? `&from=${encodeURIComponent(data.range.from)}&to=${encodeURIComponent(data.range.to)}`
        : '';

      do {
        const result = await api.get<Page<Order>>(
          `/orders?page=${page}&limit=100${rangeParams}`,
        );
        orders.push(...(result.data ?? []));
        totalPages = result.meta?.totalPages ?? 1;
        page++;
      } while (page <= totalPages && page <= 10);

      if (orders.length === 0) {
        Alert.alert('Nothing to export', 'No orders in the selected range.');
        return;
      }

      const rows: string[] = [
        [
          'Order Number',
          'Customer Name',
          'Phone',
          'Type',
          'Total (INR)',
          'Status',
          'Date',
          'Time',
        ].join(','),
      ];

      for (const order of orders) {
        const when = new Date(order.createdAt);
        const valid = !Number.isNaN(when.getTime());
        rows.push(
          [
            csvCell(order.orderNumber),
            csvCell(order.customerName),
            csvCell(order.customerPhone ?? ''),
            csvCell(order.type),
            csvCell(order.total),
            csvCell(order.status),
            csvCell(valid ? when.toLocaleDateString('en-CA', { timeZone: activeTz }) : ''),
            csvCell(
              valid
                ? when.toLocaleTimeString('en-IN', {
                    timeZone: activeTz,
                    hour12: false,
                  })
                : '',
            ),
          ].join(','),
        );
      }

      await Share.share({
        title: `orders_export_${period}.csv`,
        message: rows.join('\n') + '\n',
      });
    } catch (e) {
      Alert.alert('Export failed', errorNote(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => reload('refresh')}
          tintColor={theme.primary}
          colors={[theme.primary]}
        />
      }
    >
      {/* Top stale-data warning banner (matching web analytics) */}
      {error && data ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.warnBanner,
            {
              backgroundColor: theme.warningBg,
              borderColor: theme.warningBorder,
            },
          ]}
        >
          <Text style={[styles.warnText, { color: theme.warning }]}>
            Live refresh failed. Showing the last successful update.
          </Text>
        </View>
      ) : null}

      <View style={styles.controlsRow}>
        <View style={styles.flex}>
          <Text style={[styles.metaNote, { color: theme.textMuted }]}>
            KPIs, charts &amp; CSV aligned in {tzLabel} time
          </Text>
        </View>
        <Button
          title={exporting ? 'Exporting…' : 'Export CSV'}
          size="sm"
          icon={FileSpreadsheet}
          loading={exporting}
          disabled={!data}
          theme={theme}
          onPress={exportCsv}
        />
      </View>

      <SegmentedControl<Period>
        values={['today', '7d', '30d', '12m']}
        labels={PERIOD_LABELS}
        active={period}
        onChange={setPeriod}
        theme={theme}
      />

      {!data && error ? (
        <ErrorBanner
          message={error}
          onRetry={() => reload('load')}
          theme={theme}
        />
      ) : null}

      {loading && !data ? (
        <LoadingView label="Loading analytics…" theme={theme} />
      ) : null}

      {data && (
        <>
          {/* 3 KPI Summary Cards */}
          <StatCard
            title={`Gross sales (${periodTitle})`}
            value={price(data.periodStats.revenue)}
            trend={data.periodStats.revenueDiff}
            trendLabel={compareLabel}
            icon={IndianRupee}
            theme={theme}
          />

          <View style={styles.kpiRow}>
            <StatCard
              title={`Orders (${PERIOD_LABELS[period]})`}
              value={String(data.periodStats.orders)}
              trend={data.periodStats.ordersDiff}
              trendLabel={compareLabel}
              icon={ShoppingBag}
              theme={theme}
              style={styles.halfCard}
            />
            <StatCard
              title="Avg order value"
              value={price(data.periodStats.averageOrderValue)}
              trend={data.periodStats.averageOrderValueDiff}
              trendLabel={compareLabel}
              icon={Coins}
              theme={theme}
              style={styles.halfCard}
            />
          </View>

          {/* 1. Revenue Progression (SVG AreaChart) */}
          <Card theme={theme} style={styles.sectionCard}>
            <View>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Revenue progression
              </Text>
              <Text style={[styles.sectionSub, { color: theme.textMuted }]}>
                {period === 'today' && `Gross revenue today (${tzLabel})`}
                {period === '7d' && 'Daily gross revenue over the last 7 days'}
                {period === '30d' && 'Daily gross revenue over the last 30 days'}
                {period === '12m' && 'Monthly gross revenue over the last 12 months'}
              </Text>
            </View>
            {revenueTrend.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No revenue data"
                description="Tap another timeframe or wait for incoming orders."
                theme={theme}
              />
            ) : (
              <AreaLineChart
                data={revenueTrend.map(p => ({
                  label: p.date,
                  value: p.revenue,
                }))}
                theme={theme}
                formatY={compactRupee}
                formatTooltip={pt => price(pt.value)}
              />
            )}
          </Card>

          {/* 2. Peak Operating Hours (SVG BarChart across 24 hours) */}
          <Card theme={theme} style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.flex}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Peak operating hours
                </Text>
                <Text style={[styles.sectionSub, { color: theme.textMuted }]}>
                  Non-cancelled orders by hour ({tzLabel})
                </Text>
              </View>
              {busiestHour && (
                <StatusBadge
                  label={`Peak ${busiestHour.hour}`}
                  tone="warning"
                  theme={theme}
                />
              )}
            </View>
            <ColumnBarChart
              data={peakHours.map(h => ({ label: h.hour, value: h.orders }))}
              barColor={theme.primaryDark}
              theme={theme}
              formatTooltip={pt => `${pt.value} order${pt.value === 1 ? '' : 's'}`}
            />
          </Card>

          {/* 3. Category Performance (SVG DonutChart) */}
          <Card theme={theme} style={styles.sectionCard}>
            <View>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Category performance
              </Text>
              <Text style={[styles.sectionSub, { color: theme.textMuted }]}>
                Items sold by menu category in the selected period
              </Text>
            </View>
            {categorySales.length === 0 ? (
              <Text style={[styles.emptyChartNote, { color: theme.textMuted }]}>
                No sales recorded in this period
              </Text>
            ) : (
              <View style={styles.donutSection}>
                <DonutChart
                  data={categorySales}
                  colors={CATEGORY_COLORS}
                  theme={theme}
                />
                <View style={styles.legendGrid}>
                  {categorySales.map((entry, index) => {
                    const share =
                      totalCategoryRevenue > 0
                        ? Math.round(
                            (entry.revenue / totalCategoryRevenue) * 100,
                          )
                        : 0;
                    return (
                      <View key={entry.name} style={styles.legendItem}>
                        <View
                          style={[
                            styles.legendDot,
                            {
                              backgroundColor:
                                CATEGORY_COLORS[index % CATEGORY_COLORS.length],
                            },
                          ]}
                        />
                        <Text
                          style={[styles.legendName, { color: theme.text }]}
                          numberOfLines={1}
                        >
                          {entry.name}
                        </Text>
                        <Text
                          style={[
                            styles.legendMeta,
                            { color: theme.textMuted },
                          ]}
                        >
                          {entry.value} ({share}%)
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            )}
          </Card>

          {/* 4. Order Volume (SVG BarChart) */}
          <Card theme={theme} style={styles.sectionCard}>
            <View>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Order volume
              </Text>
              <Text style={[styles.sectionSub, { color: theme.textMuted }]}>
                Non-cancelled orders across the selected period
              </Text>
            </View>
            <ColumnBarChart
              data={revenueTrend.map(p => ({ label: p.date, value: p.orders }))}
              barColor={theme.accent}
              theme={theme}
              formatTooltip={pt => `${pt.value} order${pt.value === 1 ? '' : 's'}`}
            />
          </Card>

          {/* 5. Top Selling Dishes */}
          {data.topItems && data.topItems.length > 0 && (
            <Card theme={theme} style={styles.sectionCard}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Top selling dishes
              </Text>
              <View>
                {data.topItems.slice(0, 5).map((item, idx) => (
                  <View
                    key={item.name}
                    style={[
                      styles.topRow,
                      idx > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: theme.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.rankBadge,
                        {
                          backgroundColor: theme.bg,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.rankText,
                          { color: theme.primaryDark },
                        ]}
                      >
                        {idx + 1}
                      </Text>
                    </View>
                    <View style={styles.flex}>
                      <Text
                        style={[styles.topName, { color: theme.text }]}
                        numberOfLines={1}
                      >
                        {item.name}
                      </Text>
                      <Text
                        style={[styles.topMeta, { color: theme.textMuted }]}
                      >
                        {item.salesCount} sold · {item.category}
                      </Text>
                    </View>
                    <Text style={[styles.topPrice, { color: theme.text }]}>
                      {price(item.revenue)}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: 16,
    gap: 12,
    paddingBottom: 28,
  },
  warnBanner: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.control,
    borderWidth: 1,
  },
  warnText: {
    fontSize: 12,
    fontWeight: '500',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  metaNote: {
    fontSize: 12,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfCard: {
    flex: 1,
  },
  sectionCard: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionSub: {
    fontSize: 11,
    marginTop: 2,
  },
  emptyChartNote: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 24,
  },
  donutSection: {
    alignItems: 'center',
    gap: 14,
    paddingVertical: 4,
  },
  legendGrid: {
    width: '100%',
    gap: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  legendName: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  legendMeta: {
    fontSize: 11,
    fontFamily: monoFont,
    fontVariant: ['tabular-nums'],
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  rankBadge: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: monoFont,
  },
  topName: {
    fontSize: 13,
    fontWeight: '600',
  },
  topMeta: {
    fontSize: 11,
    marginTop: 1,
  },
  topPrice: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
