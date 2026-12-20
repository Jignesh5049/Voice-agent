import { Platform, type ViewStyle } from 'react-native';

/**
 * Unified Burgundy & Champagne Hospitality Theme.
 * Mirrors apps/dashboard/app/globals.css design tokens so web and mobile
 * share one cohesive visual identity.
 */
export interface ThemePalette {
  primaryDark: string;
  primary: string;
  primarySoft: string;
  secondary: string;
  accent: string;
  bg: string;
  surface: string;
  surfaceSubtle: string;
  text: string;
  textMuted: string;
  border: string;
  onPrimary: string;
  onDark: string;
  onDarkMuted: string;
  // Semantic status palette
  success: string;
  successBg: string;
  successBorder: string;
  warning: string;
  warningBg: string;
  warningBorder: string;
  danger: string;
  dangerBg: string;
  dangerBorder: string;
  info: string;
  infoBg: string;
  infoBorder: string;
  // Order type badges
  deliveryBg: string;
  deliveryText: string;
  deliveryBorder: string;
  pickupBg: string;
  pickupText: string;
  pickupBorder: string;
  dineInBg: string;
  dineInText: string;
  dineInBorder: string;
  // Loyalty tier badges
  goldBg: string;
  goldText: string;
  goldBorder: string;
  goldDot: string;
  bronzeBg: string;
  bronzeText: string;
  bronzeBorder: string;
  bronzeDot: string;
}

export const defaultTheme: ThemePalette = {
  primaryDark: '#542B35',
  primary: '#914F59',
  primarySoft: 'rgba(145, 79, 89, 0.10)',
  secondary: '#D6BDA5',
  accent: '#B87950',
  bg: '#F5F0E9',
  surface: '#FFFFFF',
  surfaceSubtle: '#FAF7F3',
  text: '#292725',
  textMuted: '#827A74',
  border: '#E5DCD2',
  onPrimary: '#FFFFFF',
  onDark: '#FFFFFF',
  onDarkMuted: '#E6D6C8',

  success: '#2F6F4E',
  successBg: '#EDF5F0',
  successBorder: '#C7DFD0',
  warning: '#9A6324',
  warningBg: '#FBF3E8',
  warningBorder: '#EAD5B7',
  danger: '#A63A3A',
  dangerBg: '#FAEDED',
  dangerBorder: '#EBC9C9',
  info: '#6B4C58',
  infoBg: '#F4ECEE',
  infoBorder: '#DFCED3',

  deliveryBg: '#F6EDE5',
  deliveryText: '#7D4D2B',
  deliveryBorder: '#E6D2C0',
  pickupBg: '#F5F0E9',
  pickupText: '#542B35',
  pickupBorder: '#D6BDA5',
  dineInBg: '#F4ECEE',
  dineInText: '#542B35',
  dineInBorder: '#DFCED3',

  goldBg: '#FBF3E8',
  goldText: '#8A561E',
  goldBorder: '#E7CEAC',
  goldDot: '#B87950',
  bronzeBg: '#F7EFE9',
  bronzeText: '#7B4B34',
  bronzeBorder: '#E4D1C5',
  bronzeDot: '#9E674C',
};

export const radii = {
  control: 10,
  card: 14,
  sheet: 20,
  pill: 999,
  badge: 6,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
};

export const monoFont = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

export const cardShadow: ViewStyle = Platform.select({
  ios: {
    shadowColor: '#292725',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  android: {
    elevation: 1,
  },
  default: {},
}) as ViewStyle;

export const elevatedShadow: ViewStyle = Platform.select({
  ios: {
    shadowColor: '#292725',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.09,
    shadowRadius: 16,
  },
  android: {
    elevation: 4,
  },
  default: {},
}) as ViewStyle;

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface BrandingPayload {
  businessName?: string | null;
  tagline?: string | null;
  footerText?: string | null;
  supportEmail?: string | null;
  supportPhone?: string | null;
  address?: string | null;
  primaryColor?: string | null;
  primaryDarkColor?: string | null;
  secondaryColor?: string | null;
  accentColor?: string | null;
  backgroundColor?: string | null;
  surfaceColor?: string | null;
  textPrimaryColor?: string | null;
  textSecondaryColor?: string | null;
  borderColor?: string | null;
  timezone?: string | null;
}

export function buildTheme(branding?: BrandingPayload | null): ThemePalette {
  if (!branding) return defaultTheme;
  const pick = (candidate: string | null | undefined, fallback: string) =>
    candidate && HEX_RE.test(candidate.trim()) ? candidate.trim() : fallback;

  const primary = pick(branding.primaryColor, defaultTheme.primary);
  return {
    ...defaultTheme,
    primaryDark: pick(branding.primaryDarkColor, defaultTheme.primaryDark),
    primary,
    primarySoft: hexToRgba(primary, 0.1),
    secondary: pick(branding.secondaryColor, defaultTheme.secondary),
    accent: pick(branding.accentColor, defaultTheme.accent),
    bg: pick(branding.backgroundColor, defaultTheme.bg),
    surface: pick(branding.surfaceColor, defaultTheme.surface),
    text: pick(branding.textPrimaryColor, defaultTheme.text),
    textMuted: pick(branding.textSecondaryColor, defaultTheme.textMuted),
    border: pick(branding.borderColor, defaultTheme.border),
  };
}
