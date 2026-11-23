import { BadRequestException } from "@nestjs/common";

export const ALLOWED_FONTS = [
  "Plus Jakarta Sans",
  "Inter",
  "DM Sans",
  "Manrope",
  "Playfair Display",
  "Lora",
] as const;

export type AllowedFont = (typeof ALLOWED_FONTS)[number];

export interface BrandingResponse {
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

/**
 * Default white-label theme: Burgundy & Champagne visual system.
 */
export const DEFAULT_BRANDING: BrandingResponse = {
  restaurantId: null,
  slug: "default",
  businessName: "Restaurant Portal",
  tagline: "Hospitality Operations",
  appTitle: "Restaurant Operations Platform",
  logoUrl: null,
  logoLightUrl: null,
  logoDarkUrl: null,
  faviconUrl: null,
  primaryColor: "#914F59",
  primaryDarkColor: "#542B35",
  secondaryColor: "#D6BDA5",
  accentColor: "#B87950",
  backgroundColor: "#F5F0E9",
  surfaceColor: "#FFFFFF",
  textPrimaryColor: "#292725",
  textSecondaryColor: "#827A74",
  borderColor: "#E5DCD2",
  fontHeading: "Plus Jakarta Sans",
  fontBody: "Inter",
  loginHeadline: "Sign in to your workspace",
  loginSubtitle: "Enter your operator credentials to manage live orders, menus, and store settings.",
  loginBannerUrl: null,
  dashboardWelcome: "Live operational overview and today's service metrics.",
  footerText: "Restaurant Operations Platform",
  supportEmail: null,
  supportPhone: null,
  address: null,
  customDomain: null,
  timezone: "Australia/Adelaide",
};

const MAX_DATA_URI_BYTES = 512 * 1024;
const DATA_IMAGE_RE =
  /^data:image\/(png|jpeg|jpg|webp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/i;

export function normalizeHostname(input?: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;

  let host = trimmed
    .replace(/^https?:\/\//, "")
    .split("/")[0]
    .split("?")[0]
    .split("#")[0];

  // Strip port number
  const colonIdx = host.indexOf(":");
  if (colonIdx !== -1) {
    host = host.slice(0, colonIdx);
  }

  if (!host || host === "localhost" || host === "127.0.0.1" || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return null;
  }

  return host;
}

export function validateAssetUrl(url: string | null | undefined, fieldName: string): string | null | undefined {
  if (url === undefined) return undefined;
  if (url === null) return null;

  const trimmed = url.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("/")) {
    return trimmed;
  }

  if (trimmed.toLowerCase().startsWith("data:")) {
    if (!DATA_IMAGE_RE.test(trimmed)) {
      throw new BadRequestException(
        `${fieldName} must be a valid base64 PNG, JPEG, WEBP, ICO, or SVG image data URI`,
      );
    }
    const base64Part = trimmed.split(",")[1] ?? "";
    const byteLength = Buffer.from(base64Part, "base64").byteLength;
    if (byteLength > MAX_DATA_URI_BYTES) {
      throw new BadRequestException(`${fieldName} image exceeds maximum size of 512 KB`);
    }
    if (trimmed.toLowerCase().includes("image/svg+xml")) {
      const decoded = Buffer.from(base64Part, "base64").toString("utf8").toLowerCase();
      if (
        decoded.includes("<script") ||
        decoded.includes("javascript:") ||
        /\son[a-z]+\s*=/.test(decoded)
      ) {
        throw new BadRequestException(`${fieldName} SVG contains disallowed active script content`);
      }
    }
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException(`${fieldName} must be a valid URL, relative path, or image data URI`);
  }

  if (
    parsed.protocol === "https:" ||
    (parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"))
  ) {
    return trimmed;
  }

  throw new BadRequestException(`${fieldName} must use https:// (or relative path / image data URI)`);
}

export function slugifyBrand(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || "restaurant";
}
