import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  BarChart3,
  LayoutDashboard,
  ShoppingBag,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { monoFont, type ThemePalette } from '../theme';
import { TABS, type Tab } from '../utils';

const TAB_CONFIG: Record<Tab, { label: string; icon: LucideIcon }> = {
  Overview: { label: 'Overview', icon: LayoutDashboard },
  Orders: { label: 'Orders', icon: ShoppingBag },
  Analytics: { label: 'Analytics', icon: BarChart3 },
  Customers: { label: 'Guests', icon: Users },
  Account: { label: 'Account', icon: User },
};

export function BottomNav({
  active,
  onSelect,
  activeOrdersCount,
  theme,
}: {
  active: Tab;
  onSelect: (tab: Tab) => void;
  activeOrdersCount: number;
  theme: ThemePalette;
}) {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, Platform.OS === 'android' ? 8 : 6);

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          paddingBottom: bottomPad,
        },
      ]}
    >
      {TABS.map(tab => {
        const isSelected = tab === active;
        const { label, icon: Icon } = TAB_CONFIG[tab];
        const showBadge = tab === 'Orders' && activeOrdersCount > 0;

        return (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityLabel={
              showBadge ? `${label}, ${activeOrdersCount} active` : label
            }
            accessibilityState={{ selected: isSelected }}
            onPress={() => onSelect(tab)}
            style={({ pressed }) => [
              styles.item,
              {
                opacity: pressed ? 0.78 : 1,
                transform: [{ scale: pressed ? 0.96 : 1 }],
              },
            ]}
          >
            {isSelected && (
              <View
                style={[styles.indicator, { backgroundColor: theme.primary }]}
              />
            )}

            <View
              style={[
                styles.iconWrap,
                isSelected && { backgroundColor: theme.primarySoft },
              ]}
            >
              <Icon
                size={20}
                color={isSelected ? theme.primary : theme.textMuted}
                strokeWidth={isSelected ? 2 : 1.6}
              />
              {showBadge && (
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor: theme.primary,
                      borderColor: theme.surface,
                    },
                  ]}
                >
                  <Text style={[styles.badgeText, { color: theme.onPrimary }]}>
                    {activeOrdersCount > 99 ? '99+' : activeOrdersCount}
                  </Text>
                </View>
              )}
            </View>

            <Text
              numberOfLines={1}
              style={[
                styles.label,
                {
                  color: isSelected ? theme.primaryDark : theme.textMuted,
                  fontWeight: isSelected ? '700' : '500',
                },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth > 0 ? 1 : 1,
    paddingTop: 6,
    paddingHorizontal: 6,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 2,
    position: 'relative',
  },
  indicator: {
    position: 'absolute',
    top: -6,
    width: 28,
    height: 2.5,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  iconWrap: {
    minWidth: 48,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  label: {
    fontSize: 11,
    letterSpacing: -0.1,
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: 2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '700',
    fontFamily: monoFont,
    fontVariant: ['tabular-nums'],
  },
});
