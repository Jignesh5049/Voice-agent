import { Injectable, UnauthorizedException, BadRequestException, Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcryptjs";
import { randomBytes, createHash } from "node:crypto";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { LoginDto } from "./dto/login.dto";

/**
 * Access tokens are deliberately short-lived. They are stateless bearer
 * credentials — nothing can revoke one before it expires — so the window in
 * which a leaked token is useful IS its lifetime. Revocation lives on the
 * refresh token, which is checked against the database on every use.
 */
const DEFAULT_ACCESS_TTL = "15m";
const REFRESH_TTL_DAYS = 30;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the ACCESS token expires. Must match reality — clients
   *  schedule their refresh off this number. */
  expiresIn: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private config: ConfigService,
  ) {}

  /** Refresh tokens are stored hashed: a DB leak must not yield usable sessions. */
  private hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private accessTtlSeconds(): number {
    const raw = this.config.get<string>("JWT_EXPIRES_IN") ?? DEFAULT_ACCESS_TTL;
    const m = /^(\d+)([smhd])$/.exec(raw.trim());
    if (!m) return 900;
    const n = Number(m[1]);
    const mult = { s: 1, m: 60, h: 3600, d: 86400 }[m[2] as "s" | "m" | "h" | "d"];
    return n * mult;
  }

  private async issueTokens(
    user: { id: string; email: string; role: string; restaurantId?: string | null },
    context?: { userAgent?: string; ip?: string },
  ): Promise<TokenPair> {
    const accessToken = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
      restaurantId: user.restaurantId ?? null,
    });

    const refreshToken = randomBytes(48).toString("base64url");
    const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86400 * 1000);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hash(refreshToken),
        expiresAt,
        userAgent: context?.userAgent?.slice(0, 255),
        ip: context?.ip?.slice(0, 64),
      },
    });

    // expiresIn describes the ACCESS token. This previously returned a hardcoded
    // 3600 while the token actually lived 7 days, so every client's refresh
    // schedule was based on a number unrelated to the truth.
    return { accessToken, refreshToken, expiresIn: this.accessTtlSeconds() };
  }

  async login(dto: LoginDto, context?: { userAgent?: string; ip?: string }): Promise<TokenPair> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });

    if (!user) {
      // Compare against a dummy hash anyway so a missing user and a wrong
      // password take the same time — otherwise response timing enumerates
      // valid email addresses.
      await bcrypt.compare(dto.password, "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidiu");
      throw new UnauthorizedException("Invalid credentials");
    }

    // No fallback. This used to catch a bcrypt failure and then compare the
    // submitted password against the stored hash as plaintext, which meant a
    // malformed hash column turned into an authentication bypass.
    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException("Invalid credentials");
    }

    return this.issueTokens(user, context);
  }

  /**
   * Rotates a refresh token: the presented one is revoked and a new pair issued.
   *
   * Rotation makes theft detectable. If a token is presented twice, one of the
   * two holders is an attacker and we cannot tell which — so every session for
   * that user is revoked and both are forced to log in again.
   */
  async refresh(refreshToken: string, context?: { userAgent?: string; ip?: string }): Promise<TokenPair> {
    const tokenHash = this.hash(refreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!existing) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    if (existing.revokedAt) {
      this.logger.warn(
        `Refresh token reuse detected for user ${existing.userId} — revoking all sessions`,
      );
      await this.revokeAllForUser(existing.userId);
      throw new UnauthorizedException("Refresh token has already been used");
    }

    if (existing.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException("Refresh token has expired");
    }

    await this.prisma.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokens(existing.user, context);
  }

  /** Revokes a single session. Idempotent — logging out twice is not an error. */
  async logout(refreshToken: string): Promise<{ success: true }> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: this.hash(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  /** The current operator's profile, for the settings screen. */
  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, role: true, restaurantId: true, createdAt: true },
    });
    if (!user) throw new UnauthorizedException();
    return user;
  }

  async updateProfile(userId: string, dto: { name?: string }) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { name: dto.name?.trim() || null },
      select: { id: true, email: true, name: true, role: true, restaurantId: true },
    });
    return user;
  }

  /**
   * Changes a password.
   *
   * The dashboard's change-password form used to toast "Password Saved" and
   * call nothing at all — the password never changed, which is worse than the
   * form not existing, because an operator would believe a compromised
   * credential had been rotated.
   *
   * Every session is revoked afterwards. Changing a password is what you do
   * when you think someone else has it, so leaving their refresh token working
   * defeats the point.
   */
  async changePassword(
    userId: string,
    dto: { currentPassword: string; newPassword: string },
  ): Promise<{ success: true; sessionsRevoked: number }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      // Deliberately does not say which field was wrong.
      throw new UnauthorizedException("Current password is incorrect");
    }

    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException("The new password must be different from the current one");
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });

    const { revoked } = await this.revokeAllForUser(userId);
    this.logger.log(`Password changed for user ${userId}; ${revoked} session(s) revoked`);

    return { success: true, sessionsRevoked: revoked };
  }

  /** Kills every session for a user — password change, or detected token reuse. */
  async revokeAllForUser(userId: string): Promise<{ revoked: number }> {
    const result = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { revoked: result.count };
  }
}
