import { Module } from "@nestjs/common";
import { PassportModule } from "@nestjs/passport";
import { JwtModule } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { JwtStrategy } from "./strategies/jwt.strategy";

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: "jwt" }),
    JwtModule.registerAsync({
      useFactory: (configService: ConfigService) => ({
        // getOrThrow, not get-with-fallback. The old default was a literal
        // string committed to a public repo, so anyone could forge an admin
        // token against any deployment that forgot to set the variable. A
        // missing signing key must stop the process, not be silently supplied.
        secret: configService.getOrThrow<string>("JWT_SECRET"),
        // Short by default. Access tokens cannot be revoked, so their lifetime
        // is the blast radius of a leak. Long-lived sessions come from the
        // refresh token, which is revocable.
        signOptions: {
          expiresIn: (configService.get<string>("JWT_EXPIRES_IN") ??
            "15m") as `${number}${"s" | "m" | "h" | "d"}`,
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}
