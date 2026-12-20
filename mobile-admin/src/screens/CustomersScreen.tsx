import React, { useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Award,
  MessageSquare,
  Phone,
  Search,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react-native';
import type { Api, Customer } from '../api';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  StatCard,
  StatusBadge,
  type BadgeTone,
} from '../components/ui';
import { monoFont, radii, type ThemePalette } from '../theme';
import { errorNote, getInitials, getLoyaltyTier } from '../utils';

export function CustomersScreen({
  api,
  theme,
}: {
  api: Api;
  theme: ThemePalette;
}) {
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
        'Enter the full number including its country code, for example +919876543210.',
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
      setError(errorNote(e));
    } finally {
      guard.current = false;
      setBusy(false);
    }
  }

  const tier = getLoyaltyTier(data?.loyaltyPoints);
  const tierTone: BadgeTone =
    tier === 'Gold'
      ? 'gold'
      : tier === 'Silver'
      ? 'silver'
      : tier === 'Bronze'
      ? 'bronze'
      : 'neutral';

  const smsOptedOut = (data?.smsStatus || '').toLowerCase().includes('opt');

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
    >
      <Card theme={theme} style={styles.lookupCard}>
        <Text style={[styles.label, { color: theme.text }]}>
          Guest phone lookup
        </Text>
        <View
          style={[
            styles.inputWrap,
            { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
          ]}
        >
          <Phone size={16} color={theme.textMuted} strokeWidth={1.7} />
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
            placeholder="+91 98765 43210"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text }]}
            maxLength={24}
            returnKeyType="search"
            onSubmitEditing={lookup}
          />
          {phone.length > 0 && !busy && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear phone number"
              hitSlop={8}
              onPress={() => {
                setPhone('');
                setData(null);
                setError('');
              }}
            >
              <X size={16} color={theme.textMuted} strokeWidth={1.8} />
            </Pressable>
          )}
        </View>
        <Button
          title={busy ? 'Looking up…' : 'Look up customer'}
          icon={Search}
          loading={busy}
          theme={theme}
          onPress={lookup}
        />
      </Card>

      <ErrorBanner message={error} theme={theme} />

      {data ? (
        <View style={styles.resultStack}>
          <Card theme={theme} style={styles.profileCard}>
            <View style={styles.profileRow}>
              <View
                style={[
                  styles.avatar,
                  { backgroundColor: theme.secondary, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.avatarText, { color: theme.primaryDark }]}>
                  {getInitials(data.name, 'G')}
                </Text>
              </View>
              <View style={styles.profileCopy}>
                <Text style={[styles.profileName, { color: theme.text }]}>
                  {data.name || 'Guest customer'}
                </Text>
                <Text style={[styles.profilePhone, { color: theme.textMuted }]}>
                  {phone.trim()}
                </Text>
              </View>
              <StatusBadge
                label={tier === 'None' ? 'Member' : `${tier} tier`}
                tone={tierTone}
                dot
                theme={theme}
              />
            </View>

            <View style={[styles.smsRow, { borderTopColor: theme.border }]}>
              <View style={styles.smsLabelRow}>
                <MessageSquare size={14} color={theme.textMuted} strokeWidth={1.7} />
                <Text style={[styles.smsLabel, { color: theme.textMuted }]}>
                  SMS status
                </Text>
              </View>
              <StatusBadge
                label={data.smsStatus}
                tone={smsOptedOut ? 'danger' : 'success'}
                dot
                theme={theme}
              />
            </View>
          </Card>

          <View style={styles.statsRow}>
            <StatCard
              title="Total orders"
              value={String(data.orderCount)}
              subtitle="Completed & active"
              icon={ShoppingBag}
              theme={theme}
              style={styles.flex}
            />
            <StatCard
              title="Loyalty points"
              value={
                data.loyaltyPoints === null ? '—' : String(data.loyaltyPoints)
              }
              subtitle={
                data.loyaltyPoints === null
                  ? 'No account yet'
                  : 'Current balance'
              }
              icon={Award}
              theme={theme}
              style={styles.flex}
            />
          </View>
        </View>
      ) : !error ? (
        <Card theme={theme}>
          <EmptyState
            icon={Users}
            title="Find a guest profile"
            description="Enter a customer's full phone number with country code to check their order count, loyalty balance, and SMS status."
            theme={theme}
          />
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: 16,
    gap: 14,
    paddingBottom: 24,
  },
  lookupCard: {
    gap: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 46,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    fontSize: 15,
    fontFamily: monoFont,
    paddingVertical: 0,
  },
  resultStack: {
    gap: 12,
  },
  profileCard: {
    gap: 14,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '700',
  },
  profileCopy: {
    flex: 1,
    minWidth: 0,
  },
  profileName: {
    fontSize: 16,
    fontWeight: '700',
  },
  profilePhone: {
    fontSize: 12,
    fontFamily: monoFont,
    marginTop: 2,
  },
  smsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  smsLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smsLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
});
