import React from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ChevronRight,
  Clock,
  IndianRupee,
  LogOut,
  Settings,
  Shield,
  Store,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react-native';
import { label, type Profile } from '../api';
import { Button, Card, StatusBadge } from '../components/ui';
import { monoFont, type ThemePalette } from '../theme';
import { formatTimezoneShort, getInitials } from '../utils';

export function AccountScreen({
  profile,
  businessName,
  timezone,
  footerText,
  theme,
  onOpenMenu,
  onOpenSettings,
  onLogout,
}: {
  profile: Profile;
  businessName: string;
  timezone?: string | null;
  footerText?: string | null;
  theme: ThemePalette;
  onOpenMenu: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}) {
  const tz = timezone || 'Asia/Kolkata';

  function confirmSignOut() {
    Alert.alert(
      'Sign out?',
      'You will need to sign in again with your staff credentials.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: onLogout },
      ],
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {/* Profile Card matching Sidebar operator card */}
      <Card theme={theme} style={styles.profileCard}>
        <View
          style={[
            styles.avatar,
            { backgroundColor: theme.secondary, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.avatarText, { color: theme.primaryDark }]}>
            {getInitials(profile.name || profile.email, 'ST')}
          </Text>
        </View>
        <View style={styles.profileInfo}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {profile.name || 'Staff member'}
          </Text>
          <Text
            style={[styles.email, { color: theme.textMuted }]}
            numberOfLines={1}
          >
            {profile.email}
          </Text>
          <View style={styles.badgeWrap}>
            <StatusBadge
              label={label(profile.role)}
              tone="info"
              dot
              theme={theme}
            />
          </View>
        </View>
      </Card>

      {/* Management Shortcuts (Menu & Settings) */}
      <Card theme={theme} style={styles.groupCard}>
        <Text style={[styles.groupTitle, { color: theme.textMuted }]}>
          Management
        </Text>
        <NavRow
          icon={UtensilsCrossed}
          title="Menu catalog"
          subtitle="Edit dish prices and live availability"
          onPress={onOpenMenu}
          theme={theme}
        />
        <NavRow
          icon={Settings}
          title="Store settings"
          subtitle="Open/closed status, timezone and printer"
          onPress={onOpenSettings}
          theme={theme}
          divider
        />
      </Card>

      {/* Grouped Native Info List */}
      <Card theme={theme} style={styles.groupCard}>
        <Text style={[styles.groupTitle, { color: theme.textMuted }]}>
          Workspace
        </Text>
        <InfoRow
          icon={Store}
          title="Restaurant"
          value={businessName}
          theme={theme}
        />
        <InfoRow
          icon={Clock}
          title="Timezone"
          value={`${tz} (${formatTimezoneShort(tz)})`}
          theme={theme}
          divider
          mono
        />
        <InfoRow
          icon={IndianRupee}
          title="Currency"
          value="INR (₹)"
          theme={theme}
          divider
          mono
        />
        <InfoRow
          icon={Shield}
          title="Session storage"
          value="In-memory only"
          theme={theme}
          divider
        />
      </Card>

      <Button
        title="Sign out"
        variant="danger"
        size="lg"
        icon={LogOut}
        theme={theme}
        onPress={confirmSignOut}
      />

      {!!footerText && (
        <Text style={[styles.footer, { color: theme.textMuted }]}>
          {footerText}
        </Text>
      )}
    </ScrollView>
  );
}

function NavRow({
  icon: Icon,
  title,
  subtitle,
  onPress,
  theme,
  divider = false,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  onPress: () => void;
  theme: ThemePalette;
  divider?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.navRow,
        divider && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.border,
        },
        pressed && { backgroundColor: theme.surfaceSubtle },
      ]}
    >
      <View
        style={[
          styles.navIconBox,
          { backgroundColor: theme.primarySoft, borderColor: theme.infoBorder },
        ]}
      >
        <Icon size={16} color={theme.primary} strokeWidth={1.75} />
      </View>
      <View style={styles.navCopy}>
        <Text style={[styles.navTitle, { color: theme.text }]}>{title}</Text>
        <Text
          style={[styles.navSub, { color: theme.textMuted }]}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
      </View>
      <ChevronRight size={18} color={theme.textMuted} strokeWidth={1.6} />
    </Pressable>
  );
}

function InfoRow({
  icon: Icon,
  title,
  value,
  theme,
  divider = false,
  mono = false,
}: {
  icon: LucideIcon;
  title: string;
  value: string;
  theme: ThemePalette;
  divider?: boolean;
  mono?: boolean;
}) {
  return (
    <View
      style={[
        styles.infoRow,
        divider && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.border,
        },
      ]}
    >
      <View
        style={[
          styles.iconBox,
          { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
        ]}
      >
        <Icon size={15} color={theme.primary} strokeWidth={1.7} />
      </View>
      <Text style={[styles.rowTitle, { color: theme.textMuted }]}>{title}</Text>
      <Text
        style={[
          styles.rowValue,
          { color: theme.text },
          mono && { fontFamily: monoFont, fontSize: 12 },
        ]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    gap: 14,
    paddingBottom: 28,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 19,
    fontWeight: '700',
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    fontSize: 17,
    fontWeight: '700',
  },
  email: {
    fontSize: 13,
  },
  badgeWrap: {
    marginTop: 6,
  },
  groupCard: {
    padding: 0,
    overflow: 'hidden',
  },
  groupTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  navIconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navCopy: {
    flex: 1,
    minWidth: 0,
  },
  navTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  navSub: {
    fontSize: 12,
    marginTop: 1,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  iconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  rowValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '600',
  },
  footer: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 4,
  },
});
