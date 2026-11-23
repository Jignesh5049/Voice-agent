import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import {
  FastifyAdapter,
  NestFastifyApplication,
} from "@nestjs/platform-fastify";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { ConfigService } from "@nestjs/config";
import { Logger } from "nestjs-pino";
import helmet from "@fastify/helmet";
import compress from "@fastify/compress";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import { ValidationPipe } from "@nestjs/common";
import { AppModule } from "./app.module";
import { BrandingService } from "./modules/branding/branding.service";

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
  );

  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  await app.register(helmet as any, {
    crossOriginResourcePolicy: { policy: "cross-origin" },
  });
  await app.register(compress as any);
  // Needed to set and read the httpOnly refresh-token cookie. The refresh
  // token is a 30-day credential, so it must never be reachable by JS in the
  // browser — a cookie the frontend cannot read is the whole point.
  await app.register(cookie as any);

  // NestJS's FastifyAdapter already registers an application/x-www-form-urlencoded
  // parser (via fast-querystring) during app.listen()'s init(). Registering
  // @fastify/formbody here too made Fastify see the same content type added
  // twice and throw FST_ERR_CTP_ALREADY_PRESENT on every boot, taking the whole
  // API down — not just the Twilio webhook this was meant to fix.

  const configService = app.get(ConfigService);
  const brandingService = app.get(BrandingService);
  const nodeEnv = configService.get<string>("NODE_ENV", "development");
  const corsOriginsRaw = configService.get<string>("CORS_ORIGINS", "");
  const configuredOrigins = corsOriginsRaw
    ? corsOriginsRaw.split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean)
    : [];

  await app.register(cors as any, {
    origin: async (origin: string | undefined): Promise<boolean> => {
      // Allow requests with no origin (like mobile apps, curl, server-to-server)
      if (!origin) return true;

      const normalizedOrigin = origin.replace(/\/+$/, "");

      // In non-production or if no origins specified, allow all
      if (nodeEnv !== "production" || configuredOrigins.length === 0) {
        return true;
      }

      let originHostname = "";
      try {
        originHostname = new URL(normalizedOrigin).hostname;
      } catch {
        originHostname = "";
      }

      const isCustomDomain = originHostname
        ? await brandingService.isAllowedCustomDomain(originHostname)
        : false;

      return (
        configuredOrigins.includes(normalizedOrigin) ||
        isCustomDomain ||
        normalizedOrigin.startsWith("http://localhost:") ||
        normalizedOrigin.startsWith("http://127.0.0.1:")
      );
    },
    credentials: true,
    methods: ["GET", "PUT", "POST", "PATCH", "DELETE", "OPTIONS", "HEAD"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Requested-With",
      "Accept",
      "X-API-Key",
      "X-Tenant-Slug",
      "X-Tenant-Domain",
    ],
  });

  const apiPrefix = configService.get<string>("API_PREFIX", "api/v1");
  app.setGlobalPrefix(apiPrefix);

  if (nodeEnv !== "production") {
    const swaggerConfig = new DocumentBuilder()
      .setTitle("Restaurant Operations API")
      .setVersion("1.0")
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup(`${apiPrefix}/docs`, app, document);
  }

  const port = configService.get<number>("PORT", 3000);

  await app.listen(port, "0.0.0.0");
  console.log(`🚀 API running on http://0.0.0.0:${port}`);
}

bootstrap();
