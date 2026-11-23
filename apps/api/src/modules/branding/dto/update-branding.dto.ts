import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { ALLOWED_FONTS, AllowedFont } from "../branding.types";

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const DOMAIN_RE =
  /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export class UpdateBrandingDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  businessName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(160)
  tagline?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  appTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[a-z0-9-]+$/i, { message: "slug may contain only letters, numbers, and hyphens" })
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(700000)
  logoUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(700000)
  logoLightUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(700000)
  logoDarkUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(700000)
  faviconUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(HEX_COLOR_RE, { message: "primaryColor must be a 6-digit hex color" })
  primaryColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(HEX_COLOR_RE, { message: "primaryDarkColor must be a 6-digit hex color" })
  primaryDarkColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(HEX_COLOR_RE, { message: "secondaryColor must be a 6-digit hex color" })
  secondaryColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(HEX_COLOR_RE, { message: "accentColor must be a 6-digit hex color" })
  accentColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(HEX_COLOR_RE, { message: "backgroundColor must be a 6-digit hex color" })
  backgroundColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(HEX_COLOR_RE, { message: "surfaceColor must be a 6-digit hex color" })
  surfaceColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(HEX_COLOR_RE, { message: "textPrimaryColor must be a 6-digit hex color" })
  textPrimaryColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(HEX_COLOR_RE, { message: "textSecondaryColor must be a 6-digit hex color" })
  textSecondaryColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(HEX_COLOR_RE, { message: "borderColor must be a 6-digit hex color" })
  borderColor?: string;

  @ApiPropertyOptional({ enum: ALLOWED_FONTS })
  @IsOptional()
  @IsIn(ALLOWED_FONTS)
  fontHeading?: AllowedFont;

  @ApiPropertyOptional({ enum: ALLOWED_FONTS })
  @IsOptional()
  @IsIn(ALLOWED_FONTS)
  fontBody?: AllowedFont;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(160)
  loginHeadline?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(300)
  loginSubtitle?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(700000)
  loginBannerUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(300)
  dashboardWelcome?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(200)
  footerText?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(160)
  supportEmail?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(60)
  supportPhone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(300)
  address?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== "")
  @IsString()
  @MaxLength(253)
  @Matches(DOMAIN_RE, { message: "customDomain must be a valid hostname (e.g. orders.example.com)" })
  customDomain?: string | null;
}
