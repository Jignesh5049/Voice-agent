import React, { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ChevronRight,
  Clock,
  IndianRupee,
  ShoppingBag,
  TrendingUp,
  Users,
  UtensilsCrossed,
} from 'lucide-react-native';
import { price, type Api, type Summary } from '../api';
import {
  Card,
  ErrorBanner,
  LoadingView,
  SegmentedControl,
  StatCard,
} from '../components/ui';
import { cardShadow, monoFont, radii, type ThemePalette } from '../theme';
import { useResource } from '../useResource';
import type { Tab } from '../utils';

type Period = 'today' | '7d' | '30d' | '12m';

const PERIOD_LABELS: Record<Period, string> = {
  today: 'Today',
  '7d': '7 days',
  '30d': '30 days',
  '12m': '12 mo',
};

const COMPARE_LABELS: Record<Period, string> = {
  today: 'vs yesterday',
  '7d': 'vs prior 7d',
  '30d': 'vs prior 30d',
  '12m': 'vs prior 12m',
};

export function OverviewScreen({
  api,
  theme,
  onNavigate,
  onOpenMenu,
  onActiveOrdersChange,
}: {
  api: Api;
  theme: ThemePalette;
  onNavigate: (tab: Tab) => void;
  onOpenMenu: () => void;
  onActiveOrdersChange?: (count: number) => void;
}) {
  const [period, setPeriod] = useState<Period>('today');
  const load = useCallback(async () => {
    const summary = await api.get<Summary>(
      '/metrics/sales-summary?timeframe=' + period,
    );
    if (onActiveOrdersChange && typeof summary?.stats?.activeOrders === 'number') {
      onActiveOrdersChange(summary.stats.activeOrders);
    }
    return summary;
  }, [api, period, onActiveOrdersChange]);

  const { data, loading, refreshing, error, reload } = useResource(load, 30000);
  const compareLabel = COMPARE_LABELS[period];
  const trendBars = data?.revenueTrend ?? [];
  const maxTrend = Math.max(...trendBars.map(p => p.revenue), 1);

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
      <SegmentedControl<Period>
        values={['today', '7d', '30d', '12m']}
        labels={PERIOD_LABELS}
        active={period}
        onChange={setPeriod}
        theme={theme}
      />

      <ErrorBanner
        message={error}
        onRetry={() => reload('load')}
        theme={theme}
      />

      {loading && !data ? (
        <LoadingView label="Loading sales summary…" theme={theme} />
      ) : null}

      {data && (
        <>
          {/* Deep Burgundy Hero Sales Card */}
          <View
            style={[
              styles.heroCard,
              cardShadow,
              { backgroundColor: theme.primaryDark },
            ]}
          >
            <View style={styles.heroTopRow}>
              <Text style={[styles.heroEyebrow, { color: theme.secondary }]}>
                GROSS ORDER SALES
              </Text>
              {data.periodStats.revenueDiff !== undefined &&
                data.periodStats.revenueDiff !== null && (
                  <View
                    style={[
                      styles.heroTrendPill,
                      {
                        backgroundColor: 'rgba(255, 255, 255, 0.14)',
                        borderColor: 'rgba(214, 189, 165, 0.3)',
                      },
                    ]}
                  >
                    <TrendingUp size={12} color={theme.secondary} strokeWidth={2} />
                    <Text style={[styles.heroTrendText, { color: theme.onDark }]}>
                      {data.periodStats.revenueDiff > 0 ? '+' : ''}
                      {data.periodStats.revenueDiff}% {compareLabel}
                    </Text>
                  </View>
                )}
            </View>

            <Text
              style={[styles.heroValue, { color: theme.onDark }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {price(data.periodStats.revenue)}
            </Text>

            <Text style={[styles.heroFoot, { color: theme.onDarkMuted }]}>
              Excludes cancelled orders; includes unpaid orders · {PERIOD_LABELS[period]}
            </Text>
          </View>

          {/* 2x2 Stat Grid matching web StatCard */}
          <View style={styles.grid}>
            <StatCard
              title="Period orders"
              value={String(data.periodStats.orders)}
              trend={data.periodStats.ordersDiff}
              trendLabel={compareLabel}
              icon={ShoppingBag}
              theme={theme}
              style={styles.gridTile}
            />
            <StatCard
              title="Average order"
              value={price(data.periodStats.averageOrderValue)}
              trend={data.periodStats.averageOrderValueDiff}
              trendLabel={compareLabel}
              icon={IndianRupee}
              theme={theme}
              style={styles.gridTile}
            />
            <StatCard
              title="Active orders"
              value={String(data.stats.activeOrders)}
              subtitle="Open in kitchen queue"
              icon={Clock}
              theme={theme}
              style={styles.gridTile}
            />
            <StatCard
              title="Today's sales"
              value={price(data.stats.todayRevenue ?? data.periodStats.revenue)}
              trend={data.stats.todayRevenueDiff}
              trendLabel="vs yesterday"
              icon={TrendingUp}
              theme={theme}
              style={styles.gridTile}
            />
          </View>

          {/* Mini Revenue Trend Bars (pure RN, no chart library overhead) */}
          {trendBars.length > 1 && (
            <Card theme={theme} style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    Revenue trend
                  </Text>
                  <Text style={[styles.sectionSub, { color: theme.textMuted }]}>
                    {PERIOD_LABELS[period]} breakdown in INR
                  </Text>
                </View>
              </View>
              <View style={styles.chartRow}>
                {trendBars.slice(-12).map((point, idx) => {
                  const pct = Math.max(
                    point.revenue > 0 ? 10 : 4,
                    Math.round((point.revenue / maxTrend) * 100),
                  );
                  return (
                    <View key={`${point.date}-${idx}`} style={styles.barCol}>
                      <View
                        style={[
                          styles.barTrack,
                          { backgroundColor: theme.surfaceSubtle },
                        ]}
                      >
                        <View
                          style={[
                            styles.barFill,
                            {
                              height: `${pct}%`,
                              backgroundColor:
                                point.revenue > 0 ? theme.primary : theme.border,
                            },
                          ]}
                        />
                      </View>
                      <Text
                        style={[styles.barLabel, { color: theme.textMuted }]}
                        numberOfLines={1}
                      >
                        {point.date.split(' ')[0]}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </Card>
          )}

          {/* Top Sellers */}
          {data.topItems && data.topItems.length > 0 && (
            <Card theme={theme} style={styles.sectionCard}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Top sellers
              </Text>
              <View style={styles.topList}>
                {data.topItems.slice(0, 4).map((item, idx) => (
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
                        styles.rankPill,
                        { backgroundColor: theme.bg, borderColor: theme.border },
                      ]}
                    >
                      <Text style={[styles.rankText, { color: theme.primaryDark }]}>
                        {idx + 1}
                      </Text>
                    </View>
                    <View style={styles.topCopy}>
                      <Text
                        style={[styles.topName, { color: theme.text }]}
                        numberOfLines={1}
                      >
                        {item.name}
                      </Text>
                      <Text style={[styles.topMeta, { color: theme.textMuted }]}>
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

      {/* Quick Actions */}
      <Card theme={theme} style={styles.actionsCard}>
        <Text style={[styles.actionsHeader, { color: theme.textMuted }]}>
          Quick actions
        </Text>
        <QuickAction
          title="Open order queue"
          subtitle="Track incoming tickets and update kitchen status"
          icon={ShoppingBag}
          badge={data?.stats.activeOrders}
          onPress={() => onNavigate('Orders')}
          theme={theme}
        />
        <QuickAction
          title="Manage menu"
          subtitle="Update item prices and live availability"
          icon={UtensilsCrossed}
          onPress={onOpenMenu}
          theme={theme}
          divider
        />
        <QuickAction
          title="Customer lookup"
          subtitle="Find order history and loyalty balance by phone"
          icon={Users}
          onPress={() => onNavigate('Customers')}
          theme={theme}
          divider
        />
      </Card>
    </ScrollView>
  );
}

function QuickAction({
  title,
  subtitle,
  icon: Icon,
  badge,
  onPress,
  theme,
  divider = false,
}: {
  title: string;
  subtitle: string;
  icon: typeof ShoppingBag;
  badge?: number;
  onPress: () => void;
  theme: ThemePalette;
  divider?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionRow,
        divider && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.border,
        },
        pressed && { backgroundColor: theme.surfaceSubtle },
      ]}
    >
      <View
        style={[
          styles.actionIconBox,
          { backgroundColor: theme.primarySoft, borderColor: theme.infoBorder },
        ]}
      >
        <Icon size={16} color={theme.primary} strokeWidth={1.75} />
      </View>
      <View style={styles.actionCopy}>
        <Text style={[styles.actionTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.actionSub, { color: theme.textMuted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {badge !== undefined && badge > 0 && (
        <View style={[styles.actionBadge, { backgroundColor: theme.primary }]}>
          <Text style={[styles.actionBadgeText, { color: theme.onPrimary }]}>
            {badge}
          </Text>
        </View>
      )}
      <ChevronRight size={18} color={theme.textMuted} strokeWidth={1.6} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    gap: 14,
    paddingBottom: 24,
  },
  heroCard: {
    borderRadius: radii.card + 2,
    padding: 18,
    gap: 10,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  heroTrendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  heroTrendText: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  heroValue: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  heroFoot: {
    fontSize: 12,
    lineHeight: 16,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  gridTile: {
    width: '48.2%',
    flexGrow: 1,
  },
  sectionCard: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionSub: {
    fontSize: 11,
    marginTop: 1,
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 5,
    height: 92,
    paddingTop: 4,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    height: '100%',
  },
  barTrack: {
    flex: 1,
    width: '100%',
    maxWidth: 18,
    borderRadius: 4,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 4,
  },
  barLabel: {
    fontSize: 9,
    fontFamily: monoFont,
  },
  topList: {
    gap: 0,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  rankPill: {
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
  topCopy: {
    flex: 1,
    minWidth: 0,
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
  actionsCard: {
    padding: 0,
    overflow: 'hidden',
  },
  actionsHeader: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  actionIconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCopy: {
    flex: 1,
    minWidth: 0,
  },
  actionTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  actionSub: {
    fontSize: 12,
    marginTop: 1,
  },
  actionBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: monoFont,
    fontVariant: ['tabular-nums'],
  },
});
