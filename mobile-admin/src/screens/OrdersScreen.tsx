import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Search,
  ShoppingBag,
  User,
  X,
} from 'lucide-react-native';
import {
  label,
  nextStatus,
  orderPath,
  price,
  type Api,
  type Order,
  type Page,
  type Status,
} from '../api';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FilterChips,
  LoadingView,
  StatusBadge,
  orderTypeTone,
  statusTone,
} from '../components/ui';
import { cardShadow, monoFont, radii, type ThemePalette } from '../theme';
import { useResource } from '../useResource';
import {
  ORDER_CTA,
  ORDER_STEPS,
  STATUS_DISPLAY,
  errorNote,
  formatOrderType,
  storeDateTime,
  storeTime,
} from '../utils';

const FILTER_VALUES: readonly (Status | 'ALL')[] = [
  'ALL',
  'PENDING',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'COMPLETED',
  'CANCELLED',
];

const FILTER_LABELS: Partial<Record<Status | 'ALL', string>> = {
  ALL: 'All',
  PENDING: 'Received',
  CONFIRMED: 'Confirmed',
  PREPARING: 'In Kitchen',
  READY: 'Ready',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

function OrderDetailsView({
  api,
  orderId,
  timezone,
  theme,
  close,
}: {
  api: Api;
  orderId: string;
  timezone?: string | null;
  theme: ThemePalette;
  close: () => void;
}) {
  const path = '/orders/' + encodeURIComponent(orderId);
  const load = useCallback(() => api.get<Order>(path), [api, path]);
  const res = useResource(load);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const guard = useRef(false);
  const order = res.data;

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => back.remove();
  }, [close]);

  async function advance() {
    if (!order || guard.current) return;
    const status = nextStatus[order.status];
    if (!status) return;
    guard.current = true;
    setBusy(true);
    setError('');
    try {
      await api.patch(path + '/status', {
        status,
        expectedVersion: order.version,
      });
    } catch (e) {
      setError(errorNote(e));
    } finally {
      await res.reload('refresh');
      guard.current = false;
      setBusy(false);
    }
  }

  const currentStepIdx = order ? ORDER_STEPS.indexOf(order.status) : -1;
  const ctaLabel = order ? ORDER_CTA[order.status] : undefined;

  return (
    <View style={styles.flex}>
      {/* Native Back Navigation Bar */}
      <View
        style={[
          styles.detailNav,
          { backgroundColor: theme.surface, borderBottomColor: theme.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to orders"
          hitSlop={10}
          onPress={close}
          style={({ pressed }) => [
            styles.backBtn,
            { backgroundColor: pressed ? theme.bg : 'transparent' },
          ]}
        >
          <ArrowLeft size={20} color={theme.text} strokeWidth={1.8} />
        </Pressable>
        <View style={styles.detailNavCopy}>
          <Text style={[styles.detailNavTitle, { color: theme.text }]}>
            {order ? order.orderNumber : 'Order details'}
          </Text>
          {order && (
            <Text style={[styles.detailNavSub, { color: theme.textMuted }]}>
              {label(order.source)} · {storeDateTime(order.createdAt, timezone || 'Asia/Kolkata')}
            </Text>
          )}
        </View>
        {order && (
          <StatusBadge
            label={STATUS_DISPLAY[order.status] ?? label(order.status)}
            tone={statusTone(order.status)}
            dot
            theme={theme}
          />
        )}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.detailContent,
          ctaLabel ? styles.detailContentWithFooter : null,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={res.refreshing}
            onRefresh={() => res.reload('refresh')}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        <ErrorBanner
          message={res.error}
          onRetry={() => res.reload('load')}
          theme={theme}
        />
        <ErrorBanner message={error} theme={theme} />

        {res.loading && !order ? (
          <LoadingView label="Loading order…" theme={theme} />
        ) : null}

        {order && (
          <>
            {/* Order Status Stepper */}
            {order.status !== 'CANCELLED' && (
              <Card theme={theme} style={styles.stepperCard}>
                <Text style={[styles.sectionKicker, { color: theme.textMuted }]}>
                  Kitchen progress
                </Text>
                <View style={styles.stepperRow}>
                  {ORDER_STEPS.map((step, idx) => {
                    const completed = idx < currentStepIdx;
                    const current = idx === currentStepIdx;
                    const active = completed || current;
                    return (
                      <React.Fragment key={step}>
                        <View style={styles.stepNodeWrap}>
                          <View
                            style={[
                              styles.stepCircle,
                              {
                                backgroundColor: completed
                                  ? theme.success
                                  : current
                                  ? theme.primary
                                  : theme.bg,
                                borderColor: completed
                                  ? theme.success
                                  : current
                                  ? theme.primary
                                  : theme.border,
                              },
                            ]}
                          >
                            {completed ? (
                              <Check size={11} color="#FFFFFF" strokeWidth={2.5} />
                            ) : (
                              <View
                                style={[
                                  styles.stepInnerDot,
                                  {
                                    backgroundColor: current
                                      ? '#FFFFFF'
                                      : theme.textMuted,
                                  },
                                ]}
                              />
                            )}
                          </View>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.stepLabel,
                              {
                                color: active ? theme.text : theme.textMuted,
                                fontWeight: current ? '700' : '500',
                              },
                            ]}
                          >
                            {STATUS_DISPLAY[step].split(' ').pop()}
                          </Text>
                        </View>
                        {idx < ORDER_STEPS.length - 1 && (
                          <View
                            style={[
                              styles.stepConnector,
                              {
                                backgroundColor:
                                  idx < currentStepIdx
                                    ? theme.success
                                    : theme.border,
                              },
                            ]}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </View>
              </Card>
            )}

            {/* Customer & Meta Card */}
            <Card theme={theme} style={styles.metaCard}>
              <View style={styles.metaTopRow}>
                <View
                  style={[
                    styles.avatarMini,
                    { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
                  ]}
                >
                  <User size={16} color={theme.primaryDark} strokeWidth={1.7} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.customerName, { color: theme.text }]}>
                    {order.customerName}
                  </Text>
                  <Text style={[styles.customerMeta, { color: theme.textMuted }]}>
                    {formatOrderType(order.type)} · {label(order.source)}
                  </Text>
                </View>
                <StatusBadge
                  label={label(order.paymentStatus)}
                  tone={order.paymentStatus === 'PAID' ? 'success' : 'warning'}
                  theme={theme}
                />
              </View>

              {!!order.notes && (
                <View
                  style={[
                    styles.notesBox,
                    {
                      backgroundColor: theme.warningBg,
                      borderColor: theme.warningBorder,
                    },
                  ]}
                >
                  <FileText size={14} color={theme.warning} strokeWidth={1.7} />
                  <Text style={[styles.notesText, { color: theme.warning }]}>
                    {order.notes}
                  </Text>
                </View>
              )}
            </Card>

            {/* Itemized Receipt Card */}
            <Card theme={theme} style={styles.itemsCard}>
              <View style={styles.itemsHeader}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Order items
                </Text>
                <Text style={[styles.itemCount, { color: theme.textMuted }]}>
                  {order.items?.reduce((acc, i) => acc + i.quantity, 0) ?? 0} qty
                </Text>
              </View>

              <View
                style={[styles.itemsList, { borderColor: theme.border }]}
              >
                {order.items?.map((item, idx) => (
                  <View
                    key={item.id}
                    style={[
                      styles.lineItem,
                      idx > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: theme.border,
                      },
                    ]}
                  >
                    <View style={styles.lineTop}>
                      <View
                        style={[
                          styles.qtyBadge,
                          { backgroundColor: theme.bg, borderColor: theme.border },
                        ]}
                      >
                        <Text style={[styles.qtyText, { color: theme.primaryDark }]}>
                          {item.quantity}×
                        </Text>
                      </View>
                      <Text style={[styles.lineName, { color: theme.text }]}>
                        {item.menuItemName}
                      </Text>
                    </View>
                    {item.modifiers?.map(mod => (
                      <Text
                        key={mod.id}
                        style={[styles.modText, { color: theme.textMuted }]}
                      >
                        + {mod.quantity > 1 ? `${mod.quantity}× ` : ''}
                        {mod.modifierName}
                      </Text>
                    ))}
                    {!!item.notes && (
                      <Text style={[styles.modText, { color: theme.warning }]}>
                        Note: {item.notes}
                      </Text>
                    )}
                  </View>
                ))}
              </View>

              <View style={styles.totalRow}>
                <Text style={[styles.totalLabel, { color: theme.textMuted }]}>
                  Order total
                </Text>
                <Text style={[styles.totalValue, { color: theme.primaryDark }]}>
                  {price(order.total)}
                </Text>
              </View>
            </Card>
          </>
        )}
      </ScrollView>

      {/* Sticky One-Handed Action Bar */}
      {order && ctaLabel && (
        <View
          style={[
            styles.stickyFooter,
            { backgroundColor: theme.surface, borderTopColor: theme.border },
          ]}
        >
          <Button
            title={busy ? 'Updating…' : ctaLabel}
            theme={theme}
            size="lg"
            loading={busy}
            disabled={res.loading || !!res.error}
            icon={Check}
            onPress={advance}
          />
        </View>
      )}
    </View>
  );
}

export function OrdersScreen({
  api,
  timezone,
  theme,
}: {
  api: Api;
  timezone?: string | null;
  theme: ThemePalette;
}) {
  const [status, setStatus] = useState<Status | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const close = useCallback(() => setSelectedId(null), []);
  const load = useCallback(
    () => api.get<Page<Order>>(orderPath(page, status, search)),
    [api, page, search, status],
  );
  const res = useResource(load, selectedId ? undefined : 20000);

  if (selectedId) {
    return (
      <OrderDetailsView
        api={api}
        orderId={selectedId}
        timezone={timezone}
        theme={theme}
        close={close}
      />
    );
  }

  function applySearch() {
    setPage(1);
    setSearch(query);
  }

  function clearSearch() {
    setQuery('');
    setPage(1);
    setSearch('');
  }

  const getStatusDot = (val: Status | 'ALL') => {
    switch (val) {
      case 'PENDING':
      case 'CONFIRMED':
        return theme.primary;
      case 'PREPARING':
        return theme.accent;
      case 'READY':
        return theme.success;
      case 'CANCELLED':
        return theme.danger;
      default:
        return undefined;
    }
  };

  return (
    <FlatList
      keyboardShouldPersistTaps="handled"
      data={res.data?.data ?? []}
      keyExtractor={order => order.id}
      contentContainerStyle={styles.listContent}
      refreshControl={
        <RefreshControl
          refreshing={res.refreshing}
          onRefresh={() => res.reload('refresh')}
          tintColor={theme.primary}
          colors={[theme.primary]}
        />
      }
      ListHeaderComponent={
        <View style={styles.listHeader}>
          {/* Native Search Bar */}
          <View
            style={[
              styles.searchWrap,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Search size={16} color={theme.textMuted} strokeWidth={1.75} />
            <TextInput
              accessibilityLabel="Find an order"
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={applySearch}
              returnKeyType="search"
              placeholder="Search order # or customer"
              placeholderTextColor={theme.textMuted}
              style={[styles.searchInput, { color: theme.text }]}
            />
            {query.length > 0 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                hitSlop={8}
                onPress={clearSearch}
              >
                <X size={16} color={theme.textMuted} strokeWidth={1.8} />
              </Pressable>
            )}
          </View>

          <FilterChips<Status | 'ALL'>
            values={FILTER_VALUES}
            labels={FILTER_LABELS}
            active={status}
            dotColor={getStatusDot}
            onChange={val => {
              setPage(1);
              setStatus(val);
            }}
            theme={theme}
          />

          <ErrorBanner
            message={res.error}
            onRetry={() => res.reload('load')}
            theme={theme}
          />
        </View>
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Open order ' + item.orderNumber}
          onPress={() => setSelectedId(item.id)}
          style={({ pressed }) => [
            styles.ticketCard,
            cardShadow,
            {
              backgroundColor: pressed ? theme.surfaceSubtle : theme.surface,
              borderColor: pressed ? theme.secondary : theme.border,
              transform: [{ scale: pressed ? 0.99 : 1 }],
            },
          ]}
        >
          <View style={styles.ticketTop}>
            <View style={styles.ticketIdRow}>
              <Text style={[styles.orderNum, { color: theme.primaryDark }]}>
                {item.orderNumber}
              </Text>
              <View style={styles.timeRow}>
                <Clock size={12} color={theme.textMuted} strokeWidth={1.6} />
                <Text style={[styles.timeText, { color: theme.textMuted }]}>
                  {storeTime(item.createdAt, timezone || 'Asia/Kolkata')}
                </Text>
              </View>
            </View>
            <StatusBadge
              label={STATUS_DISPLAY[item.status] ?? label(item.status)}
              tone={statusTone(item.status)}
              dot
              theme={theme}
            />
          </View>

          <View style={styles.ticketMiddle}>
            <Text style={[styles.ticketCustomer, { color: theme.text }]} numberOfLines={1}>
              {item.customerName}
            </Text>
            <View style={styles.ticketBadges}>
              <StatusBadge
                label={formatOrderType(item.type)}
                tone={orderTypeTone(item.type)}
                theme={theme}
              />
              <Text style={[styles.sourceText, { color: theme.textMuted }]}>
                {label(item.source)}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.ticketFooter,
              { borderTopColor: theme.border },
            ]}
          >
            <Text style={[styles.totalText, { color: theme.text }]}>
              {price(item.total)}
            </Text>
            <View style={styles.openHint}>
              <Text style={[styles.openHintText, { color: theme.primary }]}>
                View ticket
              </Text>
              <ChevronRight size={15} color={theme.primary} strokeWidth={1.9} />
            </View>
          </View>
        </Pressable>
      )}
      ListEmptyComponent={
        res.loading ? (
          <LoadingView label="Loading orders…" theme={theme} />
        ) : !res.error ? (
          <EmptyState
            icon={ShoppingBag}
            title="No orders found"
            description="No tickets match this status or search filter right now."
            theme={theme}
          />
        ) : undefined
      }
      ListFooterComponent={
        !!res.data && res.data.meta.totalPages > 1 ? (
          <View
            style={[
              styles.paginationBar,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              disabled={page <= 1}
              onPress={() => setPage(p => Math.max(1, p - 1))}
              style={[styles.pageBtn, page <= 1 && styles.dim]}
            >
              <ChevronLeft size={16} color={theme.text} strokeWidth={1.8} />
              <Text style={[styles.pageBtnText, { color: theme.text }]}>Prev</Text>
            </Pressable>
            <Text style={[styles.pageInfo, { color: theme.textMuted }]}>
              Page {page} of {res.data.meta.totalPages}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={page >= res.data.meta.totalPages}
              onPress={() => setPage(p => p + 1)}
              style={[
                styles.pageBtn,
                page >= res.data.meta.totalPages && styles.dim,
              ]}
            >
              <Text style={[styles.pageBtnText, { color: theme.text }]}>Next</Text>
              <ChevronRight size={16} color={theme.text} strokeWidth={1.8} />
            </Pressable>
          </View>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  dim: { opacity: 0.4 },
  listContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 24,
  },
  listHeader: {
    gap: 10,
    marginBottom: 2,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: radii.control,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  ticketCard: {
    borderWidth: 1,
    borderRadius: radii.card,
    padding: 14,
    gap: 10,
  },
  ticketTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  ticketIdRow: {
    gap: 2,
  },
  orderNum: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: monoFont,
    fontVariant: ['tabular-nums'],
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeText: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  ticketMiddle: {
    gap: 6,
  },
  ticketCustomer: {
    fontSize: 15,
    fontWeight: '600',
  },
  ticketBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sourceText: {
    fontSize: 11,
    fontWeight: '500',
  },
  ticketFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  totalText: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  openHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  openHintText: {
    fontSize: 12,
    fontWeight: '600',
  },
  paginationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radii.control,
    borderWidth: 1,
    marginTop: 4,
  },
  pageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  pageBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  pageInfo: {
    fontSize: 12,
    fontFamily: monoFont,
    fontVariant: ['tabular-nums'],
  },
  detailNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailNavCopy: {
    flex: 1,
    minWidth: 0,
  },
  detailNavTitle: {
    fontSize: 15,
    fontWeight: '700',
    fontFamily: monoFont,
  },
  detailNavSub: {
    fontSize: 11,
    marginTop: 1,
  },
  detailContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 24,
  },
  detailContentWithFooter: {
    paddingBottom: 96,
  },
  stepperCard: {
    gap: 12,
  },
  sectionKicker: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  stepNodeWrap: {
    alignItems: 'center',
    gap: 5,
    width: 56,
  },
  stepCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepInnerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  stepLabel: {
    fontSize: 10,
    textAlign: 'center',
  },
  stepConnector: {
    flex: 1,
    height: 2,
    marginTop: 10,
    marginHorizontal: -10,
    borderRadius: 1,
  },
  metaCard: {
    gap: 12,
  },
  metaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarMini: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customerName: {
    fontSize: 15,
    fontWeight: '700',
  },
  customerMeta: {
    fontSize: 12,
    marginTop: 1,
  },
  notesBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: radii.control,
    borderWidth: 1,
  },
  notesText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  itemsCard: {
    gap: 12,
  },
  itemsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  itemCount: {
    fontSize: 12,
    fontFamily: monoFont,
  },
  itemsList: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  lineItem: {
    paddingVertical: 10,
    gap: 3,
  },
  lineTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qtyBadge: {
    minWidth: 26,
    height: 22,
    borderRadius: 5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  qtyText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: monoFont,
  },
  lineName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  modText: {
    fontSize: 12,
    paddingLeft: 34,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  stickyFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 16 : 12,
    borderTopWidth: 1,
  },
});
