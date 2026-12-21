import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ThemePalette } from '../theme';
import type { Tab } from '../utils';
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
  theme,
}: {
  tab: Tab;
  businessName: string;
  isOpen?: boolean;
  timezone?: string | null;
  theme: ThemePalette;
}) {
  const statusKnown = typeof isOpen === 'boolean';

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
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {SCREEN_TITLES[tab]}
        </Text>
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
    paddingVertical: 12,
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
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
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
