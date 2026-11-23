export const ALLOWED_FONTS = [
  'Plus Jakarta Sans',
  'Inter',
  'DM Sans',
  'Manrope',
  'Playfair Display',
  'Lora',
] as const;

export type AllowedFont = (typeof ALLOWED_FONTS)[number];

export interface BrandingConfig {
  restaurantId: string | null;
  slug: string;
  businessName: string;
  tagline: string;
  appTitle: string;
  logoUrl: string | null;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string;
  primaryDarkColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textPrimaryColor: string;
  textSecondaryColor: string;
  borderColor: string;
  fontHeading: AllowedFont;
  fontBody: AllowedFont;
  loginHeadline: string;
  loginSubtitle: string;
  loginBannerUrl: string | null;
  dashboardWelcome: string;
  footerText: string;
  supportEmail: string | null;
  supportPhone: string | null;
  address: string | null;
  customDomain: string | null;
  timezone: string;
}

export const DEFAULT_BRANDING: BrandingConfig = {
  restaurantId: null,
  slug: 'default',
  businessName: 'Restaurant Portal',
  tagline: 'Hospitality Operations',
  appTitle: 'Restaurant Operations Platform',
  logoUrl: null,
  logoLightUrl: null,
  logoDarkUrl: null,
  faviconUrl: null,
  primaryColor: '#914F59',
  primaryDarkColor: '#542B35',
  secondaryColor: '#D6BDA5',
  accentColor: '#B87950',
  backgroundColor: '#F5F0E9',
  surfaceColor: '#FFFFFF',
  textPrimaryColor: '#292725',
  textSecondaryColor: '#827A74',
  borderColor: '#E5DCD2',
  fontHeading: 'Plus Jakarta Sans',
  fontBody: 'Inter',
  loginHeadline: 'Sign in to your workspace',
  loginSubtitle: 'Enter your operator credentials to manage live orders, menus, and store settings.',
  loginBannerUrl: null,
  dashboardWelcome: "Live operational overview and today's service metrics.",
  footerText: 'Restaurant Operations Platform',
  supportEmail: null,
  supportPhone: null,
  address: null,
  customDomain: null,
  timezone: 'Australia/Adelaide',
};

export const FONT_STACKS: Record<AllowedFont, string> = {
  'Plus Jakarta Sans': 'var(--font-plus-jakarta), var(--font-inter), system-ui, sans-serif',
  Inter: 'var(--font-inter), system-ui, sans-serif',
  'DM Sans': 'var(--font-dm-sans), var(--font-inter), system-ui, sans-serif',
  Manrope: 'var(--font-manrope), var(--font-inter), system-ui, sans-serif',
  'Playfair Display': 'var(--font-playfair), Georgia, serif',
  Lora: 'var(--font-lora), Georgia, serif',
};

export const FONT_OPTIONS: Array<{ value: AllowedFont; label: string; category: string }> = [
  { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', category: 'Geometric Sans' },
  { value: 'Inter', label: 'Inter', category: 'Neutral Sans' },
  { value: 'DM Sans', label: 'DM Sans', category: 'Clean Sans' },
  { value: 'Manrope', label: 'Manrope', category: 'Editorial Sans' },
  { value: 'Playfair Display', label: 'Playfair Display', category: 'Hospitality Serif' },
  { value: 'Lora', label: 'Lora', category: 'Warm Serif' },
];

export function isValidHex(value: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

export function getContrastText(hexColor: string): string {
  if (!isValidHex(hexColor)) return '#FFFFFF';
  const hex = hexColor.replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.42 ? '#292725' : '#FFFFFF';
}

export function slugifyBrand(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'restaurant'
  );
}

export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return (words[0]?.slice(0, 2) || 'RP').toUpperCase();
}

function getCacheStorageKey(scopeKey: string): string {
  return `app_branding_cache:${scopeKey}`;
}

export function getCachedBranding(scopeKey: string): BrandingConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getCacheStorageKey(scopeKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_BRANDING, ...parsed };
  } catch {
    return null;
  }
}

export function setCachedBranding(scopeKey: string, branding: BrandingConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getCacheStorageKey(scopeKey), JSON.stringify(branding));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyBrandingToDocument(branding: BrandingConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const primary = isValidHex(branding.primaryColor) ? branding.primaryColor : DEFAULT_BRANDING.primaryColor;
  const primaryDark = isValidHex(branding.primaryDarkColor)
    ? branding.primaryDarkColor
    : DEFAULT_BRANDING.primaryDarkColor;
  const secondary = isValidHex(branding.secondaryColor)
    ? branding.secondaryColor
    : DEFAULT_BRANDING.secondaryColor;
  const accent = isValidHex(branding.accentColor) ? branding.accentColor : DEFAULT_BRANDING.accentColor;
  const bg = isValidHex(branding.backgroundColor) ? branding.backgroundColor : DEFAULT_BRANDING.backgroundColor;
  const surface = isValidHex(branding.surfaceColor) ? branding.surfaceColor : DEFAULT_BRANDING.surfaceColor;
  const textPrimary = isValidHex(branding.textPrimaryColor)
    ? branding.textPrimaryColor
    : DEFAULT_BRANDING.textPrimaryColor;
  const textSecondary = isValidHex(branding.textSecondaryColor)
    ? branding.textSecondaryColor
    : DEFAULT_BRANDING.textSecondaryColor;
  const border = isValidHex(branding.borderColor) ? branding.borderColor : DEFAULT_BRANDING.borderColor;

  root.style.setProperty('--brand-primary', primary);
  root.style.setProperty('--brand-primary-dark', primaryDark);
  root.style.setProperty('--brand-secondary', secondary);
  root.style.setProperty('--brand-accent', accent);
  root.style.setProperty('--brand-bg', bg);
  root.style.setProperty('--brand-surface', surface);
  root.style.setProperty('--brand-text', textPrimary);
  root.style.setProperty('--brand-text-muted', textSecondary);
  root.style.setProperty('--brand-border', border);
  root.style.setProperty('--brand-on-primary', getContrastText(primary));
  root.style.setProperty('--brand-on-dark', getContrastText(primaryDark));

  root.style.setProperty('--font-heading-active', FONT_STACKS[branding.fontHeading] || FONT_STACKS['Plus Jakarta Sans']);
  root.style.setProperty('--font-body-active', FONT_STACKS[branding.fontBody] || FONT_STACKS.Inter);

  const title = branding.appTitle || branding.businessName || DEFAULT_BRANDING.appTitle;
  if (document.title !== title) {
    document.title = title;
  }

  const iconHref = branding.faviconUrl || '/favicon.svg';
  let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  if (link.getAttribute('href') !== iconHref) {
    link.setAttribute('href', iconHref);
  }
}
