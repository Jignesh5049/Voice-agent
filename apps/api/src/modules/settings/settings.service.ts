import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { RedisService } from "../../infrastructure/redis/redis.service";
import { evaluateTradingHours, OpeningHour } from "./trading-hours";
import { EventsGateway } from "../events/events.gateway";

export interface UpdateSettingsDto {
  /** Per-day schedule, as the dashboard models it. */
  openingHours?: OpeningHour[];
  isAutoAccept?: boolean;
  isOpen?: boolean;
  currentStatus?: "OPEN" | "CLOSED" | "BUSY" | "TEMPORARILY_CLOSED";
  opensAt?: string;
  closesAt?: string;
  message?: string;
  name?: string;
  timezone?: string;

  /** Kitchen ticket printer configuration. */
  printerEnabled?: boolean;
  printerIp?: string | null;
  printerPort?: number;
  /** epson | star | tanca | daruma | brother — node-thermal-printer's set. */
  printerType?: string;
  /** Characters per line: 48 for 80mm paper, 32 for 58mm. */
  printerWidth?: number;
}

const SETTINGS_CACHE_TTL = 3600; // 1 hour

function settingsCacheKey(restaurantId?: string | null): string {
  return `cache:settings:store_status:${restaurantId || "default"}`;
}

function validateTimezone(tz: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    throw new BadRequestException(`Invalid IANA timezone: ${tz}`);
  }
}

@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private eventsGateway: EventsGateway,
  ) {}

  private async resolveRestaurant(restaurantId?: string | null) {
    if (restaurantId) {
      const found = await this.prisma.restaurant.findUnique({ where: { id: restaurantId } });
      if (!found) {
        throw new NotFoundException("Restaurant tenant not found");
      }
      return found;
    }

    let restaurant = await this.prisma.restaurant.findFirst({ orderBy: { createdAt: "asc" } });
    if (!restaurant) {
      restaurant = await this.prisma.restaurant.create({
        data: { name: "Restaurant Portal", slug: "default", isAutoAccept: true },
      });
    }
    return restaurant;
  }

  private formatPayload(restaurant: any) {
    const status = evaluateTradingHours({
      isOpen: restaurant.isOpen,
      currentStatus: restaurant.currentStatus,
      openingHours: restaurant.openingHours as unknown as OpeningHour[] | null,
      opensAt: restaurant.opensAt,
      closesAt: restaurant.closesAt,
      timezone: restaurant.timezone,
      isAutoAccept: restaurant.isAutoAccept,
      statusMessage: restaurant.statusMessage,
    });

    return {
      restaurantId: restaurant.id,
      name: restaurant.name,
      isOpen: status.isOpen,
      acceptingOrders: status.acceptingOrders,
      currentStatus: status.currentStatus,
      opensAt: status.opensAt,
      closesAt: status.closesAt,
      openingHours: (restaurant.openingHours as unknown as OpeningHour[] | null) ?? [],
      withinTradingHours: status.withinTradingHours,
      localTime: status.localTime,
      isAutoAccept: restaurant.isAutoAccept,
      operatingHours:
        status.opensAt && status.closesAt ? `${status.opensAt} - ${status.closesAt}` : null,
      timezone: restaurant.timezone,
      message: status.message,
      voiceAgentReady: status.acceptingOrders,
      printerEnabled: restaurant.printerEnabled,
      printerIp: restaurant.printerIp,
      printerPort: restaurant.printerPort,
      printerType: restaurant.printerType,
      printerWidth: restaurant.printerWidth,
      cachedAt: new Date().toISOString(),
    };
  }

  async getSettings(restaurantId?: string | null) {
    const key = settingsCacheKey(restaurantId);
    const cached = await this.redis.get<any>(key);
    if (cached) {
      this.logger.log("[Cache HIT] Returned store settings & status from Redis cache");
      return cached;
    }

    const restaurant = await this.resolveRestaurant(restaurantId);
    const payload = this.formatPayload(restaurant);

    await this.redis.set(key, payload, SETTINGS_CACHE_TTL);
    this.logger.log("[Cache MISS] Fetched store settings from database and cached in Redis");

    return payload;
  }

  async updateSettings(dto: UpdateSettingsDto, restaurantId?: string | null) {
    const existing = await this.resolveRestaurant(restaurantId);

    let isOpen = dto.isOpen ?? existing.isOpen;
    let currentStatus = dto.currentStatus ?? existing.currentStatus;

    if (dto.isOpen !== undefined && dto.currentStatus === undefined) {
      currentStatus = dto.isOpen ? "OPEN" : "CLOSED";
    } else if (dto.currentStatus !== undefined && dto.isOpen === undefined) {
      isOpen = dto.currentStatus === "OPEN" || dto.currentStatus === "BUSY";
    }

    const timezone = dto.timezone ? validateTimezone(dto.timezone.trim()) : existing.timezone;
    const nextName = dto.name?.trim() || existing.name;

    const restaurant = await this.prisma.restaurant.update({
      where: { id: existing.id },
      data: {
        name: nextName,
        isAutoAccept: dto.isAutoAccept ?? existing.isAutoAccept,
        isOpen,
        currentStatus,
        openingHours: (dto.openingHours ?? existing.openingHours) as any,
        opensAt: dto.opensAt ?? existing.opensAt,
        closesAt: dto.closesAt ?? existing.closesAt,
        statusMessage: dto.message ?? existing.statusMessage,
        timezone,
        printerEnabled: dto.printerEnabled ?? existing.printerEnabled,
        printerIp: dto.printerIp !== undefined ? dto.printerIp : existing.printerIp,
        printerPort: dto.printerPort ?? existing.printerPort,
        printerType: dto.printerType ?? existing.printerType,
        printerWidth: dto.printerWidth ?? existing.printerWidth,
      },
    });

    if (dto.name?.trim()) {
      await this.prisma.restaurantBranding
        .updateMany({
          where: { restaurantId: restaurant.id },
          data: { businessName: nextName },
        })
        .catch(() => undefined);
      await this.redis.del(`cache:branding:${restaurant.id}`).catch(() => undefined);
    }

    const payload = this.formatPayload(restaurant);

    await Promise.all([
      this.redis.set(settingsCacheKey(restaurant.id), payload, SETTINGS_CACHE_TTL),
      this.redis.set(settingsCacheKey(restaurantId), payload, SETTINGS_CACHE_TTL),
      this.redis.del(settingsCacheKey(null)),
      this.redis.del("cache:settings:store_status"),
    ]);

    this.logger.log("[Cache INVALIDATED & UPDATED] Store settings persisted and cached");

    this.eventsGateway.emitSettingsChanged({
      restaurantId: restaurant.id,
      isOpen: payload.isOpen,
      acceptingOrders: payload.acceptingOrders,
      currentStatus: payload.currentStatus,
    });

    return payload;
  }
}
