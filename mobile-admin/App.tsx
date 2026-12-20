import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { createApi, label, nextStatus, orderPath, price } from './src/api';
import type {
  Api,
  Category,
  Customer,
  MenuItem,
  Order,
  Page,
  Profile,
  Status,
  Summary,
} from './src/api';
import { DEVELOPMENT_API_ANDROID, PRODUCTION_API } from './src/config';

const fallback =
  Platform.OS === 'android'
    ? DEVELOPMENT_API_ANDROID
    : 'http://localhost:3000/api/v1';
const apiOrigin = /^https:\/\/[a-z0-9.-]+(?::[0-9]+)?\/api\/v1\/?$/.test(
  PRODUCTION_API,
)
  ? PRODUCTION_API.replace(/\/$/, '')
  : __DEV__ && !PRODUCTION_API
  ? fallback
  : '';
const colors = {
  bg: '#F5F6F0',
  surface: '#FFFFFF',
  ink: '#172820',
  muted: '#53645B',
  line: '#DCE3DC',
  green: '#164B37',
  mint: '#DBEDE3',
  warning: '#803323',
  lightWarning: '#FAE8E1',
};
const note = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again.';
const storeDate = (date: string) =>
  new Date(date).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
const orderCta: Partial<Record<Status, string>> = {
  PENDING: 'Confirm order',
  CONFIRMED: 'Start preparation',
  PREPARING: 'Mark ready',
  READY: 'Complete order',
};

type Tab = 'Overview' | 'Orders' | 'Menu' | 'Customers' | 'Account';
const tabs: Tab[] = ['Overview', 'Orders', 'Menu', 'Customers', 'Account'];

function Button({
  title,
  onPress,
  secondary = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        secondary && s.secondary,
        (pressed || disabled) && s.dim,
      ]}
    >
      <Text style={[s.buttonText, secondary && s.secondaryText]}>{title}</Text>
    </Pressable>
  );
}

function Heading({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
}) {
  return (
    <View style={s.heading}>
      <Text style={s.eyebrow}>{eyebrow}</Text>
      <Text accessibilityRole="header" style={s.title}>
        {title}
      </Text>
      <Text style={s.muted}>{subtitle}</Text>
    </View>
  );
}

function ErrorMessage({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  if (!message) return null;
  return (
    <View style={s.error}>
      <Text accessibilityRole="alert" style={s.errorText}>
        {message}
      </Text>
      {retry && <Button title="Try again" secondary onPress={retry} />}
    </View>
  );
}

function Segments<T extends string>({
  values,
  active,
  change,
  titles,
}: {
  values: readonly T[];
  active: T;
  change: (v: T) => void;
  titles?: Partial<Record<T, string>>;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={s.chips}
    >
      {values.map(value => (
        <Pressable
          key={value}
          accessibilityRole="button"
          accessibilityState={{ selected: value === active }}
          onPress={() => change(value)}
          style={[s.chip, value === active && s.chipActive]}
        >
          <Text style={[s.chipText, value === active && s.chipTextActive]}>
            {titles?.[value] ?? label(value)}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function useResource<T>(load: () => Promise<T>, interval?: number) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const busy = useRef(false);
  const reload = useCallback(
    async (silent = false) => {
      const seq = ++generation.current;
      busy.current = true;
      if (!silent) setLoading(true);
      setError('');
      try {
        const result = await load();
        if (seq === generation.current) setData(result);
      } catch (e) {
        if (seq === generation.current) setError(note(e));
      } finally {
        if (seq === generation.current) {
          busy.current = false;
          setLoading(false);
        }
      }
    },
    [load],
  );
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    setData(null);
    reload();
    const ticker = interval
      ? setInterval(() => {
          if (AppState.currentState === 'active' && !busy.current) reload(true);
        }, interval)
      : undefined;
    return () => {
      invalidate();
      clearInterval(ticker);
    };
  }, [reload, interval, invalidate]);
  return { data, loading, error, reload };
}

function Login({
  api,
  expired,
  onSuccess,
}: {
  api: Api;
  expired: boolean;
  onSuccess: (profile: Profile) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  async function submit() {
    if (submitting.current) return;
    if (!email.trim() || !password) {
      setError('Enter your staff email and password.');
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      onSuccess(await api.login(email.trim(), password));
    } catch (e) {
      setError(note(e));
    } finally {
      setPassword('');
      setBusy(false);
      submitting.current = false;
    }
  }
  return (
    <KeyboardAvoidingView
      style={s.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.login}
      >
        <View style={s.brandBadge}>
          <Text style={s.brandText}>VA</Text>
        </View>
        <Heading
          eyebrow="RESTAURANT OPERATIONS"
          title="Staff console"
          subtitle="Sign in with the same account you use on the web dashboard."
        />
        <View style={s.card}>
          <ErrorMessage
            message={
              error || (expired ? 'Your session ended. Sign in again.' : '')
            }
          />
          <Text style={s.fieldLabel}>Staff email</Text>
          <TextInput
            accessibilityLabel="Staff email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="name@restaurant.com"
            placeholderTextColor={colors.muted}
            style={s.field}
          />
          <Text style={s.fieldLabel}>Password</Text>
          <TextInput
            accessibilityLabel="Password"
            value={password}
            onChangeText={setPassword}
            autoComplete="current-password"
            secureTextEntry
            returnKeyType="go"
            onSubmitEditing={submit}
            placeholder="Enter password"
            placeholderTextColor={colors.muted}
            style={s.field}
          />
          <Button
            title={busy ? 'Signing in…' : 'Sign in'}
            disabled={busy || !apiOrigin}
            onPress={submit}
          />
          {!apiOrigin && (
            <Text style={s.muted}>
              Ask your administrator to configure the restaurant API for this
              build.
            </Text>
          )}
        </View>
        <Text style={s.muted}>For authorised restaurant staff only.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Overview({ api, openOrders }: { api: Api; openOrders: () => void }) {
  const [period, setPeriod] = useState<'today' | '7d' | '30d' | '12m'>('today');
  const load = useCallback(
    () => api.get<Summary>('/metrics/sales-summary?timeframe=' + period),
    [api, period],
  );
  const { data, loading, error, reload } = useResource(load);
  return (
    <ScrollView
      contentContainerStyle={s.content}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={reload} />
      }
    >
      <Heading
        eyebrow="RESTAURANT OPERATIONS"
        title="Overview"
        subtitle="Sales and active orders, using store time."
      />
      <Segments
        values={['today', '7d', '30d', '12m']}
        titles={{
          today: 'Today',
          '7d': '7 days',
          '30d': '30 days',
          '12m': '12 months',
        }}
        active={period}
        change={setPeriod}
      />
      <ErrorMessage message={error} retry={reload} />
      {data && (
        <>
          <View style={s.heroCard}>
            <Text style={s.heroLabel}>GROSS ORDER SALES</Text>
            <Text style={s.heroValue}>{price(data.periodStats.revenue)}</Text>
            <Text style={s.heroLabel}>
              Excludes cancelled orders; includes unpaid orders.
            </Text>
          </View>
          <View style={s.tiles}>
            <Metric
              title="Period orders"
              value={String(data.periodStats.orders)}
            />
            <Metric
              title="Average order"
              value={price(data.periodStats.averageOrderValue)}
            />
            <Metric
              title="Active orders"
              value={String(data.stats.activeOrders)}
            />
          </View>
        </>
      )}
      <Button title="Open order queue" onPress={openOrders} />
    </ScrollView>
  );
}
function Metric({ title, value }: { title: string; value: string }) {
  return (
    <View style={[s.card, s.metric]}>
      <Text style={s.muted}>{title}</Text>
      <Text style={s.cardTitle}>{value}</Text>
    </View>
  );
}

function OrderStatus({ value }: { value: Status }) {
  return (
    <View style={[s.badge, value === 'CANCELLED' && s.error]}>
      <Text style={s.badgeText}>{label(value)}</Text>
    </View>
  );
}

function OrderDetails({
  api,
  orderId,
  close,
}: {
  api: Api;
  orderId: string;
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
      setError(note(e));
    } finally {
      await res.reload();
      guard.current = false;
      setBusy(false);
    }
  }
  return (
    <ScrollView
      contentContainerStyle={s.content}
      refreshControl={
        <RefreshControl refreshing={res.loading} onRefresh={res.reload} />
      }
    >
      <Button title="Back to orders" secondary onPress={close} />
      <ErrorMessage message={res.error} retry={res.reload} />
      <ErrorMessage message={error} />
      {order && (
        <>
          <Heading
            eyebrow={'ORDER · ' + label(order.source)}
            title={order.orderNumber}
            subtitle={label(order.type) + ' · ' + storeDate(order.createdAt)}
          />
          <View style={s.card}>
            <View style={s.row}>
              <OrderStatus value={order.status} />
              <Text style={s.fieldLabel}>{label(order.paymentStatus)}</Text>
            </View>
            <Text style={s.cardTitle}>{order.customerName}</Text>
            {!!order.notes && <Text style={s.muted}>{order.notes}</Text>}
          </View>
          <View style={s.card}>
            <Text style={s.cardTitle}>Order items</Text>
            {order.items?.map(item => (
              <View key={item.id} style={s.lineItem}>
                <Text style={s.fieldLabel}>
                  {item.quantity} × {item.menuItemName}
                </Text>
                {item.modifiers?.map(mod => (
                  <Text style={s.muted} key={mod.id}>
                    {mod.quantity} × {mod.modifierName}
                  </Text>
                ))}
                {!!item.notes && <Text style={s.muted}>{item.notes}</Text>}
              </View>
            ))}
            <Text style={s.cardTitle}>Total {price(order.total)}</Text>
          </View>
          {!!orderCta[order.status] && (
            <Button
              title={
                busy ? 'Updating…' : orderCta[order.status] ?? 'Update order'
              }
              disabled={busy || res.loading || !!res.error}
              onPress={advance}
            />
          )}
        </>
      )}
    </ScrollView>
  );
}

function Orders({ api }: { api: Api }) {
  const [status, setStatus] = useState<Status | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [id, setId] = useState<string | null>(null);
  const close = useCallback(() => {
    setId(null);
  }, []);
  const load = useCallback(
    () => api.get<Page<Order>>(orderPath(page, status, search)),
    [api, page, search, status],
  );
  const res = useResource(load, id ? undefined : 20000);
  if (id) return <OrderDetails api={api} orderId={id} close={close} />;
  function applySearch() {
    setPage(1);
    setSearch(query);
  }
  return (
    <FlatList
      keyboardShouldPersistTaps="handled"
      data={res.data?.data ?? []}
      keyExtractor={order => order.id}
      contentContainerStyle={s.content}
      refreshControl={
        <RefreshControl refreshing={res.loading} onRefresh={res.reload} />
      }
      ListHeaderComponent={
        <View style={s.stack}>
          <Heading
            eyebrow="SERVICE DESK"
            title="Orders"
            subtitle="Track incoming orders and move them through the kitchen."
          />
          <TextInput
            accessibilityLabel="Find an order"
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={applySearch}
            returnKeyType="search"
            placeholder="Order number or customer"
            placeholderTextColor={colors.muted}
            style={s.field}
          />
          <Button secondary title="Search orders" onPress={applySearch} />
          <Segments
            values={[
              'ALL',
              'PENDING',
              'CONFIRMED',
              'PREPARING',
              'READY',
              'COMPLETED',
              'CANCELLED',
            ]}
            active={status}
            change={value => {
              setPage(1);
              setStatus(value);
            }}
          />
          <ErrorMessage message={res.error} retry={res.reload} />
        </View>
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Open order ' + item.orderNumber}
          onPress={() => setId(item.id)}
          style={s.card}
        >
          <View style={s.row}>
            <Text style={s.cardTitle}>{item.orderNumber}</Text>
            <OrderStatus value={item.status} />
          </View>
          <Text style={s.muted}>
            {item.customerName} · {label(item.type)} · {label(item.source)}
          </Text>
          <View style={s.row}>
            <Text style={s.muted}>{storeDate(item.createdAt)}</Text>
            <Text style={s.fieldLabel}>{price(item.total)}</Text>
          </View>
        </Pressable>
      )}
      ListEmptyComponent={
        !res.loading && !res.error ? (
          <Text style={s.muted}>No orders match this view.</Text>
        ) : undefined
      }
      ListFooterComponent={
        !!res.data && res.data.meta.totalPages > 1 ? (
          <View style={s.row}>
            <Button
              secondary
              title="Previous"
              disabled={page <= 1}
              onPress={() => setPage(p => p - 1)}
            />
            <Text style={s.muted}>
              {page} / {res.data.meta.totalPages}
            </Text>
            <Button
              secondary
              title="Next"
              disabled={page >= res.data.meta.totalPages}
              onPress={() => setPage(p => p + 1)}
            />
          </View>
        ) : undefined
      }
    />
  );
}

function Menu({ api }: { api: Api }) {
  const load = useCallback(() => api.get<Category[]>('/menu'), [api]);
  const res = useResource(load);
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<MenuItem | null>(null);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const guard = useRef(false);
  const categories = res.data ?? [];
  const active =
    categories.find(entry => entry.id === category) ?? categories[0];
  async function save(
    item: MenuItem,
    changes: { isAvailable: boolean } | { price: number },
  ) {
    if (guard.current) return;
    guard.current = true;
    setBusy(true);
    setError('');
    try {
      await api.patch('/menu/items/' + encodeURIComponent(item.id), changes);
      setEditing(null);
      await res.reload();
    } catch (e) {
      setError(note(e));
    } finally {
      setBusy(false);
      guard.current = false;
    }
  }
  function savePrice() {
    const clean = input.trim();
    if (!editing) return;
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(clean)) {
      setError('Enter a valid price with up to two decimal places.');
      return;
    }
    save(editing, { price: Number(clean) });
  }
  return (
    <FlatList
      keyboardShouldPersistTaps="handled"
      data={active?.items ?? []}
      keyExtractor={item => item.id}
      contentContainerStyle={s.content}
      refreshControl={
        <RefreshControl refreshing={res.loading} onRefresh={res.reload} />
      }
      ListHeaderComponent={
        <View style={s.stack}>
          <Heading
            eyebrow="CATALOGUE"
            title="Menu"
            subtitle="Update item prices and what the restaurant can sell."
          />
          <ErrorMessage message={res.error} retry={res.reload} />
          <ErrorMessage message={error} />
          <Segments
            values={categories.map(i => i.id)}
            titles={Object.fromEntries(categories.map(i => [i.id, i.name]))}
            active={active?.id ?? ''}
            change={value => {
              setEditing(null);
              setCategory(value);
            }}
          />
        </View>
      }
      renderItem={({ item }) => (
        <View style={s.card}>
          <View style={s.row}>
            <Text style={[s.cardTitle, s.grow]}>{item.name}</Text>
            <Text style={s.fieldLabel}>{price(item.price)}</Text>
          </View>
          {!!item.description && (
            <Text style={s.muted}>{item.description}</Text>
          )}
          <Text style={s.muted}>
            {item.isAvailable ? 'Available' : 'Unavailable'}
          </Text>
          {editing?.id === item.id ? (
            <>
              <Text style={s.fieldLabel}>Price (INR)</Text>
              <TextInput
                accessibilityLabel="New price in rupees"
                value={input}
                onChangeText={setInput}
                keyboardType="decimal-pad"
                style={s.field}
                maxLength={11}
                onSubmitEditing={savePrice}
              />
              <Button
                title={busy ? 'Saving…' : 'Save price'}
                disabled={busy}
                onPress={savePrice}
              />
              <Button
                secondary
                title="Cancel edit"
                disabled={busy}
                onPress={() => setEditing(null)}
              />
            </>
          ) : (
            <>
              <Button
                secondary
                title="Edit price"
                disabled={busy}
                onPress={() => {
                  setError('');
                  setEditing(item);
                  setInput(String(item.price));
                }}
              />
              <Button
                secondary
                title={item.isAvailable ? 'Mark unavailable' : 'Mark available'}
                disabled={busy}
                onPress={() =>
                  Alert.alert(
                    'Update availability?',
                    item.name +
                      (item.isAvailable
                        ? ' will be unavailable.'
                        : ' will be available.'),
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Update',
                        onPress: () => {
                          save(item, { isAvailable: !item.isAvailable });
                        },
                      },
                    ],
                  )
                }
              />
            </>
          )}
        </View>
      )}
      ListEmptyComponent={
        !res.loading && !res.error ? (
          <Text style={s.muted}>No menu items in this view.</Text>
        ) : undefined
      }
    />
  );
}

function Customers({ api }: { api: Api }) {
  const [phone, setPhone] = useState('');
  const [data, setData] = useState<Customer | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const guard = useRef(false);
  async function lookup() {
    if (guard.current) return;
    setData(null);
    setError('');
    const number = phone.trim().replace(/[\s()-]/g, '');
    if (!/^\+[1-9]\d{6,14}$/.test(number)) {
      setError(
        'Enter the full number, including its country code, for example +91.',
      );
      return;
    }
    guard.current = true;
    setBusy(true);
    try {
      setData(
        await api.get<Customer>(
          '/customers/sms/lookup?phone=' + encodeURIComponent(number),
        ),
      );
    } catch (e) {
      setError(note(e));
    } finally {
      guard.current = false;
      setBusy(false);
    }
  }
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={s.content}
    >
      <Heading
        eyebrow="CUSTOMER CARE"
        title="Customers"
        subtitle="Look up one customer by their full phone number."
      />
      <View style={s.card}>
        <Text style={s.fieldLabel}>Phone with country code</Text>
        <TextInput
          accessibilityLabel="Phone with country code"
          value={phone}
          onChangeText={value => {
            setPhone(value);
            setData(null);
            setError('');
          }}
          editable={!busy}
          keyboardType="phone-pad"
          placeholder="+91…"
          placeholderTextColor={colors.muted}
          style={s.field}
          maxLength={24}
          returnKeyType="search"
          onSubmitEditing={lookup}
        />
        <Button
          title={busy ? 'Looking up…' : 'Look up customer'}
          disabled={busy}
          onPress={lookup}
        />
      </View>
      <ErrorMessage message={error} />
      {data && (
        <View style={s.card}>
          <Text style={s.cardTitle}>{data.name || 'Customer'}</Text>
          <Text style={s.muted}>
            {data.orderCount} orders ·{' '}
            {data.loyaltyPoints === null
              ? 'No loyalty account'
              : data.loyaltyPoints + ' loyalty points'}
          </Text>
          <Text style={s.muted}>{data.smsStatus}</Text>
        </View>
      )}
    </ScrollView>
  );
}

function Account({
  profile,
  logout,
}: {
  profile: Profile;
  logout: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={s.content}>
      <Heading
        eyebrow="STAFF ACCESS"
        title="Account"
        subtitle="View the profile you’re signed in with."
      />
      <View style={s.card}>
        <Text style={s.cardTitle}>{profile.name || 'Staff member'}</Text>
        <Text style={s.muted}>{profile.email}</Text>
        <Text style={s.fieldLabel}>{label(profile.role)}</Text>
      </View>
      <Button secondary title="Sign out" onPress={logout} />
    </ScrollView>
  );
}

function Console() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [expired, setExpired] = useState(false);
  const [tab, setTab] = useState<Tab>('Overview');
  const [leaving, setLeaving] = useState(false);
  const logoutGuard = useRef(false);
  const [api] = useState(() =>
    createApi(apiOrigin, () => {
      setExpired(true);
      setProfile(null);
    }),
  );
  async function logout() {
    if (logoutGuard.current) return;
    logoutGuard.current = true;
    setLeaving(true);
    try {
      await api.logout();
    } catch {
      Alert.alert(
        'Signed out on this device',
        'The server did not confirm sign-out.',
      );
    } finally {
      setExpired(false);
      setProfile(null);
      setLeaving(false);
      logoutGuard.current = false;
    }
  }
  return (
    <SafeAreaView style={s.safe}>
      <StatusBar barStyle="dark-content" />
      {leaving ? (
        <View style={s.center}>
          <ActivityIndicator
            accessibilityLabel="Signing out"
            color={colors.green}
          />
        </View>
      ) : !profile ? (
        <Login
          api={api}
          expired={expired}
          onSuccess={user => {
            setProfile(user);
            setExpired(false);
            setTab('Overview');
          }}
        />
      ) : (
        <>
          <View style={s.top}>
            <View style={s.brandMini}>
              <Text style={s.brandText}>VA</Text>
            </View>
            <Text style={s.topTitle}>Staff console</Text>
            <Text style={s.topTag}>OPERATIONS</Text>
          </View>
          <View style={s.flex}>
            {tab === 'Overview' && (
              <Overview api={api} openOrders={() => setTab('Orders')} />
            )}
            {tab === 'Orders' && <Orders api={api} />}
            {tab === 'Menu' && <Menu api={api} />}
            {tab === 'Customers' && <Customers api={api} />}
            {tab === 'Account' && <Account profile={profile} logout={logout} />}
          </View>
          <View accessibilityRole="tablist" style={s.nav}>
            {tabs.map(item => (
              <Pressable
                key={item}
                accessibilityRole="tab"
                accessibilityState={{ selected: item === tab }}
                onPress={() => setTab(item)}
                style={[s.navItem, item === tab && s.navActive]}
              >
                <Text style={[s.navText, item === tab && s.chipTextActive]}>
                  {item}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Console />
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  grow: { flex: 1 },
  center: { flex: 1, justifyContent: 'center' },
  login: { padding: 24, gap: 18, flexGrow: 1, justifyContent: 'center' },
  content: { padding: 18, gap: 14, paddingBottom: 24 },
  stack: { gap: 12, marginBottom: 4 },
  heading: { gap: 6, marginVertical: 4 },
  eyebrow: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.3,
    color: colors.green,
  },
  title: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.8,
    color: colors.ink,
  },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
  cardTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  card: {
    padding: 15,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 15,
    gap: 10,
  },
  field: {
    color: colors.ink,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#A9B8AF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 48,
    fontSize: 16,
  },
  fieldLabel: { fontWeight: '700', color: colors.ink, fontSize: 14 },
  button: {
    backgroundColor: colors.green,
    borderRadius: 10,
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderColor: '#A9B8AF',
    borderWidth: 1,
  },
  dim: { opacity: 0.55 },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
    textAlign: 'center',
  },
  secondaryText: { color: colors.green },
  error: {
    backgroundColor: colors.lightWarning,
    padding: 10,
    borderRadius: 10,
    gap: 8,
  },
  errorText: { color: colors.warning, lineHeight: 20 },
  brandBadge: {
    width: 52,
    height: 52,
    borderRadius: 15,
    backgroundColor: colors.green,
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandMini: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: colors.green,
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15 },
  top: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  topTitle: { flex: 1, fontSize: 16, fontWeight: '800', color: colors.ink },
  topTag: {
    fontSize: 10,
    letterSpacing: 1,
    fontWeight: '800',
    color: colors.green,
  },
  heroCard: {
    backgroundColor: colors.green,
    borderRadius: 17,
    padding: 20,
    gap: 8,
  },
  heroLabel: { color: '#DEF2E6', fontSize: 13, lineHeight: 19 },
  heroValue: { color: 'white', fontWeight: '800', fontSize: 32 },
  chips: { gap: 7, paddingVertical: 3 },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: 25,
    paddingHorizontal: 13,
    borderColor: colors.line,
    borderWidth: 1,
  },
  chipActive: { backgroundColor: colors.green, borderColor: colors.green },
  chipText: { color: colors.ink, fontWeight: '700' },
  chipTextActive: { color: 'white' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: { minWidth: '45%', flexGrow: 1 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  badge: {
    backgroundColor: colors.mint,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeText: { color: colors.ink, fontWeight: '700', fontSize: 12 },
  lineItem: {
    paddingBottom: 9,
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    gap: 4,
  },
  nav: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    padding: 5,
    borderTopColor: colors.line,
    borderTopWidth: 1,
  },
  navItem: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 9,
    paddingHorizontal: 2,
  },
  navActive: { backgroundColor: colors.green },
  navText: {
    color: colors.ink,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
});
