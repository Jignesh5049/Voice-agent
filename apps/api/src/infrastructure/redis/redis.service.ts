import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis;
  private memoryCache = new Map<string, { value: string; expiresAt?: number }>();
  private isRedisConnected = false;

  constructor(private configService: ConfigService) {
    const redisUrl = this.configService.get(
      "REDIS_URL",
      "redis://localhost:6379",
    );
    this.client = new Redis(redisUrl, {
      lazyConnect: true,
      retryStrategy: (times) => Math.min(times * 100, 3000),
    });

    this.client.on("connect", () => {
      this.isRedisConnected = true;
      this.logger.log("[Redis] Connected to Redis server successfully");
    });

    this.client.on("error", (err) => {
      this.isRedisConnected = false;
      this.logger.warn(`[Redis] Connection warning: ${err.message}. Using in-memory cache fallback.`);
    });

    // Attempt initial async connection
    this.client.connect().catch(() => {
      this.logger.warn("[Redis] Initial connection deferred. In-memory cache fallback active.");
    });
  }

  getClient(): Redis {
    return this.client;
  }

  /**
   * Reports a command that failed while Redis was believed to be connected.
   *
   * These used to be swallowed by `catch (e) { // Fallback to memory cache }`.
   * The fallback itself is correct — a cache miss is survivable — but doing it
   * in silence means a Redis that accepts connections and then errors on every
   * command looks exactly like a healthy one. Every request quietly hits the
   * database instead, and the only symptom is that things got slower.
   *
   * Throttled to once a minute per operation: an unhealthy Redis fails on every
   * call, and a log line per cache miss would bury everything else.
   */
  private lastDegradationLog = new Map<string, number>();

  private reportDegraded(operation: string, err: unknown): void {
    const now = Date.now();
    const last = this.lastDegradationLog.get(operation) ?? 0;
    if (now - last < 60_000) return;
    this.lastDegradationLog.set(operation, now);
    this.logger.warn(
      `[Redis] ${operation} failed while connected — serving from in-memory cache. ` +
        `${(err as Error)?.message ?? err}`,
    );
  }

  async get<T>(key: string): Promise<T | null> {
    if (this.isRedisConnected) {
      try {
        const raw = await this.client.get(key);
        if (raw) return JSON.parse(raw) as T;
      } catch (e) {
        this.reportDegraded("get", e);
      }
    }

    const item = this.memoryCache.get(key);
    if (!item) return null;
    if (item.expiresAt && Date.now() > item.expiresAt) {
      this.memoryCache.delete(key);
      return null;
    }
    try {
      return JSON.parse(item.value) as T;
    } catch (e) {
      // A value we wrote ourselves failed to parse: the entry is corrupt, so
      // drop it rather than returning null on every future read.
      this.reportDegraded("memory-cache-parse", e);
      this.memoryCache.delete(key);
      return null;
    }
  }

  async set(key: string, value: any, ttlSeconds?: number): Promise<void> {
    const stringified = JSON.stringify(value);

    // Write to in-memory fallback
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined;
    this.memoryCache.set(key, { value: stringified, expiresAt });

    if (this.isRedisConnected) {
      try {
        if (ttlSeconds) {
          await this.client.setex(key, ttlSeconds, stringified);
        } else {
          await this.client.set(key, stringified);
        }
      } catch (e) {
        this.reportDegraded("set", e);
      }
    }
  }

  async del(key: string | string[]): Promise<void> {
    const keys = Array.isArray(key) ? key : [key];
    keys.forEach((k) => this.memoryCache.delete(k));

    if (this.isRedisConnected && keys.length > 0) {
      try {
        await this.client.del(...keys);
      } catch (e) {
        // Worth surfacing: a failed del means a stale entry survives in Redis
        // while the in-memory copy is gone, so two instances can disagree.
        this.reportDegraded("del", e);
      }
    }
  }

  async delPattern(pattern: string): Promise<void> {
    // Clear matching memory keys
    const regexPattern = new RegExp("^" + pattern.replace(/\*/g, ".*") + "$");
    for (const k of this.memoryCache.keys()) {
      if (regexPattern.test(k)) {
        this.memoryCache.delete(k);
      }
    }

    if (this.isRedisConnected) {
      try {
        const keys = await this.client.keys(pattern);
        if (keys.length > 0) {
          await this.client.del(...keys);
        }
      } catch (e) {
        this.reportDegraded("delPattern", e);
      }
    }
  }

  async onModuleDestroy() {
    try {
      await this.client.quit();
    } catch {
      // Ignore cleanup errors
    }
  }
}
