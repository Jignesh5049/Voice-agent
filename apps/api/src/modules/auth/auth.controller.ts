import { Body, Controller, Get, Patch, Post, Req, Res } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBody, ApiBearerAuth } from "@nestjs/swagger";
import { Public } from "../../common/decorators/public.decorator";
import { RateLimit } from "../../common/decorators/rate-limit.decorator";
import { AuthService, TokenPair } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { ChangePasswordDto, UpdateProfileDto } from "./dto/change-password.dto";

interface RequestContext {
  headers: Record<string, string | string[] | undefined>;
  cookies?: Record<string, string | undefined>;
  ip?: string;
}

/**
 * The refresh token is delivered to the browser ONLY as an httpOnly cookie.
 * It never appears in a JSON body the frontend can read, so an XSS payload
 * cannot steal a 30-day credential. Scoped to the auth path so it is not
 * Scoped to the auth path so it is not attached to every API request, and
 * SameSite=None+Secure when the dashboard and API live on different subdomains.
 */
const REFRESH_COOKIE = "app_refresh_token";
const LEGACY_REFRESH_COOKIE = "yc_refresh_token";
const REFRESH_COOKIE_PATH = "/api/v1/auth";
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;

function contextOf(req: RequestContext) {
  return {
    userAgent: req.headers["user-agent"] as string | undefined,
    ip: ((req.headers["x-forwarded-for"] as string) ?? req.ip)?.split(",")[0]?.trim(),
  };
}

function isProd(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * Set the refresh cookie and strip the token out of the response body. The
 * body keeps only the access token + its lifetime, which is all a browser is
 * allowed to see.
 *
 * `exposeInBody` is for non-browser clients (the voice agent / MCP) which hold
 * the refresh token directly and cannot use cookies. We only ever expose the
 * token in the body to a caller that proved it is NOT a browser (no Origin
 * header — browsers always send one on these cross-site POSTs). This keeps the
 * 30-day credential out of any response a browser could read.
 */
function respondWithTokens(res: any, pair: TokenPair, exposeInBody: boolean) {
  res.setCookie(REFRESH_COOKIE, pair.refreshToken, {
    httpOnly: true,
    secure: isProd(),
    // None is required for the cross-subdomain dashboard->api call and demands
    // Secure; in local dev (http) fall back to Lax so the cookie still sets.
    sameSite: isProd() ? "none" : "lax",
    path: REFRESH_COOKIE_PATH,
    maxAge: REFRESH_TTL_SECONDS,
  });
  const body: { accessToken: string; expiresIn: number; refreshToken?: string } = {
    accessToken: pair.accessToken,
    expiresIn: pair.expiresIn,
  };
  if (exposeInBody) {
    body.refreshToken = pair.refreshToken;
  }
  return body;
}

/**
 * A browser always sends an Origin header on a cross-site POST; a server-side
 * client (Node axios in the MCP) does not. So "no Origin" marks a non-browser
 * caller that is allowed to receive the refresh token in the body.
 */
function isNonBrowserClient(req: RequestContext): boolean {
  return !req.headers["origin"];
}

function clearRefreshCookie(res: any) {
  res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
  res.clearCookie(LEGACY_REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
}

@ApiTags("Auth")
@Controller("auth")
export class AuthController {
  constructor(private authService: AuthService) {}

  @Public()
  @RateLimit({ points: 5, durationSeconds: 60 })
  @Post("login")
  @ApiOperation({ summary: "Authenticate; sets an httpOnly refresh cookie and returns an access token" })
  @ApiBody({ type: LoginDto })
  async login(@Body() dto: LoginDto, @Req() req: RequestContext, @Res({ passthrough: true }) res: any) {
    const pair = await this.authService.login(dto, contextOf(req));
    return respondWithTokens(res, pair, isNonBrowserClient(req));
  }

  /**
   * Rate limited more generously than login: this is the happy path for a
   * long-lived client, and it is not password-guessable.
   *
   * The refresh token is read from the httpOnly cookie for browser clients.
   * A body token is still accepted so non-browser clients (the voice agent /
   * MCP) that hold the token directly keep working.
   */
  @Public()
  @RateLimit({ points: 30, durationSeconds: 60 })
  @Post("refresh")
  @ApiOperation({ summary: "Exchange the refresh cookie (or body token) for a new access token; rotates the refresh token" })
  @ApiBody({ type: RefreshTokenDto, required: false })
  async refresh(
    @Body() dto: RefreshTokenDto | undefined,
    @Req() req: RequestContext,
    @Res({ passthrough: true }) res: any,
  ) {
    const token = req.cookies?.[REFRESH_COOKIE] ?? req.cookies?.[LEGACY_REFRESH_COOKIE] ?? dto?.refreshToken;
    const pair = await this.authService.refresh(token ?? "", contextOf(req));
    return respondWithTokens(res, pair, isNonBrowserClient(req));
  }

  @Public()
  @Post("logout")
  @ApiOperation({ summary: "Revoke the current refresh token and clear the cookie" })
  @ApiBody({ type: RefreshTokenDto, required: false })
  async logout(
    @Body() dto: RefreshTokenDto | undefined,
    @Req() req: RequestContext,
    @Res({ passthrough: true }) res: any,
  ) {
    const token = req.cookies?.[REFRESH_COOKIE] ?? req.cookies?.[LEGACY_REFRESH_COOKIE] ?? dto?.refreshToken;
    clearRefreshCookie(res);
    // Clearing the cookie is unconditional so a browser is logged out even if
    // the token was already gone; revocation only runs when we actually have one.
    if (token) {
      await this.authService.logout(token);
    }
    return { success: true };
  }

  // Authenticated — no @Public. The user id comes from the JWT, never from the
  // body, so one operator cannot change another's password by guessing an id.
  @Get("me")
  @ApiBearerAuth()
  @ApiOperation({ summary: "The signed-in operator's profile" })
  async me(@Req() req: any) {
    return this.authService.getProfile(req.user.userId);
  }

  @Patch("me")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update the signed-in operator's profile" })
  @ApiBody({ type: UpdateProfileDto })
  async updateMe(@Req() req: any, @Body() dto: UpdateProfileDto) {
    return this.authService.updateProfile(req.user.userId, dto);
  }

  /**
   * Rate limited: this endpoint verifies the current password, so without a
   * limit it is an oracle for guessing it using an already-stolen access token.
   */
  @RateLimit({ points: 5, durationSeconds: 300 })
  @Post("change-password")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Change password. Revokes every session on success." })
  @ApiBody({ type: ChangePasswordDto })
  async changePassword(@Req() req: any, @Body() dto: ChangePasswordDto, @Res({ passthrough: true }) res: any) {
    const result = await this.authService.changePassword(req.user.userId, dto);
    // Every session was just revoked, including this browser's refresh token.
    // Drop the now-dead cookie so the client isn't left holding a stale one.
    clearRefreshCookie(res);
    return result;
  }
}
