import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { RedisService } from "../../infrastructure/redis/redis.service";
import { EventsGateway } from "../events/events.gateway";
import {
  ALLOWED_FONTS,
  AllowedFont,
  BrandingResponse,
  DEFAULT_BRANDING,
  normalizeHostname,
  slugifyBrand,
  validateAssetUrl,
} from "./branding.types";
import { UpdateBrandingDto } from "./dto/update-branding.dto";

const BRANDING_CACHE_TTL = 600;
const CUSTOM_DOMAINS_TTL_MS = 60_000;

export interface AuthenticatedActor {
  userId: string;
  role?: string;
  restaurantId?: string | null;
}

function brandingCacheKey(restaurantId: string): string {
  return `cache:branding:${restaurantId}`;
}

function isAllowedFont(font: unknown): font is AllowedFont {
  return typeof font === "string" && (ALLOWED_FONTS as readonly string[]).includes(font);
}

function sanitizeNullableString(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

@Injectable()
export class BrandingService {
  private readonly logger = new Logger(BrandingService.name);
  private customDomainCache: { domains: Set<string>; expiresAt: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly eventsGateway: EventsGateway,
  ) {}

  private mapRestaurantToBranding(restaurant: {
    id: string;
    name: string;
    slug?: string | null;
    timezone?: string | null;
    branding?: any | null;
  }): BrandingResponse {
    const b = restaurant.branding;
    const businessName = b?.businessName || restaurant.name || DEFAULT_BRANDING.businessName;

    return {
      restaurantId: restaurant.id,
      slug: restaurant.slug || slugifyBrand(businessName),
      businessName,
      tagline: b?.tagline ?? DEFAULT_BRANDING.tagline,
      appTitle: b?.appTitle || `${businessName} — Operations`,
      logoUrl: b?.logoUrl ?? null,
      logoLightUrl: b?.logoLightUrl ?? null,
      logoDarkUrl: b?.logoDarkUrl ?? null,
      faviconUrl: b?.faviconUrl ?? null,
      primaryColor: b?.primaryColor || DEFAULT_BRANDING.primaryColor,
      primaryDarkColor: b?.primaryDarkColor || DEFAULT_BRANDING.primaryDarkColor,
      secondaryColor: b?.secondaryColor || DEFAULT_BRANDING.secondaryColor,
      accentColor: b?.accentColor || DEFAULT_BRANDING.accentColor,
      backgroundColor: b?.backgroundColor || DEFAULT_BRANDING.backgroundColor,
      surfaceColor: b?.surfaceColor || DEFAULT_BRANDING.surfaceColor,
      textPrimaryColor: b?.textPrimaryColor || DEFAULT_BRANDING.textPrimaryColor,
      textSecondaryColor: b?.textSecondaryColor || DEFAULT_BRANDING.textSecondaryColor,
      borderColor: b?.borderColor || DEFAULT_BRANDING.borderColor,
      fontHeading: isAllowedFont(b?.fontHeading) ? b.fontHeading : DEFAULT_BRANDING.fontHeading,
      fontBody: isAllowedFont(b?.fontBody) ? b.fontBody : DEFAULT_BRANDING.fontBody,
      loginHeadline: b?.loginHeadline ?? DEFAULT_BRANDING.loginHeadline,
      loginSubtitle: b?.loginSubtitle ?? DEFAULT_BRANDING.loginSubtitle,
      loginBannerUrl: b?.loginBannerUrl ?? null,
      dashboardWelcome: b?.dashboardWelcome ?? DEFAULT_BRANDING.dashboardWelcome,
      footerText: b?.footerText ?? businessName,
      supportEmail: b?.supportEmail ?? null,
      supportPhone: b?.supportPhone ?? null,
      address: b?.address ?? null,
      customDomain: b?.customDomain ?? null,
      timezone: restaurant.timezone || DEFAULT_BRANDING.timezone,
    };
  }

  private async getCachedOrLoadByRestaurant(restaurant: {
    id: string;
    name: string;
    slug?: string | null;
    timezone?: string | null;
    branding?: any | null;
  }): Promise<BrandingResponse> {
    const key = brandingCacheKey(restaurant.id);
    const cached = await this.redis.get<BrandingResponse>(key).catch(() => null);
    if (cached && cached.restaurantId === restaurant.id) {
      return cached;
    }

    const mapped = this.mapRestaurantToBranding(restaurant);
    await this.redis.set(key, mapped, BRANDING_CACHE_TTL).catch(() => undefined);
    return mapped;
  }

  async getPublicBranding(opts: { tenantSlug?: string | null; domain?: string | null } = {}): Promise<BrandingResponse> {
    const slug = opts.tenantSlug?.trim().toLowerCase() || null;
    const normalizedDomain = normalizeHostname(opts.domain);

    let restaurant: any = null;

    if (slug) {
      restaurant = await this.prisma.restaurant.findFirst({
        where: { slug },
        include: { branding: true },
      });
    }

    if (!restaurant && normalizedDomain) {
      const domainMatch = await this.prisma.restaurantBranding.findUnique({
        where: { customDomain: normalizedDomain },
        include: { restaurant: true },
      });
      if (domainMatch?.restaurant) {
        restaurant = { ...domainMatch.restaurant, branding: domainMatch };
      }
    }

    if (!restaurant) {
      restaurant = await this.prisma.restaurant.findFirst({
        orderBy: { createdAt: "asc" },
        include: { branding: true },
      });
    }

    if (!restaurant) {
      return { ...DEFAULT_BRANDING };
    }

    return this.getCachedOrLoadByRestaurant(restaurant);
  }

  async getTenantBranding(userRestaurantId?: string | null): Promise<BrandingResponse> {
    if (userRestaurantId) {
      const key = brandingCacheKey(userRestaurantId);
      const cached = await this.redis.get<BrandingResponse>(key).catch(() => null);
      if (cached && cached.restaurantId === userRestaurantId) {
        return cached;
      }

      const restaurant = await this.prisma.restaurant.findUnique({
        where: { id: userRestaurantId },
        include: { branding: true },
      });
      if (!restaurant) {
        throw new NotFoundException("Restaurant tenant not found");
      }
      return this.getCachedOrLoadByRestaurant(restaurant);
    }

    const fallback = await this.prisma.restaurant.findFirst({
      orderBy: { createdAt: "asc" },
      include: { branding: true },
    });
    if (!fallback) {
      return { ...DEFAULT_BRANDING };
    }
    return this.getCachedOrLoadByRestaurant(fallback);
  }

  private assertCanManageBranding(actor?: AuthenticatedActor) {
    const role = (actor?.role ?? "").toLowerCase();
    if (role !== "admin" && role !== "owner") {
      throw new ForbiddenException("Only restaurant administrators can update white-label branding");
    }
  }

  private async resolveWritableRestaurant(actor: AuthenticatedActor) {
    if (actor.restaurantId) {
      const existing = await this.prisma.restaurant.findUnique({
        where: { id: actor.restaurantId },
        include: { branding: true },
      });
      if (!existing) {
        throw new NotFoundException("Assigned restaurant tenant not found");
      }
      return existing;
    }

    let first = await this.prisma.restaurant.findFirst({
      orderBy: { createdAt: "asc" },
      include: { branding: true },
    });
    if (!first) {
      first = await this.prisma.restaurant.create({
        data: {
          name: DEFAULT_BRANDING.businessName,
          slug: DEFAULT_BRANDING.slug,
          isAutoAccept: true,
        },
        include: { branding: true },
      });
    }
    return first;
  }

  private async invalidateCaches(restaurantId: string) {
    this.customDomainCache = null;
    await Promise.all([
      this.redis.del(brandingCacheKey(restaurantId)).catch(() => undefined),
      this.redis.del(`cache:settings:store_status:${restaurantId}`).catch(() => undefined),
      this.redis.del("cache:settings:store_status:default").catch(() => undefined),
      this.redis.del("cache:settings:store_status").catch(() => undefined),
    ]);
  }

  async updateBranding(actor: AuthenticatedActor, dto: UpdateBrandingDto): Promise<BrandingResponse> {
    this.assertCanManageBranding(actor);

    const logoUrl = validateAssetUrl(dto.logoUrl, "logoUrl");
    const logoLightUrl = validateAssetUrl(dto.logoLightUrl, "logoLightUrl");
    const logoDarkUrl = validateAssetUrl(dto.logoDarkUrl, "logoDarkUrl");
    const faviconUrl = validateAssetUrl(dto.faviconUrl, "faviconUrl");
    const loginBannerUrl = validateAssetUrl(dto.loginBannerUrl, "loginBannerUrl");

    const restaurant = await this.resolveWritableRestaurant(actor);

    let normalizedDomain: string | null | undefined = undefined;
    if (dto.customDomain !== undefined) {
      normalizedDomain = dto.customDomain ? normalizeHostname(dto.customDomain) : null;
      if (dto.customDomain && !normalizedDomain) {
        throw new ConflictException("customDomain cannot be localhost or an IP address");
      }
      if (normalizedDomain) {
        const conflict = await this.prisma.restaurantBranding.findFirst({
          where: {
            customDomain: normalizedDomain,
            restaurantId: { not: restaurant.id },
          },
          select: { restaurantId: true },
        });
        if (conflict) {
          throw new ConflictException("This custom domain is already assigned to another restaurant");
        }
      }
    }

    let desiredSlug = dto.slug !== undefined ? slugifyBrand(dto.slug) : undefined;
    if (desiredSlug) {
      const slugConflict = await this.prisma.restaurant.findFirst({
        where: {
          slug: desiredSlug,
          id: { not: restaurant.id },
        },
        select: { id: true },
      });
      if (slugConflict) {
        throw new ConflictException("This workspace slug is already in use");
      }
    }

    const nextBusinessName = dto.businessName?.trim();
    if (nextBusinessName || desiredSlug) {
      await this.prisma.restaurant.update({
        where: { id: restaurant.id },
        data: {
          ...(nextBusinessName ? { name: nextBusinessName } : {}),
          ...(desiredSlug ? { slug: desiredSlug } : {}),
        },
      });
    }

    const existingBranding = restaurant.branding;
    const resolvedName = nextBusinessName || existingBranding?.businessName || restaurant.name || DEFAULT_BRANDING.businessName;

    const data = {
      businessName: resolvedName,
      tagline: sanitizeNullableString(dto.tagline) !== undefined
        ? sanitizeNullableString(dto.tagline)
        : existingBranding?.tagline ?? DEFAULT_BRANDING.tagline,
      appTitle: dto.appTitle?.trim() || existingBranding?.appTitle || `${resolvedName} — Operations`,
      logoUrl: logoUrl !== undefined ? logoUrl : existingBranding?.logoUrl ?? null,
      logoLightUrl: logoLightUrl !== undefined ? logoLightUrl : existingBranding?.logoLightUrl ?? null,
      logoDarkUrl: logoDarkUrl !== undefined ? logoDarkUrl : existingBranding?.logoDarkUrl ?? null,
      faviconUrl: faviconUrl !== undefined ? faviconUrl : existingBranding?.faviconUrl ?? null,
      primaryColor: dto.primaryColor ?? existingBranding?.primaryColor ?? DEFAULT_BRANDING.primaryColor,
      primaryDarkColor: dto.primaryDarkColor ?? existingBranding?.primaryDarkColor ?? DEFAULT_BRANDING.primaryDarkColor,
      secondaryColor: dto.secondaryColor ?? existingBranding?.secondaryColor ?? DEFAULT_BRANDING.secondaryColor,
      accentColor: dto.accentColor ?? existingBranding?.accentColor ?? DEFAULT_BRANDING.accentColor,
      backgroundColor: dto.backgroundColor ?? existingBranding?.backgroundColor ?? DEFAULT_BRANDING.backgroundColor,
      surfaceColor: dto.surfaceColor ?? existingBranding?.surfaceColor ?? DEFAULT_BRANDING.surfaceColor,
      textPrimaryColor: dto.textPrimaryColor ?? existingBranding?.textPrimaryColor ?? DEFAULT_BRANDING.textPrimaryColor,
      textSecondaryColor:
        dto.textSecondaryColor ?? existingBranding?.textSecondaryColor ?? DEFAULT_BRANDING.textSecondaryColor,
      borderColor: dto.borderColor ?? existingBranding?.borderColor ?? DEFAULT_BRANDING.borderColor,
      fontHeading: dto.fontHeading ?? existingBranding?.fontHeading ?? DEFAULT_BRANDING.fontHeading,
      fontBody: dto.fontBody ?? existingBranding?.fontBody ?? DEFAULT_BRANDING.fontBody,
      loginHeadline: sanitizeNullableString(dto.loginHeadline) !== undefined
        ? sanitizeNullableString(dto.loginHeadline)
        : existingBranding?.loginHeadline ?? DEFAULT_BRANDING.loginHeadline,
      loginSubtitle: sanitizeNullableString(dto.loginSubtitle) !== undefined
        ? sanitizeNullableString(dto.loginSubtitle)
        : existingBranding?.loginSubtitle ?? DEFAULT_BRANDING.loginSubtitle,
      loginBannerUrl: loginBannerUrl !== undefined ? loginBannerUrl : existingBranding?.loginBannerUrl ?? null,
      dashboardWelcome: sanitizeNullableString(dto.dashboardWelcome) !== undefined
        ? sanitizeNullableString(dto.dashboardWelcome)
        : existingBranding?.dashboardWelcome ?? DEFAULT_BRANDING.dashboardWelcome,
      footerText: sanitizeNullableString(dto.footerText) !== undefined
        ? sanitizeNullableString(dto.footerText)
        : existingBranding?.footerText ?? resolvedName,
      supportEmail: sanitizeNullableString(dto.supportEmail) !== undefined
        ? sanitizeNullableString(dto.supportEmail)
        : existingBranding?.supportEmail ?? null,
      supportPhone: sanitizeNullableString(dto.supportPhone) !== undefined
        ? sanitizeNullableString(dto.supportPhone)
        : existingBranding?.supportPhone ?? null,
      address: sanitizeNullableString(dto.address) !== undefined
        ? sanitizeNullableString(dto.address)
        : existingBranding?.address ?? null,
      customDomain: normalizedDomain !== undefined ? normalizedDomain : existingBranding?.customDomain ?? null,
    };

    const savedBranding = await this.prisma.restaurantBranding.upsert({
      where: { restaurantId: restaurant.id },
      update: data,
      create: {
        restaurantId: restaurant.id,
        ...data,
      },
    });

    await this.invalidateCaches(restaurant.id);

    const mapped = this.mapRestaurantToBranding({
      ...restaurant,
      name: nextBusinessName || restaurant.name,
      slug: desiredSlug || restaurant.slug,
      branding: savedBranding,
    });
    await this.redis.set(brandingCacheKey(restaurant.id), mapped, BRANDING_CACHE_TTL).catch(() => undefined);

    this.eventsGateway.emitBrandingChanged({
      restaurantId: restaurant.id,
      updatedAt: new Date().toISOString(),
    });

    this.logger.log(`Updated white-label branding for restaurant ${restaurant.id}`);
    return mapped;
  }

  async resetBranding(actor: AuthenticatedActor): Promise<BrandingResponse> {
    this.assertCanManageBranding(actor);
    const restaurant = await this.resolveWritableRestaurant(actor);

    const businessName = restaurant.name || DEFAULT_BRANDING.businessName;
    const saved = await this.prisma.restaurantBranding.upsert({
      where: { restaurantId: restaurant.id },
      update: {
        businessName,
        tagline: DEFAULT_BRANDING.tagline,
        appTitle: `${businessName} — Operations`,
        logoUrl: null,
        logoLightUrl: null,
        logoDarkUrl: null,
        faviconUrl: null,
        primaryColor: DEFAULT_BRANDING.primaryColor,
        primaryDarkColor: DEFAULT_BRANDING.primaryDarkColor,
        secondaryColor: DEFAULT_BRANDING.secondaryColor,
        accentColor: DEFAULT_BRANDING.accentColor,
        backgroundColor: DEFAULT_BRANDING.backgroundColor,
        surfaceColor: DEFAULT_BRANDING.surfaceColor,
        textPrimaryColor: DEFAULT_BRANDING.textPrimaryColor,
        textSecondaryColor: DEFAULT_BRANDING.textSecondaryColor,
        borderColor: DEFAULT_BRANDING.borderColor,
        fontHeading: DEFAULT_BRANDING.fontHeading,
        fontBody: DEFAULT_BRANDING.fontBody,
        loginHeadline: DEFAULT_BRANDING.loginHeadline,
        loginSubtitle: DEFAULT_BRANDING.loginSubtitle,
        loginBannerUrl: null,
        dashboardWelcome: DEFAULT_BRANDING.dashboardWelcome,
        footerText: businessName,
      },
      create: {
        restaurantId: restaurant.id,
        businessName,
        tagline: DEFAULT_BRANDING.tagline,
        appTitle: `${businessName} — Operations`,
        primaryColor: DEFAULT_BRANDING.primaryColor,
        primaryDarkColor: DEFAULT_BRANDING.primaryDarkColor,
        secondaryColor: DEFAULT_BRANDING.secondaryColor,
        accentColor: DEFAULT_BRANDING.accentColor,
        backgroundColor: DEFAULT_BRANDING.backgroundColor,
        surfaceColor: DEFAULT_BRANDING.surfaceColor,
        textPrimaryColor: DEFAULT_BRANDING.textPrimaryColor,
        textSecondaryColor: DEFAULT_BRANDING.textSecondaryColor,
        borderColor: DEFAULT_BRANDING.borderColor,
        fontHeading: DEFAULT_BRANDING.fontHeading,
        fontBody: DEFAULT_BRANDING.fontBody,
        loginHeadline: DEFAULT_BRANDING.loginHeadline,
        loginSubtitle: DEFAULT_BRANDING.loginSubtitle,
        dashboardWelcome: DEFAULT_BRANDING.dashboardWelcome,
        footerText: businessName,
      },
    });

    await this.invalidateCaches(restaurant.id);
    const mapped = this.mapRestaurantToBranding({ ...restaurant, branding: saved });
    await this.redis.set(brandingCacheKey(restaurant.id), mapped, BRANDING_CACHE_TTL).catch(() => undefined);

    this.eventsGateway.emitBrandingChanged({
      restaurantId: restaurant.id,
      updatedAt: new Date().toISOString(),
    });

    return mapped;
  }

  async isAllowedCustomDomain(hostname: string): Promise<boolean> {
    const normalized = normalizeHostname(hostname);
    if (!normalized) return false;

    const now = Date.now();
    if (this.customDomainCache && this.customDomainCache.expiresAt > now) {
      return this.customDomainCache.domains.has(normalized);
    }

    try {
      const rows = await this.prisma.restaurantBranding.findMany({
        where: { customDomain: { not: null } },
        select: { customDomain: true },
      });
      const domains = new Set<string>();
      for (const row of rows) {
        const domain = normalizeHostname(row.customDomain);
        if (domain) domains.add(domain);
      }
      this.customDomainCache = { domains, expiresAt: now + CUSTOM_DOMAINS_TTL_MS };
      return domains.has(normalized);
    } catch {
      return false;
    }
  }
}
