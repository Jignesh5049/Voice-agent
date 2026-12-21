import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { AlertCircle, type LucideIcon } from 'lucide-react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { cardShadow, monoFont, radii, type ThemePalette } from '../theme';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

export function Button({
  title,
  onPress,
  theme,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  icon: Icon,
  style,
}: {
  title: string;
  onPress: () => void;
  theme: ThemePalette;
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  loading?: boolean;
  icon?: LucideIcon;
  style?: StyleProp<ViewStyle>;
}) {
  const isDisabled = disabled || loading;
  const palette = {
    primary: {
      bg: theme.primary,
      border: theme.primary,
      text: theme.onPrimary,
    },
    secondary: {
      bg: theme.primaryDark,
      border: theme.primaryDark,
      text: theme.onDark,
    },
    outline: {
      bg: theme.surface,
      border: theme.border,
      text: theme.text,
    },
    danger: {
      bg: theme.dangerBg,
      border: theme.dangerBorder,
      text: theme.danger,
    },
    ghost: {
      bg: 'transparent',
      border: 'transparent',
      text: theme.primary,
    },
  }[variant];

  const minHeight = size === 'sm' ? 36 : size === 'lg' ? 50 : 44;
  const paddingHorizontal = size === 'sm' ? 12 : 16;
  const fontSize = size === 'sm' ? 12 : 14;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          minHeight,
          paddingHorizontal,
          opacity: isDisabled ? 0.55 : 1,
          transform: [{ scale: pressed && !isDisabled ? 0.985 : 1 }],
        },
        pressed && !isDisabled && variant === 'outline'
          ? { backgroundColor: theme.surfaceSubtle }
          : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.text} />
      ) : Icon ? (
        <Icon size={size === 'sm' ? 14 : 16} color={palette.text} strokeWidth={1.75} />
      ) : null}
      <Text
        style={[
          styles.buttonText,
          { color: palette.text, fontSize },
        ]}
        numberOfLines={1}
      >
        {title}
      </Text>
    </Pressable>
  );
}

export function Card({
  children,
  theme,
  style,
}: {
  children: React.ReactNode;
  theme: ThemePalette;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.card,
        cardShadow,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export type BadgeTone =
  | 'info'
  | 'warning'
  | 'success'
  | 'danger'
  | 'neutral'
  | 'delivery'
  | 'pickup'
  | 'dineIn'
  | 'gold'
  | 'silver'
  | 'bronze';

export function StatusBadge({
  label,
  tone = 'neutral',
  theme,
  dot = false,
}: {
  label: string;
  tone?: BadgeTone;
  theme: ThemePalette;
  dot?: boolean;
}) {
  const toneColors = {
    info: { bg: theme.infoBg, border: theme.infoBorder, text: theme.info, dot: theme.primary },
    warning: { bg: theme.warningBg, border: theme.warningBorder, text: theme.warning, dot: theme.accent },
    success: { bg: theme.successBg, border: theme.successBorder, text: theme.success, dot: theme.success },
    danger: { bg: theme.dangerBg, border: theme.dangerBorder, text: theme.danger, dot: theme.danger },
    neutral: { bg: theme.bg, border: theme.border, text: theme.textMuted, dot: theme.textMuted },
    delivery: { bg: theme.deliveryBg, border: theme.deliveryBorder, text: theme.deliveryText, dot: theme.accent },
    pickup: { bg: theme.pickupBg, border: theme.pickupBorder, text: theme.pickupText, dot: theme.primary },
    dineIn: { bg: theme.dineInBg, border: theme.dineInBorder, text: theme.dineInText, dot: theme.primaryDark },
    gold: { bg: theme.goldBg, border: theme.goldBorder, text: theme.goldText, dot: theme.goldDot },
    silver: { bg: theme.bg, border: theme.border, text: theme.text, dot: theme.textMuted },
    bronze: { bg: theme.bronzeBg, border: theme.bronzeBorder, text: theme.bronzeText, dot: theme.bronzeDot },
  }[tone];

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: toneColors.bg,
          borderColor: toneColors.border,
        },
      ]}
    >
      {dot && (
        <View style={[styles.badgeDot, { backgroundColor: toneColors.dot }]} />
      )}
      <Text style={[styles.badgeText, { color: toneColors.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function statusTone(status: string): BadgeTone {
  switch (status.toUpperCase()) {
    case 'PENDING':
    case 'CONFIRMED':
      return 'info';
    case 'PREPARING':
      return 'warning';
    case 'READY':
      return 'success';
    case 'CANCELLED':
      return 'danger';
    case 'COMPLETED':
    default:
      return 'neutral';
  }
}

export function orderTypeTone(type: string): BadgeTone {
  switch (type.toUpperCase()) {
    case 'DELIVERY':
      return 'delivery';
    case 'TAKEAWAY':
    case 'PICKUP':
      return 'pickup';
    case 'DINE_IN':
    case 'DINE-IN':
      return 'dineIn';
    default:
      return 'neutral';
  }
}

export function StatCard({
  title,
  value,
  trend,
  trendLabel = 'vs yesterday',
  subtitle,
  icon: Icon,
  theme,
  style,
}: {
  title: string;
  value: string;
  trend?: number | null;
  trendLabel?: string;
  subtitle?: string;
  icon?: LucideIcon;
  theme: ThemePalette;
  style?: StyleProp<ViewStyle>;
}) {
  const hasTrend = trend !== undefined && trend !== null;
  const isPositive = hasTrend && trend > 0;
  const isNegative = hasTrend && trend < 0;

  return (
    <Card theme={theme} style={[styles.statCard, style]}>
      <View style={styles.statHeader}>
        <Text style={[styles.statTitle, { color: theme.textMuted }]} numberOfLines={1}>
          {title}
        </Text>
        {Icon && (
          <View
            style={[
              styles.statIconBox,
              { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
            ]}
          >
            <Icon size={14} color={theme.primary} strokeWidth={1.75} />
          </View>
        )}
      </View>
      <Text
        style={[styles.statValue, { color: theme.text }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      {(hasTrend || subtitle) && (
        <View style={styles.statFooter}>
          {hasTrend && trend !== 0 && (
            <Text
              style={[
                styles.statTrend,
                {
                  color: isPositive
                    ? theme.success
                    : isNegative
                    ? theme.danger
                    : theme.textMuted,
                },
              ]}
            >
              {isPositive ? '+' : ''}
              {trend}%
            </Text>
          )}
          <Text style={[styles.statMeta, { color: theme.textMuted }]} numberOfLines={1}>
            {hasTrend && trend === 0
              ? `No change ${trendLabel}`
              : hasTrend
              ? trendLabel
              : subtitle}
          </Text>
        </View>
      )}
    </Card>
  );
}

export function BrandMark({
  businessName,
  size = 'md',
  variant = 'light',
  theme,
}: {
  businessName?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'light' | 'dark';
  theme: ThemePalette;
}) {
  const dim =
    size === 'sm' ? 32 : size === 'lg' ? 48 : size === 'xl' ? 92 : 36;
  const bg = variant === 'dark' ? theme.secondary : theme.primaryDark;
  const outerBorder =
    variant === 'dark' ? theme.primaryDark : theme.secondary;
  const ringOuter =
    variant === 'dark' ? theme.primaryDark : theme.secondary;
  const ringInner =
    variant === 'dark' ? 'rgba(84, 43, 53, 0.55)' : theme.primary;
  const tickColor =
    variant === 'dark' ? theme.primaryDark : theme.secondary;
  const dotColor =
    variant === 'dark' ? theme.primaryDark : theme.secondary;

  return (
    <View
      accessibilityLabel={businessName ? `${businessName} logo` : 'Brand logo'}
      style={[
        styles.brandMark,
        {
          width: dim,
          height: dim,
          borderRadius: size === 'xl' ? 20 : size === 'lg' ? 14 : 9,
          borderColor: 'transparent',
        },
      ]}
    >
      <Svg width={dim} height={dim} viewBox="0 0 64 64" fill="none">
        <Rect width={64} height={64} rx={14} fill={bg} />
        <Rect
          x={3}
          y={3}
          width={58}
          height={58}
          rx={11}
          stroke={outerBorder}
          strokeOpacity={0.35}
          strokeWidth={1.5}
        />
        <Circle
          cx={32}
          cy={32}
          r={16}
          stroke={ringOuter}
          strokeWidth={2.5}
        />
        <Circle
          cx={32}
          cy={32}
          r={9.5}
          stroke={ringInner}
          strokeWidth={2.25}
        />
        <Path
          d="M32 13v5M32 46v5M13 32h5M46 32h5"
          stroke={tickColor}
          strokeWidth={2.25}
          strokeLinecap="round"
        />
        <Circle cx={32} cy={32} r={3} fill={dotColor} />
      </Svg>
    </View>
  );
}

export function ErrorBanner({
  message,
  onRetry,
  theme,
}: {
  message: string;
  onRetry?: () => void;
  theme: ThemePalette;
}) {
  if (!message) return null;
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.errorBanner,
        { backgroundColor: theme.dangerBg, borderColor: theme.dangerBorder },
      ]}
    >
      <View style={styles.errorRow}>
        <AlertCircle size={16} color={theme.danger} strokeWidth={1.75} />
        <Text style={[styles.errorText, { color: theme.danger }]}>{message}</Text>
      </View>
      {onRetry && (
        <Button
          title="Try again"
          variant="outline"
          size="sm"
          theme={theme}
          onPress={onRetry}
          style={{ borderColor: theme.dangerBorder }}
        />
      )}
    </View>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  theme,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  theme: ThemePalette;
}) {
  return (
    <View style={styles.emptyState}>
      <View
        style={[
          styles.emptyIconBox,
          { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
        ]}
      >
        <Icon size={20} color={theme.textMuted} strokeWidth={1.5} />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.emptyDesc, { color: theme.textMuted }]}>{description}</Text>
      {action ? <View style={styles.emptyAction}>{action}</View> : null}
    </View>
  );
}

export function SegmentedControl<T extends string>({
  values,
  active,
  onChange,
  labels,
  theme,
}: {
  values: readonly T[];
  active: T;
  onChange: (value: T) => void;
  labels: Record<T, string>;
  theme: ThemePalette;
}) {
  return (
    <View
      style={[
        styles.segmentTrack,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      {values.map(val => {
        const selected = val === active;
        return (
          <Pressable
            key={val}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(val)}
            style={({ pressed }) => [
              styles.segmentItem,
              selected && { backgroundColor: theme.primary },
              pressed && !selected ? { backgroundColor: theme.bg } : null,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                { color: selected ? theme.onPrimary : theme.textMuted },
              ]}
              numberOfLines={1}
            >
              {labels[val]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function FilterChips<T extends string>({
  values,
  active,
  onChange,
  labels,
  counts,
  dotColor,
  theme,
}: {
  values: readonly T[];
  active: T;
  onChange: (value: T) => void;
  labels?: Partial<Record<T, string>>;
  counts?: Partial<Record<T, number>>;
  dotColor?: (value: T) => string | undefined;
  theme: ThemePalette;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chipRow}
    >
      {values.map(val => {
        const selected = val === active;
        const dot = dotColor?.(val);
        const count = counts?.[val];
        return (
          <Pressable
            key={val}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(val)}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: selected ? theme.primaryDark : theme.surface,
                borderColor: selected ? theme.primaryDark : theme.border,
                opacity: pressed ? 0.88 : 1,
              },
            ]}
          >
            {dot && !selected && (
              <View style={[styles.chipDot, { backgroundColor: dot }]} />
            )}
            <Text
              style={[
                styles.chipText,
                { color: selected ? theme.onDark : theme.text },
              ]}
              numberOfLines={1}
            >
              {labels?.[val] ?? val}
            </Text>
            {count !== undefined && (
              <View
                style={[
                  styles.chipCount,
                  {
                    backgroundColor: selected
                      ? 'rgba(255,255,255,0.18)'
                      : theme.bg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipCountText,
                    { color: selected ? theme.onDark : theme.textMuted },
                  ]}
                >
                  {count}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function LoadingView({
  label = 'Loading…',
  theme,
}: {
  label?: string;
  theme: ThemePalette;
}) {
  return (
    <View style={styles.loadingBox}>
      <ActivityIndicator color={theme.primary} size="small" />
      <Text style={[styles.loadingText, { color: theme.textMuted }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radii.control,
    borderWidth: 1,
  },
  buttonText: {
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  card: {
    borderWidth: 1,
    borderRadius: radii.card,
    padding: 14,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.badge,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  statCard: {
    padding: 14,
    gap: 8,
  },
  statHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  statTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  statIconBox: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  statFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 16,
  },
  statTrend: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statMeta: {
    flex: 1,
    fontSize: 11,
  },
  brandMark: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  errorBanner: {
    borderWidth: 1,
    borderRadius: radii.control,
    padding: 12,
    gap: 10,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
  },
  emptyIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyDesc: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    maxWidth: 280,
  },
  emptyAction: {
    marginTop: 14,
  },
  segmentTrack: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radii.control,
    borderWidth: 1,
    gap: 2,
  },
  segmentItem: {
    flex: 1,
    height: 34,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
  },
  chipRow: {
    gap: 7,
    paddingVertical: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  chipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  chipCount: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipCountText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: monoFont,
    fontVariant: ['tabular-nums'],
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
