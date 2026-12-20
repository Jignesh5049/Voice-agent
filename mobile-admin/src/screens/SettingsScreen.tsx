import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AlertTriangle,
  Bell,
  Check,
  Clock,
  Eye,
  EyeOff,
  Key,
  Printer,
  RefreshCw,
  Save,
  Sliders,
  Store,
  User,
  X,
} from 'lucide-react-native';
import {
  label,
  type Api,
  type FailedPrintJob,
  type OpeningHour,
  type PrinterTestResult,
  type Profile,
  type StoreSettings,
  type StoreStatus,
  type UpdateSettingsPayload,
} from '../api';
import {
  Button,
  Card,
  ErrorBanner,
  FilterChips,
  LoadingView,
  SegmentedControl,
  StatusBadge,
} from '../components/ui';
import {
  elevatedShadow,
  monoFont,
  radii,
  type BrandingPayload,
  type ThemePalette,
} from '../theme';
import { useResource } from '../useResource';
import { errorNote, storeTime } from '../utils';

type SettingsSection = 'restaurant' | 'security' | 'printer';

const SECTION_LABELS: Record<SettingsSection, string> = {
  restaurant: 'Restaurant',
  security: 'Security',
  printer: 'Printer',
};

const DEFAULT_WEEK_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

function createDefaultHours(): OpeningHour[] {
  return DEFAULT_WEEK_DAYS.map(day => ({
    day,
    open: '09:00',
    close: '21:00',
    isClosed: false,
  }));
}

const STATUS_VALUES: readonly StoreStatus[] = [
  'OPEN',
  'BUSY',
  'TEMPORARILY_CLOSED',
  'CLOSED',
];

const STATUS_LABELS: Record<StoreStatus, string> = {
  OPEN: 'Open',
  BUSY: 'Busy',
  TEMPORARILY_CLOSED: 'Paused',
  CLOSED: 'Closed',
};

const TIMEZONES = [
  'Asia/Kolkata',
  'Australia/Adelaide',
  'Australia/Sydney',
  'Australia/Melbourne',
  'Australia/Brisbane',
  'Australia/Perth',
  'Pacific/Auckland',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Asia/Singapore',
  'UTC',
] as const;

const TIMEZONE_LABELS: Record<string, string> = {
  'Asia/Kolkata': 'India (IST)',
  'Australia/Adelaide': 'Adelaide',
  'Australia/Sydney': 'Sydney',
  'Australia/Melbourne': 'Melbourne',
  'Australia/Brisbane': 'Brisbane',
  'Australia/Perth': 'Perth',
  'Pacific/Auckland': 'Auckland',
  'America/New_York': 'New York',
  'America/Chicago': 'Chicago',
  'America/Denver': 'Denver',
  'America/Los_Angeles': 'Los Angeles',
  'Europe/London': 'London',
  'Europe/Paris': 'Paris',
  'Asia/Singapore': 'Singapore',
  UTC: 'UTC',
};

const PRINTER_TYPES = ['epson', 'star', 'tanca', 'daruma', 'brother'] as const;
const PRINTER_LABELS: Record<string, string> = {
  epson: 'Epson ESC/POS',
  star: 'Star Micronics',
  tanca: 'Tanca Thermal',
  daruma: 'Daruma Thermal',
  brother: 'Brother',
};

const HOURS_LIST = Array.from({ length: 24 }, (_, i) =>
  String(i).padStart(2, '0'),
);
const MINUTES_LIST = ['00', '15', '30', '45'];

function format12Hour(hhmm: string): string {
  const [hStr, mStr] = (hhmm || '09:00').split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr || '00'} ${suffix}`;
}

export function SettingsScreen({
  api,
  profile,
  branding,
  theme,
  onSettingsUpdated,
  onBrandingUpdated,
  onProfileUpdated,
}: {
  api: Api;
  profile: Profile;
  branding: BrandingPayload | null;
  theme: ThemePalette;
  onSettingsUpdated?: (updated: StoreSettings) => void;
  onBrandingUpdated?: (updated: BrandingPayload) => void;
  onProfileUpdated?: (updated: Profile) => void;
}) {
  const [section, setSection] = useState<SettingsSection>('restaurant');
  const load = useCallback(() => api.get<StoreSettings>('/settings'), [api]);
  const res = useResource(load);

  const effectiveRole = (profile.role || '').toLowerCase();
  const canEditContact =
    effectiveRole === 'admin' || effectiveRole === 'owner' || effectiveRole === '';

  // Notices
  const [notice, setNotice] = useState<{ type: 'success' | 'warning'; text: string } | null>(null);
  const [actionError, setActionError] = useState('');

  // Restaurant & Hours state
  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [currentStatus, setCurrentStatus] = useState<StoreStatus>('OPEN');
  const [message, setMessage] = useState('');
  const [isAutoAccept, setIsAutoAccept] = useState(true);
  const [supportPhone, setSupportPhone] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [address, setAddress] = useState('');
  const [hours, setHours] = useState<OpeningHour[]>([]);
  const [savingRestaurant, setSavingRestaurant] = useState(false);
  const [savingHours, setSavingHours] = useState(false);

  // Time picker modal state
  const [timePicker, setTimePicker] = useState<{
    day: string;
    field: 'open' | 'close';
    hour: string;
    minute: string;
  } | null>(null);

  // Operator & Security state
  const [displayName, setDisplayName] = useState(profile.name ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [currPassword, setCurrPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [soundAlerts, setSoundAlerts] = useState(true);
  const [emailAlerts, setEmailAlerts] = useState(true);

  // Printer state
  const [printerEnabled, setPrinterEnabled] = useState(false);
  const [printerIp, setPrinterIp] = useState('');
  const [printerPort, setPrinterPort] = useState('9100');
  const [printerType, setPrinterType] = useState('epson');
  const [printerWidth, setPrinterWidth] = useState<'48' | '32'>('48');
  const [savingPrinter, setSavingPrinter] = useState(false);
  const [testingPrinter, setTestingPrinter] = useState(false);
  const [failedJobs, setFailedJobs] = useState<FailedPrintJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [reprintingId, setReprintingId] = useState<string | null>(null);

  useEffect(() => {
    const s = res.data;
    if (!s) return;
    setName(s.name ?? '');
    setTimezone(s.timezone || 'Asia/Kolkata');
    setCurrentStatus(s.currentStatus || (s.isOpen ? 'OPEN' : 'CLOSED'));
    setMessage(s.message ?? '');
    setIsAutoAccept(s.isAutoAccept ?? true);
    setHours(Array.isArray(s.openingHours) ? s.openingHours : []);
    setPrinterEnabled(s.printerEnabled ?? false);
    setPrinterIp(s.printerIp ?? '');
    setPrinterPort(String(s.printerPort ?? 9100));
    const pType = (s.printerType || 'epson').toLowerCase();
    setPrinterType(
      PRINTER_TYPES.includes(pType as (typeof PRINTER_TYPES)[number])
        ? pType
        : 'epson',
    );
    setPrinterWidth(s.printerWidth === 32 ? '32' : '48');
  }, [res.data]);

  useEffect(() => {
    setSupportPhone(branding?.supportPhone ?? '');
    setSupportEmail(branding?.supportEmail ?? '');
    setAddress(branding?.address ?? '');
  }, [branding]);

  useEffect(() => {
    setDisplayName(profile.name ?? '');
  }, [profile.name]);

  const loadFailedJobs = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const jobs = await api.get<FailedPrintJob[]>('/printing/failed');
      setFailedJobs(Array.isArray(jobs) ? jobs : []);
    } catch {
      setFailedJobs([]);
    } finally {
      setLoadingJobs(false);
    }
  }, [api]);

  useEffect(() => {
    if (section === 'printer') {
      loadFailedJobs();
    }
  }, [section, loadFailedJobs]);

  function clearFeedback() {
    setNotice(null);
    setActionError('');
  }

  async function saveRestaurant() {
    clearFeedback();
    setSavingRestaurant(true);
    try {
      const payload: UpdateSettingsPayload = {
        name: name.trim() || undefined,
        timezone,
        currentStatus,
        isOpen: currentStatus === 'OPEN' || currentStatus === 'BUSY',
        isAutoAccept,
        message: message.trim(),
      };
      const updated = await api.patch<StoreSettings>('/settings', payload);
      onSettingsUpdated?.(updated);

      if (canEditContact) {
        try {
          const updatedBrand = await api.patch<BrandingPayload>('/branding', {
            supportPhone: supportPhone.trim() || null,
            supportEmail: supportEmail.trim() || null,
            address: address.trim() || null,
          });
          onBrandingUpdated?.(updatedBrand);
        } catch {
          // Store settings already saved
        }
      }

      setNotice({
        type: 'success',
        text: 'Restaurant settings saved and published.',
      });
      await res.reload('silent');
    } catch (e) {
      setActionError(errorNote(e));
    } finally {
      setSavingRestaurant(false);
    }
  }

  async function saveHours(nextHours: OpeningHour[]) {
    clearFeedback();
    setSavingHours(true);
    try {
      const updated = await api.patch<StoreSettings>('/settings', {
        openingHours: nextHours,
      });
      setHours(Array.isArray(updated.openingHours) ? updated.openingHours : nextHours);
      onSettingsUpdated?.(updated);
      setNotice({
        type: 'success',
        text:
          nextHours.length > 0
            ? 'Weekly trading hours saved.'
            : 'Switched to manual open/close toggle mode.',
      });
      await res.reload('silent');
    } catch (e) {
      setActionError(errorNote(e));
    } finally {
      setSavingHours(false);
    }
  }

  async function saveProfile() {
    clearFeedback();
    if (!displayName.trim()) {
      setActionError('Enter a display name.');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await api.patch<Profile>('/auth/me', {
        name: displayName.trim(),
      });
      onProfileUpdated?.(updated);
      setNotice({ type: 'success', text: 'Display name updated.' });
    } catch (e) {
      setActionError(errorNote(e));
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword() {
    clearFeedback();
    if (!currPassword) {
      setActionError('Enter your current password.');
      return;
    }
    if (newPassword.length < 12) {
      setActionError('Use at least 12 characters for operator accounts.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setActionError('New password and confirmation do not match.');
      return;
    }
    setChangingPassword(true);
    try {
      const result = await api.post<{ success: boolean; sessionsRevoked: number }>(
        '/auth/change-password',
        { currentPassword: currPassword, newPassword },
      );
      setCurrPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice({
        type: 'success',
        text: `Password changed. Signed out of ${result?.sessionsRevoked ?? 0} other session(s).`,
      });
    } catch (e) {
      setActionError(errorNote(e));
    } finally {
      setChangingPassword(false);
    }
  }

  async function savePrinter() {
    clearFeedback();
    setSavingPrinter(true);
    try {
      const updated = await api.patch<StoreSettings>('/settings', {
        printerEnabled,
        printerIp: printerIp.trim() || null,
        printerPort: Number(printerPort) || 9100,
        printerType,
        printerWidth: printerWidth === '32' ? 32 : 48,
      });
      onSettingsUpdated?.(updated);
      setNotice({ type: 'success', text: 'Printer configuration saved.' });
      await res.reload('silent');
    } catch (e) {
      setActionError(errorNote(e));
    } finally {
      setSavingPrinter(false);
    }
  }

  async function testPrinter() {
    clearFeedback();
    if (!printerEnabled) {
      setActionError(
        'Enable printer routing and save configuration before testing.',
      );
      return;
    }
    setTestingPrinter(true);
    try {
      const result = await api.post<PrinterTestResult>('/printing/test', {});
      if (result.ok) {
        setNotice({
          type: 'success',
          text: `Test ticket accepted by ${printerIp || 'configured host'}.`,
        });
      } else {
        setActionError(result.error || 'The printer did not respond.');
      }
    } catch (e) {
      setActionError(errorNote(e));
    } finally {
      setTestingPrinter(false);
    }
  }

  async function reprintJob(orderId: string) {
    clearFeedback();
    setReprintingId(orderId);
    try {
      await api.post(`/printing/reprint/${encodeURIComponent(orderId)}`, {});
      setNotice({ type: 'success', text: 'Reprint queued to kitchen printer.' });
      await loadFailedJobs();
    } catch (e) {
      setActionError(errorNote(e));
    } finally {
      setReprintingId(null);
    }
  }

  const getStatusDot = (status: StoreStatus) => {
    switch (status) {
      case 'OPEN':
        return theme.success;
      case 'BUSY':
        return theme.accent;
      case 'TEMPORARILY_CLOSED':
        return theme.warning;
      case 'CLOSED':
        return theme.danger;
    }
  };

  return (
    <View style={styles.flex}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={res.refreshing}
            onRefresh={() => {
              res.reload('refresh');
              if (section === 'printer') loadFailedJobs();
            }}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        <SegmentedControl<SettingsSection>
          values={['restaurant', 'security', 'printer']}
          labels={SECTION_LABELS}
          active={section}
          onChange={next => {
            clearFeedback();
            setSection(next);
          }}
          theme={theme}
        />

        <ErrorBanner
          message={res.error}
          onRetry={() => res.reload('load')}
          theme={theme}
        />
        <ErrorBanner message={actionError} theme={theme} />

        {notice && (
          <View
            style={[
              styles.noticeBanner,
              {
                backgroundColor:
                  notice.type === 'success' ? theme.successBg : theme.warningBg,
                borderColor:
                  notice.type === 'success'
                    ? theme.successBorder
                    : theme.warningBorder,
              },
            ]}
          >
            {notice.type === 'success' ? (
              <Check size={15} color={theme.success} strokeWidth={2.2} />
            ) : (
              <AlertTriangle size={15} color={theme.warning} strokeWidth={2} />
            )}
            <Text
              style={[
                styles.noticeText,
                {
                  color:
                    notice.type === 'success' ? theme.success : theme.warning,
                },
              ]}
            >
              {notice.text}
            </Text>
          </View>
        )}

        {res.loading && !res.data ? (
          <LoadingView label="Loading workspace settings…" theme={theme} />
        ) : null}

        {/* SECTION 1: RESTAURANT & HOURS */}
        {section === 'restaurant' && res.data && (
          <>
            <Card theme={theme} style={styles.card}>
              <CardTitleRow
                icon={Store}
                title="Restaurant operations & contact"
                subtitle="Trading state, timezone, order routing, and public contact"
                theme={theme}
              />

              <Field
                label="Store display name"
                value={name}
                onChangeText={v => {
                  setName(v);
                  clearFeedback();
                }}
                placeholder="Restaurant name"
                theme={theme}
              />

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.text }]}>
                  Availability status
                </Text>
                <FilterChips<StoreStatus>
                  values={STATUS_VALUES}
                  labels={STATUS_LABELS}
                  active={currentStatus}
                  dotColor={getStatusDot}
                  onChange={val => {
                    setCurrentStatus(val);
                    clearFeedback();
                  }}
                  theme={theme}
                />
              </View>

              <Field
                label="Status message (optional)"
                value={message}
                onChangeText={v => {
                  setMessage(v);
                  clearFeedback();
                }}
                placeholder="e.g. Expect 25 min prep during dinner"
                theme={theme}
              />

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.text }]}>
                  Store timezone (IANA)
                </Text>
                <FilterChips
                  values={TIMEZONES}
                  labels={TIMEZONE_LABELS}
                  active={
                    TIMEZONES.includes(timezone as (typeof TIMEZONES)[number])
                      ? (timezone as (typeof TIMEZONES)[number])
                      : 'Asia/Kolkata'
                  }
                  onChange={val => {
                    setTimezone(val);
                    clearFeedback();
                  }}
                  theme={theme}
                />
              </View>

              <View style={[styles.switchRow, { borderTopColor: theme.border }]}>
                <View style={styles.flex}>
                  <Text style={[styles.switchTitle, { color: theme.text }]}>
                    Automatic order acceptance
                  </Text>
                  <Text style={[styles.switchSub, { color: theme.textMuted }]}>
                    Incoming phone and portal orders enter the kitchen queue
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Automatic order acceptance"
                  value={isAutoAccept}
                  onValueChange={val => {
                    setIsAutoAccept(val);
                    clearFeedback();
                  }}
                  trackColor={{ false: theme.border, true: theme.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={[styles.subDivider, { borderTopColor: theme.border }]}>
                <Text style={[styles.sectionKicker, { color: theme.text }]}>
                  Support &amp; location details
                </Text>
                {!canEditContact && (
                  <Text style={[styles.readOnlyNote, { color: theme.textMuted }]}>
                    Only Admin or Owner accounts can edit contact details.
                  </Text>
                )}
              </View>

              <Field
                label="Support phone"
                value={supportPhone}
                editable={canEditContact}
                keyboardType="phone-pad"
                onChangeText={setSupportPhone}
                placeholder="+91 98765 43210"
                theme={theme}
              />
              <Field
                label="Support email"
                value={supportEmail}
                editable={canEditContact}
                keyboardType="email-address"
                autoCapitalize="none"
                onChangeText={setSupportEmail}
                placeholder="support@restaurant.com"
                theme={theme}
              />
              <Field
                label="Street address"
                value={address}
                editable={canEditContact}
                onChangeText={setAddress}
                placeholder="123 Main Street, City"
                theme={theme}
              />

              <Button
                title={savingRestaurant ? 'Saving…' : 'Save restaurant settings'}
                icon={Save}
                loading={savingRestaurant}
                theme={theme}
                onPress={saveRestaurant}
              />
            </Card>

            {/* Weekly Trading Hours */}
            <Card theme={theme} style={styles.card}>
              <View style={styles.cardTitleRow}>
                <View
                  style={[
                    styles.cardIconBox,
                    {
                      backgroundColor: theme.surfaceSubtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Clock size={15} color={theme.primary} strokeWidth={1.75} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>
                    Weekly trading hours
                  </Text>
                  <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                    {hours.length > 0
                      ? `Evaluates automatically in ${timezone}`
                      : 'Manual open / close toggle mode active'}
                  </Text>
                </View>
              </View>

              {hours.length === 0 ? (
                <View
                  style={[
                    styles.manualBox,
                    {
                      backgroundColor: theme.surfaceSubtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Sliders size={18} color={theme.textMuted} strokeWidth={1.6} />
                  <Text style={[styles.manualTitle, { color: theme.text }]}>
                    Manual open / close mode active
                  </Text>
                  <Text style={[styles.manualSub, { color: theme.textMuted }]}>
                    Enable a weekly trading schedule if you want the store and
                    voice agent to open and close automatically.
                  </Text>
                  <Button
                    title="Configure weekly schedule"
                    variant="outline"
                    size="sm"
                    theme={theme}
                    onPress={() => setHours(createDefaultHours())}
                  />
                </View>
              ) : (
                <>
                  <View
                    style={[
                      styles.hoursList,
                      { borderColor: theme.border },
                    ]}
                  >
                    {hours.map((row, idx) => (
                      <View
                        key={row.day}
                        style={[
                          styles.hourRow,
                          idx > 0 && {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: theme.border,
                          },
                        ]}
                      >
                        <View style={styles.hourDayWrap}>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() =>
                              setHours(prev =>
                                prev.map(h =>
                                  h.day === row.day
                                    ? { ...h, isClosed: !h.isClosed }
                                    : h,
                                ),
                              )
                            }
                            style={[
                              styles.dayToggle,
                              {
                                backgroundColor: row.isClosed
                                  ? theme.dangerBg
                                  : theme.successBg,
                                borderColor: row.isClosed
                                  ? theme.dangerBorder
                                  : theme.successBorder,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.dayToggleText,
                                {
                                  color: row.isClosed
                                    ? theme.danger
                                    : theme.success,
                                },
                              ]}
                            >
                              {row.isClosed ? 'Closed' : 'Open'}
                            </Text>
                          </Pressable>
                          <Text
                            style={[styles.dayName, { color: theme.text }]}
                            numberOfLines={1}
                          >
                            {row.day.slice(0, 3)}
                          </Text>
                        </View>

                        {!row.isClosed ? (
                          <View style={styles.timeRange}>
                            <Pressable
                              onPress={() => {
                                const [h = '09', m = '00'] = (
                                  row.open || '09:00'
                                ).split(':');
                                setTimePicker({
                                  day: row.day,
                                  field: 'open',
                                  hour: h.padStart(2, '0'),
                                  minute: MINUTES_LIST.includes(m) ? m : '00',
                                });
                              }}
                              style={[
                                styles.timeBtn,
                                {
                                  backgroundColor: theme.surfaceSubtle,
                                  borderColor: theme.border,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.timeBtnText,
                                  { color: theme.text },
                                ]}
                              >
                                {format12Hour(row.open)}
                              </Text>
                            </Pressable>
                            <Text
                              style={[
                                styles.toLabel,
                                { color: theme.textMuted },
                              ]}
                            >
                              to
                            </Text>
                            <Pressable
                              onPress={() => {
                                const [h = '21', m = '00'] = (
                                  row.close || '21:00'
                                ).split(':');
                                setTimePicker({
                                  day: row.day,
                                  field: 'close',
                                  hour: h.padStart(2, '0'),
                                  minute: MINUTES_LIST.includes(m) ? m : '00',
                                });
                              }}
                              style={[
                                styles.timeBtn,
                                {
                                  backgroundColor: theme.surfaceSubtle,
                                  borderColor: theme.border,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.timeBtnText,
                                  { color: theme.text },
                                ]}
                              >
                                {format12Hour(row.close)}
                              </Text>
                            </Pressable>
                          </View>
                        ) : (
                          <Text
                            style={[
                              styles.closedNote,
                              { color: theme.textMuted },
                            ]}
                          >
                            Not accepting orders
                          </Text>
                        )}
                      </View>
                    ))}
                  </View>

                  <View style={styles.btnRow}>
                    <Button
                      title="Manual mode"
                      variant="outline"
                      size="sm"
                      disabled={savingHours}
                      theme={theme}
                      onPress={() => saveHours([])}
                      style={styles.flex}
                    />
                    <Button
                      title={savingHours ? 'Saving…' : 'Save trading hours'}
                      icon={Save}
                      size="sm"
                      loading={savingHours}
                      theme={theme}
                      onPress={() => saveHours(hours)}
                      style={styles.flexWide}
                    />
                  </View>
                </>
              )}
            </Card>
          </>
        )}

        {/* SECTION 2: OPERATOR & SECURITY */}
        {section === 'security' && (
          <>
            <Card theme={theme} style={styles.card}>
              <View style={styles.cardTitleRow}>
                <View
                  style={[
                    styles.cardIconBox,
                    {
                      backgroundColor: theme.surfaceSubtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <User size={15} color={theme.primary} strokeWidth={1.75} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>
                    Operator identity
                  </Text>
                  <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                    Display name and login identifier for audit trails
                  </Text>
                </View>
                <StatusBadge
                  label={label(profile.role)}
                  tone="info"
                  theme={theme}
                />
              </View>

              <Field
                label="Display name"
                value={displayName}
                onChangeText={v => {
                  setDisplayName(v);
                  clearFeedback();
                }}
                placeholder="Operator name"
                theme={theme}
              />
              <Field
                label="Login email"
                value={profile.email}
                editable={false}
                onChangeText={() => undefined}
                theme={theme}
              />

              <Button
                title={savingProfile ? 'Saving…' : 'Save profile'}
                icon={Save}
                loading={savingProfile}
                theme={theme}
                onPress={saveProfile}
              />
            </Card>

            <Card theme={theme} style={styles.card}>
              <View style={styles.cardTitleRow}>
                <View
                  style={[
                    styles.cardIconBox,
                    {
                      backgroundColor: theme.surfaceSubtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Key size={15} color={theme.primary} strokeWidth={1.75} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>
                    Change password
                  </Text>
                  <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                    Minimum 12 characters. Revokes other active sessions.
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPasswords ? 'Hide passwords' : 'Show passwords'
                  }
                  hitSlop={8}
                  onPress={() => setShowPasswords(p => !p)}
                >
                  {showPasswords ? (
                    <EyeOff size={18} color={theme.textMuted} strokeWidth={1.7} />
                  ) : (
                    <Eye size={18} color={theme.textMuted} strokeWidth={1.7} />
                  )}
                </Pressable>
              </View>

              <Field
                label="Current password"
                value={currPassword}
                secureTextEntry={!showPasswords}
                onChangeText={setCurrPassword}
                placeholder="Current password"
                theme={theme}
              />
              <Field
                label="New password"
                value={newPassword}
                secureTextEntry={!showPasswords}
                onChangeText={setNewPassword}
                placeholder="12+ characters"
                theme={theme}
              />
              <Field
                label="Confirm new password"
                value={confirmPassword}
                secureTextEntry={!showPasswords}
                onChangeText={setConfirmPassword}
                placeholder="Repeat new password"
                theme={theme}
              />

              <Button
                title={changingPassword ? 'Updating…' : 'Update password'}
                icon={Check}
                loading={changingPassword}
                theme={theme}
                onPress={changePassword}
              />
            </Card>

            <Card theme={theme} style={styles.card}>
              <CardTitleRow
                icon={Bell}
                title="Workstation alerts"
                subtitle="Local controls — not yet wired to server notifications"
                theme={theme}
              />
              <View
                style={[
                  styles.previewBanner,
                  {
                    backgroundColor: theme.warningBg,
                    borderColor: theme.warningBorder,
                  },
                ]}
              >
                <Text style={[styles.previewText, { color: theme.warning }]}>
                  Alert preferences below apply locally until server-side push
                  alerts are enabled.
                </Text>
              </View>
              <View style={styles.alertRow}>
                <Text style={[styles.switchTitle, { color: theme.text }]}>
                  Order sound chime
                </Text>
                <Switch
                  value={soundAlerts}
                  onValueChange={setSoundAlerts}
                  trackColor={{ false: theme.border, true: theme.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>
              <View
                style={[
                  styles.alertRow,
                  styles.alertDivider,
                  { borderTopColor: theme.border },
                ]}
              >
                <Text style={[styles.switchTitle, { color: theme.text }]}>
                  Daily summary digest
                </Text>
                <Switch
                  value={emailAlerts}
                  onValueChange={setEmailAlerts}
                  trackColor={{ false: theme.border, true: theme.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>
              <Button
                title="Save alert preferences"
                variant="outline"
                theme={theme}
                onPress={() =>
                  setNotice({
                    type: 'warning',
                    text: 'Preview only — server push notifications are not wired yet.',
                  })
                }
              />
            </Card>
          </>
        )}

        {/* SECTION 3: KITCHEN & THERMAL PRINTER */}
        {section === 'printer' && res.data && (
          <>
            <Card theme={theme} style={styles.card}>
              <View style={styles.cardTitleRow}>
                <View
                  style={[
                    styles.cardIconBox,
                    {
                      backgroundColor: theme.surfaceSubtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Printer size={15} color={theme.primary} strokeWidth={1.75} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>
                    Kitchen thermal printer
                  </Text>
                  <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                    Direct TCP/IP ESC/POS docket routing
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Enable kitchen ticket printing"
                  value={printerEnabled}
                  onValueChange={val => {
                    setPrinterEnabled(val);
                    clearFeedback();
                  }}
                  trackColor={{ false: theme.border, true: theme.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={styles.twoCol}>
                <View style={styles.ipCol}>
                  <Field
                    label="Printer IP address"
                    value={printerIp}
                    onChangeText={v => {
                      setPrinterIp(v);
                      clearFeedback();
                    }}
                    autoCapitalize="none"
                    placeholder="192.168.1.200"
                    mono
                    theme={theme}
                  />
                </View>
                <View style={styles.portCol}>
                  <Field
                    label="TCP Port"
                    value={printerPort}
                    keyboardType="number-pad"
                    maxLength={5}
                    onChangeText={v => {
                      setPrinterPort(v.replace(/[^0-9]/g, ''));
                      clearFeedback();
                    }}
                    placeholder="9100"
                    mono
                    theme={theme}
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.text }]}>
                  Printer protocol
                </Text>
                <FilterChips
                  values={PRINTER_TYPES}
                  labels={PRINTER_LABELS}
                  active={
                    PRINTER_TYPES.includes(
                      printerType as (typeof PRINTER_TYPES)[number],
                    )
                      ? (printerType as (typeof PRINTER_TYPES)[number])
                      : 'epson'
                  }
                  onChange={val => {
                    setPrinterType(val);
                    clearFeedback();
                  }}
                  theme={theme}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.text }]}>
                  Roll paper width
                </Text>
                <SegmentedControl<'48' | '32'>
                  values={['48', '32']}
                  labels={{
                    '48': '80mm (48 chars)',
                    '32': '58mm (32 chars)',
                  }}
                  active={printerWidth}
                  onChange={val => {
                    setPrinterWidth(val);
                    clearFeedback();
                  }}
                  theme={theme}
                />
              </View>

              <View style={styles.btnRow}>
                <Button
                  title="Send test ticket"
                  variant="outline"
                  icon={Printer}
                  loading={testingPrinter}
                  theme={theme}
                  onPress={testPrinter}
                  style={styles.flex}
                />
                <Button
                  title={savingPrinter ? 'Saving…' : 'Save printer'}
                  icon={Save}
                  loading={savingPrinter}
                  theme={theme}
                  onPress={savePrinter}
                  style={styles.flex}
                />
              </View>
            </Card>

            {/* Failed Print Queue */}
            <Card theme={theme} style={styles.card}>
              <View style={styles.cardTitleRow}>
                <View style={styles.flex}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>
                    Failed print queue
                  </Text>
                  <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                    Tickets that exhausted retries can be reprinted manually
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Refresh failed print jobs"
                  onPress={loadFailedJobs}
                  hitSlop={8}
                  style={[
                    styles.refreshIconBtn,
                    {
                      backgroundColor: theme.surfaceSubtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <RefreshCw
                    size={15}
                    color={loadingJobs ? theme.primary : theme.textMuted}
                    strokeWidth={1.8}
                  />
                </Pressable>
              </View>

              {failedJobs.length === 0 ? (
                <Text
                  style={[styles.emptyQueueText, { color: theme.textMuted }]}
                >
                  No failed print jobs in the queue
                </Text>
              ) : (
                <View style={styles.jobsList}>
                  {failedJobs.map(job => (
                    <View
                      key={job.id}
                      style={[
                        styles.jobCard,
                        {
                          backgroundColor: theme.dangerBg,
                          borderColor: theme.dangerBorder,
                        },
                      ]}
                    >
                      <View style={styles.flex}>
                        <Text
                          style={[styles.jobTitle, { color: theme.text }]}
                          numberOfLines={1}
                        >
                          Order {job.order?.orderNumber || job.orderId}
                          {job.order?.customerName
                            ? ` · ${job.order.customerName}`
                            : ''}
                        </Text>
                        <Text
                          style={[styles.jobError, { color: theme.danger }]}
                          numberOfLines={2}
                        >
                          {job.lastError ||
                            `Failed after ${job.attempts} attempts`}
                        </Text>
                        <Text
                          style={[styles.jobTime, { color: theme.textMuted }]}
                        >
                          {storeTime(job.createdAt, timezone)}
                        </Text>
                      </View>
                      <Button
                        title="Reprint"
                        variant="outline"
                        size="sm"
                        loading={reprintingId === job.orderId}
                        theme={theme}
                        onPress={() => reprintJob(job.orderId)}
                      />
                    </View>
                  ))}
                </View>
              )}
            </Card>
          </>
        )}
      </ScrollView>

      {/* Native Time Picker Modal for Weekly Trading Hours */}
      <Modal
        visible={!!timePicker}
        transparent
        animationType="slide"
        onRequestClose={() => setTimePicker(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={[StyleSheet.absoluteFill, styles.modalBackdrop]}
            onPress={() => setTimePicker(null)}
          />
          {timePicker && (
            <View
              style={[
                styles.sheet,
                elevatedShadow,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.sheetHeader}>
                <View style={styles.flex}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>
                    {timePicker.day} ·{' '}
                    {timePicker.field === 'open' ? 'Opening time' : 'Closing time'}
                  </Text>
                  <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                    Selected: {format12Hour(`${timePicker.hour}:${timePicker.minute}`)}
                  </Text>
                </View>
                <Pressable onPress={() => setTimePicker(null)} hitSlop={10}>
                  <X size={20} color={theme.textMuted} strokeWidth={1.8} />
                </Pressable>
              </View>

              <Text style={[styles.label, { color: theme.text }]}>Hour</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.pickerRow}
              >
                {HOURS_LIST.map(h => {
                  const sel = timePicker.hour === h;
                  return (
                    <Pressable
                      key={h}
                      onPress={() => setTimePicker(p => (p ? { ...p, hour: h } : p))}
                      style={[
                        styles.pickerChip,
                        {
                          backgroundColor: sel
                            ? theme.primaryDark
                            : theme.surfaceSubtle,
                          borderColor: sel ? theme.primaryDark : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pickerText,
                          { color: sel ? theme.onDark : theme.text },
                        ]}
                      >
                        {h}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={[styles.label, { color: theme.text }]}>Minute</Text>
              <View style={styles.pickerRowWrap}>
                {MINUTES_LIST.map(m => {
                  const sel = timePicker.minute === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() =>
                        setTimePicker(p => (p ? { ...p, minute: m } : p))
                      }
                      style={[
                        styles.pickerChip,
                        styles.flex,
                        {
                          backgroundColor: sel
                            ? theme.primary
                            : theme.surfaceSubtle,
                          borderColor: sel ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pickerText,
                          { color: sel ? theme.onPrimary : theme.text },
                        ]}
                      >
                        :{m}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Button
                title="Apply time"
                theme={theme}
                onPress={() => {
                  const val = `${timePicker.hour}:${timePicker.minute}`;
                  setHours(prev =>
                    prev.map(row =>
                      row.day === timePicker.day
                        ? { ...row, [timePicker.field]: val }
                        : row,
                    ),
                  );
                  setTimePicker(null);
                }}
              />
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

function CardTitleRow({
  icon: Icon,
  title,
  subtitle,
  theme,
}: {
  icon: typeof Store;
  title: string;
  subtitle: string;
  theme: ThemePalette;
}) {
  return (
    <View style={styles.cardTitleRow}>
      <View
        style={[
          styles.cardIconBox,
          { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
        ]}
      >
        <Icon size={15} color={theme.primary} strokeWidth={1.75} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.cardTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.cardSub, { color: theme.textMuted }]}>
          {subtitle}
        </Text>
      </View>
    </View>
  );
}

function Field({
  label: fieldLabel,
  value,
  onChangeText,
  placeholder,
  editable = true,
  secureTextEntry = false,
  keyboardType,
  autoCapitalize,
  maxLength,
  mono = false,
  theme,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  editable?: boolean;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'number-pad';
  autoCapitalize?: 'none' | 'sentences';
  maxLength?: number;
  mono?: boolean;
  theme: ThemePalette;
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={[styles.label, { color: theme.text }]}>{fieldLabel}</Text>
      <TextInput
        accessibilityLabel={fieldLabel}
        value={value}
        editable={editable}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        maxLength={maxLength}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textMuted}
        style={[
          styles.input,
          mono && styles.mono,
          {
            backgroundColor: editable ? theme.surfaceSubtle : theme.bg,
            borderColor: theme.border,
            color: theme.text,
            opacity: editable ? 1 : 0.72,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexWide: { flex: 1.4 },
  content: {
    padding: 16,
    gap: 12,
    paddingBottom: 32,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.control,
    borderWidth: 1,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    gap: 12,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cardIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  cardSub: {
    fontSize: 11,
    marginTop: 1,
  },
  fieldGroup: {
    gap: 5,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  mono: {
    fontFamily: monoFont,
    fontSize: 13,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  switchSub: {
    fontSize: 11,
    marginTop: 1,
  },
  subDivider: {
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  sectionKicker: {
    fontSize: 13,
    fontWeight: '700',
  },
  readOnlyNote: {
    fontSize: 11,
  },
  manualBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radii.control,
    padding: 18,
    alignItems: 'center',
    gap: 8,
  },
  manualTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  manualSub: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  hoursList: {
    borderWidth: 1,
    borderRadius: radii.control,
    overflow: 'hidden',
  },
  hourRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  hourDayWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dayToggle: {
    minWidth: 54,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
  },
  dayToggleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  dayName: {
    fontSize: 13,
    fontWeight: '600',
    width: 34,
  },
  timeRange: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timeBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 7,
    borderWidth: 1,
  },
  timeBtnText: {
    fontSize: 12,
    fontFamily: monoFont,
    fontWeight: '600',
  },
  toLabel: {
    fontSize: 11,
  },
  closedNote: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  ipCol: { flex: 2 },
  portCol: { flex: 1 },
  previewBanner: {
    padding: 10,
    borderRadius: radii.control,
    borderWidth: 1,
  },
  previewText: {
    fontSize: 12,
    lineHeight: 17,
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  alertDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  refreshIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyQueueText: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 18,
  },
  jobsList: {
    gap: 8,
  },
  jobCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radii.control,
    borderWidth: 1,
  },
  jobTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  jobError: {
    fontSize: 11,
    marginTop: 2,
  },
  jobTime: {
    fontSize: 11,
    fontFamily: monoFont,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    backgroundColor: 'rgba(41, 39, 37, 0.42)',
  },
  sheet: {
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
    gap: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pickerRow: {
    gap: 6,
    paddingVertical: 2,
  },
  pickerRowWrap: {
    flexDirection: 'row',
    gap: 8,
  },
  pickerChip: {
    minWidth: 42,
    height: 40,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  pickerText: {
    fontSize: 13,
    fontFamily: monoFont,
    fontWeight: '700',
  },
});
