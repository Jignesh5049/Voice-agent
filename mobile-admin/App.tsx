import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { createApi, type Profile, type StoreSettings } from './src/api';
import { AppHeader } from './src/components/AppHeader';
import { BottomNav } from './src/components/BottomNav';
import { DEVELOPMENT_API_ANDROID, PRODUCTION_API } from './src/config';
import { AccountScreen } from './src/screens/AccountScreen';
import { AnalyticsScreen } from './src/screens/AnalyticsScreen';
import { CustomersScreen } from './src/screens/CustomersScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MenuScreen } from './src/screens/MenuScreen';
import { OrdersScreen } from './src/screens/OrdersScreen';
import { OverviewScreen } from './src/screens/OverviewScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { buildTheme, type BrandingPayload } from './src/theme';
import type { Tab } from './src/utils';

type AccountSubScreen = 'menu' | 'settings' | null;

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

const DEFAULT_BUSINESS_NAME = 'Restaurant Portal';

function Console() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [expired, setExpired] = useState(false);
  const [tab, setTab] = useState<Tab>('Overview');
  const [accountSubScreen, setAccountSubScreen] =
    useState<AccountSubScreen>(null);
  const [leaving, setLeaving] = useState(false);
  const [activeOrdersCount, setActiveOrdersCount] = useState(0);
  const [branding, setBranding] = useState<BrandingPayload | null>(null);
  const [storeSettings, setStoreSettings] = useState<StoreSettings | null>(null);
  const logoutGuard = useRef(false);
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const [api] = useState(() =>
    createApi(apiOrigin, () => {
      setExpired(true);
      setProfile(null);
      setBranding(null);
      setStoreSettings(null);
      setAccountSubScreen(null);
      setActiveOrdersCount(0);
    }),
  );

  const theme = useMemo(() => buildTheme(branding), [branding]);
  const businessName =
    branding?.businessName?.trim() ||
    storeSettings?.name?.trim() ||
    DEFAULT_BUSINESS_NAME;
  const activeTimezone =
    storeSettings?.timezone || branding?.timezone || 'Asia/Kolkata';

  // Fetch tenant branding and store status after login to keep web & mobile unified
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    api
      .get<BrandingPayload>('/branding/tenant')
      .then(data => {
        if (!cancelled && data && typeof data === 'object') {
          setBranding(data);
        }
      })
      .catch(() => undefined);

    api
      .get<StoreSettings>('/settings')
      .then(data => {
        if (!cancelled && data && typeof data === 'object') {
          setStoreSettings(data);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [api, profile]);

  // Handle Android hardware back button for Profile sub-screens
  useEffect(() => {
    if (!accountSubScreen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setAccountSubScreen(null);
      return true;
    });
    return () => sub.remove();
  }, [accountSubScreen]);

  // Subtle native transition when changing tabs or sub-screens
  useEffect(() => {
    fadeAnim.setValue(0.88);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 170,
      useNativeDriver: true,
    }).start();
  }, [tab, accountSubScreen, fadeAnim]);

  function selectTab(next: Tab) {
    setTab(next);
    setAccountSubScreen(null);
  }

  function openMenu() {
    setTab('Account');
    setAccountSubScreen('menu');
  }

  function openSettings() {
    setTab('Account');
    setAccountSubScreen('settings');
  }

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
      setBranding(null);
      setStoreSettings(null);
      setAccountSubScreen(null);
      setActiveOrdersCount(0);
      setLeaving(false);
      logoutGuard.current = false;
    }
  }

  const showingSubScreen = tab === 'Account' && accountSubScreen !== null;

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[
        styles.safe,
        { backgroundColor: profile ? theme.surface : theme.bg },
      ]}
    >
      <StatusBar barStyle="dark-content" />
      {leaving ? (
        <View style={[styles.center, { backgroundColor: theme.bg }]}>
          <ActivityIndicator
            accessibilityLabel="Signing out"
            color={theme.primary}
            size="large"
          />
        </View>
      ) : !profile ? (
        <LoginScreen
          api={api}
          apiConfigured={!!apiOrigin}
          businessName={businessName}
          expired={expired}
          theme={theme}
          onSuccess={user => {
            setProfile(user);
            setExpired(false);
            setTab('Overview');
            setAccountSubScreen(null);
          }}
        />
      ) : (
        <View style={[styles.shell, { backgroundColor: theme.bg }]}>
          {showingSubScreen ? (
            <View
              style={[
                styles.subHeader,
                {
                  backgroundColor: theme.surface,
                  borderBottomColor: theme.border,
                },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to account"
                hitSlop={10}
                onPress={() => setAccountSubScreen(null)}
                style={({ pressed }) => [
                  styles.backBtn,
                  { backgroundColor: pressed ? theme.bg : 'transparent' },
                ]}
              >
                <ArrowLeft size={20} color={theme.text} strokeWidth={1.8} />
              </Pressable>
              <View style={styles.subHeaderCopy}>
                <Text style={[styles.subHeaderTitle, { color: theme.text }]}>
                  {accountSubScreen === 'menu'
                    ? 'Menu catalog'
                    : 'Store settings'}
                </Text>
                <Text
                  style={[styles.subHeaderSub, { color: theme.textMuted }]}
                  numberOfLines={1}
                >
                  {accountSubScreen === 'menu'
                    ? 'Manage dish prices and availability'
                    : 'Operations, timezone and kitchen printer'}
                </Text>
              </View>
            </View>
          ) : (
            <AppHeader
              tab={tab}
              businessName={businessName}
              isOpen={storeSettings?.acceptingOrders ?? storeSettings?.isOpen}
              timezone={activeTimezone}
              theme={theme}
            />
          )}

          <Animated.View style={[styles.flex, { opacity: fadeAnim }]}>
            {tab === 'Overview' && (
              <OverviewScreen
                api={api}
                theme={theme}
                onNavigate={selectTab}
                onOpenMenu={openMenu}
                onActiveOrdersChange={setActiveOrdersCount}
              />
            )}
            {tab === 'Orders' && (
              <OrdersScreen
                api={api}
                timezone={activeTimezone}
                theme={theme}
              />
            )}
            {tab === 'Analytics' && (
              <AnalyticsScreen
                api={api}
                timezone={activeTimezone}
                theme={theme}
              />
            )}
            {tab === 'Customers' && (
              <CustomersScreen api={api} theme={theme} />
            )}
            {tab === 'Account' && accountSubScreen === null && (
              <AccountScreen
                profile={profile}
                businessName={businessName}
                timezone={activeTimezone}
                footerText={branding?.footerText}
                theme={theme}
                onOpenMenu={openMenu}
                onOpenSettings={openSettings}
                onLogout={logout}
              />
            )}
            {tab === 'Account' && accountSubScreen === 'menu' && (
              <MenuScreen api={api} theme={theme} />
            )}
            {tab === 'Account' && accountSubScreen === 'settings' && (
              <SettingsScreen
                api={api}
                profile={profile}
                branding={branding}
                theme={theme}
                onSettingsUpdated={updated => setStoreSettings(updated)}
                onBrandingUpdated={updated => setBranding(updated)}
                onProfileUpdated={updated => setProfile(updated)}
              />
            )}
          </Animated.View>

          <BottomNav
            active={tab}
            onSelect={selectTab}
            activeOrdersCount={activeOrdersCount}
            theme={theme}
          />
        </View>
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

const styles = StyleSheet.create({
  safe: { flex: 1 },
  shell: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  subHeader: {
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
  subHeaderCopy: {
    flex: 1,
    minWidth: 0,
  },
  subHeaderTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  subHeaderSub: {
    fontSize: 11,
    marginTop: 1,
  },
});
