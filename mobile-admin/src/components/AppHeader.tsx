import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { monoFont, type ThemePalette } from '../theme';
import { formatTimezoneShort, type Tab } from '../utils';
import { BrandMark } from './ui';

const SCREEN_TITLES: Record<Tab, string> = {
  Overview: 'Overview',
  Orders: 'Orders',
  Analytics: 'Analytics',
  Customers: 'Customers',
  Account: 'Account',
};

export function AppHeader({
  tab,
  businessName,
  isOpen,
  timezone,
  theme,
}: {
  tab: Tab;
  businessName: string;
  isOpen?: boolean;
  timezone?: string | null;
  theme: ThemePalette;
}) {
  const tz = timezone || 'Asia/Kolkata';
  const [clock, setClock] = useState('');

  useEffect(() => {
    const tick = () => {
      try {
        setClock(
          new Date().toLocaleTimeString('en-IN', {
            timeZone: tz,
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          }),
        );
      } catch {
        setClock('');
      }
    };
    tick();
    const timer = setInterval(tick, 30000);
    return () => clearInterval(timer);
  }, [tz]);

  const statusKnown = typeof isOpen === 'boolean';
  const tzShort = formatTimezoneShort(tz);

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: theme.surface,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <View style={styles.left}>
        <BrandMark businessName={businessName} size="sm" theme={theme} />
        <View style={styles.titles}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            {SCREEN_TITLES[tab]}
          </Text>
          <Text
            style={[styles.subtitle, { color: theme.textMuted }]}
            numberOfLines={1}
          >
            {businessName}
            {clock ? ` · ${clock} ${tzShort}` : ''}
          </Text>
        </View>
      </View>

      {statusKnown && (
        <View
          style={[
            styles.statusPill,
            {
              backgroundColor: isOpen ? theme.successBg : theme.dangerBg,
              borderColor: isOpen ? theme.successBorder : theme.dangerBorder,
            },
          ]}
        >
          <View
            style={[
              styles.statusDot,
              { backgroundColor: isOpen ? theme.success : theme.danger },
            ]}
          />
          <Text
            style={[
              styles.statusText,
              { color: isOpen ? theme.success : theme.danger },
            ]}
          >
            {isOpen ? 'Open' : 'Closed'}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  titles: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 11,
    fontFamily: monoFont,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
