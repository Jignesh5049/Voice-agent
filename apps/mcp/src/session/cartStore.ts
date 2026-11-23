import Redis from "ioredis";
import { config } from "../config";
import { logger } from "../utils/logger";

/** One resolved choice from a modifier group, e.g. Yiros Meat -> Lamb. */
export interface CartModifier {
  groupName: string;
  modifierId: string;
  modifierName: string;
  priceAdjustment: number;
}

export interface CartItem {
  menuItemId: string;
  quantity: number;
  specialInstructions?: string;
  /**
   * The caller's actual choices.
   *
   * Before this existed, checkout auto-selected the FIRST option of every
   * required group, so a Charcoal Yiros became Chicken whether the caller asked
   * for chicken, lamb or combo — silently, with no error and the wrong food
   * going to the kitchen.
   */
  modifiers?: CartModifier[];
}

export interface VoiceSession {
  conversationId: string;
  phone?: string;
  customerId?: string;
  customerName?: string;
  cart: CartItem[];
  notes?: string;
  paymentMethod: string;
  /**
   * Set only when the caller has verbally agreed to us creating a customer
   * profile for them. Recorded at the tool layer rather than trusted to the
   * prompt, so "did they consent?" is answerable from the session rather than
   * from what the model claims it asked.
   */
  consentToCreateProfile?: boolean;
  consentAt?: number;
  startedAt: number;
  lastActivity: number;
}

/**
 * Stable identity for a set of choices, so "Charcoal Yiros with chicken" and
 * "Charcoal Yiros with lamb" are two cart lines rather than a quantity of two
 * on whichever one was added first.
 */
export function modifierFingerprint(modifiers?: CartModifier[]): string {
  if (!modifiers || modifiers.length === 0) return "";
  return modifiers
    .map((m) => m.modifierId)
    .sort()
    .join("|");
}

const isTestEnv =
  process.env.NODE_ENV === "test" ||
  process.argv.some((a) => a.includes("test"));

export class SessionManager {
  private inMemorySessions: Map<string, VoiceSession> = new Map();
  private redis: Redis | null = null;
  private isRedisConnected: boolean = false;
  private readonly TTL_SECONDS: number;

  constructor() {
    this.TTL_SECONDS = config.redisTtlSeconds || 1800; // 30 mins
    this.initRedis();
  }

  private initRedis() {
    try {
      this.redis = new Redis(config.redisUrl, {
        lazyConnect: true,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        connectTimeout: 3000,
        commandTimeout: 2000,
        retryStrategy: (times: number) => {
          if (isTestEnv && times > 2) {
            return null; // Don't hang unit tests if no local redis server is running
          }
          const delay = Math.min(times * 200, 3000);
          return delay;
        },
      });

      this.redis.on("connect", () => {
        this.isRedisConnected = true;
        logger.info("SessionManager connected to Redis store");
      });

      this.redis.on("ready", () => {
        this.isRedisConnected = true;
        logger.info("SessionManager Redis store is ready");
      });

      this.redis.on("error", (err: any) => {
        this.isRedisConnected = false;
        logger.debug({ error: err.message }, "Redis session store error; using in-memory session fallback");
      });

      this.redis.on("close", () => {
        this.isRedisConnected = false;
        logger.debug("Redis connection closed; using in-memory session fallback");
      });

      this.redis.on("reconnecting", (delay: number) => {
        logger.debug({ delayMs: delay }, "Reconnecting to Redis session store...");
      });

      // Attempt initial async connection
      this.redis.connect().catch((err: any) => {
        logger.warn({ error: err.message }, "Initial Redis connection deferred; in-memory session store active while reconnecting");
      });
    } catch (err: any) {
      logger.warn({ error: err.message }, "Failed to initialize Redis client; falling back to in-memory store");
    }
  }

  private getKey(conversationId: string): string {
    return `session:${conversationId}`;
  }

  async getSession(conversationId: string): Promise<VoiceSession | undefined> {
    if (this.isRedisConnected && this.redis) {
      try {
        const raw = await this.redis.get(this.getKey(conversationId));
        if (raw) {
          const session: VoiceSession = JSON.parse(raw);
          session.lastActivity = Date.now();
          // Keep in-memory cache in sync
          this.inMemorySessions.set(conversationId, session);
          await this.saveSession(session);
          return session;
        }
      } catch (err: any) {
        logger.debug({ error: err.message }, "Redis getSession failed; using in-memory store");
      }
    }

    this.cleanupExpiredInMemorySessions();
    const session = this.inMemorySessions.get(conversationId);
    if (session) {
      session.lastActivity = Date.now();
    }
    return session;
  }

  async getOrCreateSession(conversationId: string, phone?: string): Promise<VoiceSession> {
    let session = await this.getSession(conversationId);
    const now = Date.now();

    if (!session) {
      session = {
        conversationId,
        phone: phone || undefined,
        cart: [],
        paymentMethod: "Cash",
        startedAt: now,
        lastActivity: now,
      };
    } else {
      if (phone && !session.phone) {
        session.phone = phone;
      }
      session.lastActivity = now;
    }

    await this.saveSession(session);
    return session;
  }

  async saveSession(session: VoiceSession): Promise<void> {
    this.inMemorySessions.set(session.conversationId, session);

    if (this.isRedisConnected && this.redis) {
      try {
        await this.redis.setex(
          this.getKey(session.conversationId),
          this.TTL_SECONDS,
          JSON.stringify(session)
        );
      } catch (err: any) {
        logger.debug({ error: err.message }, "Redis saveSession failed; preserved in memory");
      }
    }
  }

  async setCustomerIdentity(
    conversationId: string,
    phone: string,
    customerId?: string,
    customerName?: string
  ): Promise<VoiceSession> {
    const session = await this.getOrCreateSession(conversationId);
    session.phone = phone;
    if (customerId) session.customerId = customerId;
    if (customerName) session.customerName = customerName;
    session.lastActivity = Date.now();
    await this.saveSession(session);
    return session;
  }

  async recordConsent(conversationId: string): Promise<VoiceSession> {
    const session = await this.getOrCreateSession(conversationId);
    session.consentToCreateProfile = true;
    session.consentAt = Date.now();
    session.lastActivity = Date.now();
    await this.saveSession(session);
    return session;
  }

  async addToCart(
    conversationId: string,
    menuItemId: string,
    quantity: number,
    specialInstructions?: string,
    modifiers?: CartModifier[]
  ): Promise<VoiceSession> {
    // A non-number here used to mean the item was quietly dropped: the push is
    // guarded by `quantity > 0`, and `undefined > 0` is false, so the cart was
    // never touched and the caller was still told the item was added. Fail
    // loudly instead — a dropped item is worse than a failed call.
    if (!Number.isFinite(quantity)) {
      throw new Error(
        `addToCart called with a non-numeric quantity (${String(quantity)}) for ${menuItemId}`
      );
    }

    const session = await this.getOrCreateSession(conversationId);
    const fingerprint = modifierFingerprint(modifiers);
    const existingIndex = session.cart.findIndex(
      (c) =>
        c.menuItemId === menuItemId &&
        c.specialInstructions === specialInstructions &&
        modifierFingerprint(c.modifiers) === fingerprint
    );

    if (existingIndex > -1) {
      session.cart[existingIndex].quantity += quantity;
      if (session.cart[existingIndex].quantity <= 0) {
        session.cart.splice(existingIndex, 1);
      }
    } else if (quantity > 0) {
      session.cart.push({
        menuItemId,
        quantity,
        specialInstructions,
        modifiers: modifiers && modifiers.length > 0 ? modifiers : undefined,
      });
    }

    session.lastActivity = Date.now();
    await this.saveSession(session);
    return session;
  }

  async updateCart(
    conversationId: string,
    menuItemId: string,
    quantity: number,
    specialInstructions?: string,
    fingerprint?: string
  ): Promise<VoiceSession> {
    const session = await this.getOrCreateSession(conversationId);
    const existingIndex = session.cart.findIndex(
      (c) =>
        c.menuItemId === menuItemId &&
        (fingerprint === undefined || modifierFingerprint(c.modifiers) === fingerprint)
    );

    if (quantity <= 0) {
      if (existingIndex > -1) {
        session.cart.splice(existingIndex, 1);
      }
    } else if (existingIndex > -1) {
      session.cart[existingIndex].quantity = quantity;
      if (specialInstructions !== undefined) {
        session.cart[existingIndex].specialInstructions = specialInstructions;
      }
    } else {
      session.cart.push({
        menuItemId,
        quantity,
        specialInstructions,
      });
    }

    session.lastActivity = Date.now();
    await this.saveSession(session);
    return session;
  }

  /**
   * @param fingerprint when supplied, removes only the line with those choices.
   * Without it every line for the item goes, which is right for a plain item and
   * wrong once the same dish can sit in the cart twice with different meat.
   */
  async removeFromCart(
    conversationId: string,
    menuItemId: string,
    fingerprint?: string
  ): Promise<VoiceSession> {
    const session = await this.getOrCreateSession(conversationId);
    session.cart = session.cart.filter((item) =>
      fingerprint === undefined
        ? item.menuItemId !== menuItemId
        : !(item.menuItemId === menuItemId && modifierFingerprint(item.modifiers) === fingerprint)
    );
    session.lastActivity = Date.now();
    await this.saveSession(session);
    return session;
  }

  async setOrderNotes(conversationId: string, notes: string): Promise<VoiceSession> {
    const session = await this.getOrCreateSession(conversationId);
    session.notes = notes;
    session.lastActivity = Date.now();
    await this.saveSession(session);
    return session;
  }

  async clearSession(conversationId: string): Promise<void> {
    this.inMemorySessions.delete(conversationId);
    if (this.isRedisConnected && this.redis) {
      try {
        await this.redis.del(this.getKey(conversationId));
      } catch (err: any) {
        logger.debug({ error: err.message }, "Redis clearSession failed");
      }
    }
  }

  private cleanupExpiredInMemorySessions(): void {
    const now = Date.now();
    const ttlMs = this.TTL_SECONDS * 1000;
    for (const [id, session] of this.inMemorySessions.entries()) {
      if (now - session.lastActivity > ttlMs) {
        this.inMemorySessions.delete(id);
      }
    }
  }
}

export const sessionManager = new SessionManager();
