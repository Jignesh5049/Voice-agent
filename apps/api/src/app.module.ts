import { randomUUID } from "node:crypto";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { LoggerModule } from "nestjs-pino";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { validateEnv } from "./config/env.validation";
import { DatabaseModule } from "./infrastructure/database/database.module";
import { RedisModule } from "./infrastructure/redis/redis.module";
import { QueueModule } from "./infrastructure/queue/queue.module";
import { SocketModule } from "./infrastructure/socket/socket.module";
import { HealthModule } from "./modules/health/health.module";
import { AuthModule } from "./modules/auth/auth.module";
import { OrdersModule } from "./modules/orders/orders.module";
import { MenuModule } from "./modules/menu/menu.module";
import { CustomersModule } from "./modules/customers/customers.module";
import { LoyaltyModule } from "./modules/loyalty/loyalty.module";
import { KitchenModule } from "./modules/kitchen/kitchen.module";
import { MetricsModule } from "./modules/metrics/metrics.module";
import { EventsModule } from "./modules/events/events.module";
import { SettingsModule } from "./modules/settings/settings.module";
import { SmsModule } from "./modules/sms/sms.module";
import { PrintingModule } from "./modules/printing/printing.module";
import { BrandingModule } from "./modules/branding/branding.module";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard";
import { RateLimitGuard } from "./common/guards/rate-limit.guard";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
import { RequestIdInterceptor } from "./common/interceptors/request-id.interceptor";
import { DomainLogger } from "./common/logging/domain-logger.service";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ".env",
      validate: validateEnv,
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? "info",
        genReqId: (req, res) => {
          const incoming = req.headers["x-request-id"];
          const requestId = Array.isArray(incoming) ? incoming[0] : incoming;
          const resolvedRequestId = requestId || randomUUID();
          res.setHeader("X-Request-ID", resolvedRequestId);
          return resolvedRequestId;
        },
      },
    }),
    DatabaseModule,
    RedisModule,
    QueueModule,
    SocketModule,
    AuthModule,
    OrdersModule,
    MenuModule,
    CustomersModule,
    LoyaltyModule,
    KitchenModule,
    HealthModule,
    MetricsModule,
    EventsModule,
    SettingsModule,
    SmsModule,
    PrintingModule,
    BrandingModule,
  ],
  providers: [
    DomainLogger,
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: RequestIdInterceptor,
    },
    {
      provide: APP_GUARD,
      useClass: RateLimitGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
