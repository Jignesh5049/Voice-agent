import { Body, Controller, Get, Patch, Post, Query, Req } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { Public } from "../../common/decorators/public.decorator";
import { BrandingService } from "./branding.service";
import { UpdateBrandingDto } from "./dto/update-branding.dto";

function extractDomainCandidate(req: any): string | null {
  const explicit = req.headers?.["x-tenant-domain"];
  if (typeof explicit === "string" && explicit.trim()) return explicit.trim();

  const forwardedHost = req.headers?.["x-forwarded-host"];
  if (typeof forwardedHost === "string" && forwardedHost.trim()) return forwardedHost.trim();

  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin.trim()) {
    try {
      return new URL(origin).hostname;
    } catch {
      // fall through
    }
  }

  const host = req.headers?.host;
  return typeof host === "string" ? host : null;
}

@ApiTags("Branding")
@Controller("branding")
export class BrandingController {
  constructor(private readonly brandingService: BrandingService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "Get public white-label branding resolved by tenant slug or domain" })
  @ApiQuery({ name: "tenant", required: false })
  async getPublicBranding(@Query("tenant") tenant: string | undefined, @Req() req: any) {
    const headerSlug =
      typeof req.headers?.["x-tenant-slug"] === "string" ? req.headers["x-tenant-slug"] : undefined;
    return this.brandingService.getPublicBranding({
      tenantSlug: tenant || headerSlug,
      domain: extractDomainCandidate(req),
    });
  }

  @Get("tenant")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get branding configuration strictly for the authenticated user's restaurant" })
  async getTenantBranding(@Req() req: any) {
    return this.brandingService.getTenantBranding(req.user?.restaurantId ?? null);
  }

  @Patch()
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update white-label branding for the authenticated user's restaurant" })
  async updateBranding(@Req() req: any, @Body() dto: UpdateBrandingDto) {
    return this.brandingService.updateBranding(
      {
        userId: req.user?.userId,
        role: req.user?.role,
        restaurantId: req.user?.restaurantId ?? null,
      },
      dto,
    );
  }

  @Post("reset")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Reset white-label visual theme to default Burgundy & Champagne system" })
  async resetBranding(@Req() req: any) {
    return this.brandingService.resetBranding({
      userId: req.user?.userId,
      role: req.user?.role,
      restaurantId: req.user?.restaurantId ?? null,
    });
  }
}
