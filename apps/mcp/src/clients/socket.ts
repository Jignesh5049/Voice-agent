import { io, Socket } from "socket.io-client";
import { config } from "../config";
import { logger } from "../utils/logger";

export class EventStreamClient {
  private socket: Socket | null = null;
  private isConnected: boolean = false;
  private hasEverConnected: boolean = false;

  /**
   * Cache invalidators, registered by whoever owns a cache.
   *
   * Injected rather than imported so this client does not depend on the tools
   * module — which imports this one, and would make a cycle.
   */
  private invalidators: Array<(reason: string) => void> = [];

  onInvalidate(fn: (reason: string) => void) {
    this.invalidators.push(fn);
  }

  private invalidateAll(reason: string) {
    for (const fn of this.invalidators) {
      try {
        fn(reason);
      } catch (err: any) {
        logger.warn({ error: err?.message, reason }, "Cache invalidator threw");
      }
    }
  }

  /**
   * Whether live invalidation is currently working.
   *
   * Cache TTLs key off this. Connected means the backend will tell us the
   * moment the menu or trading status changes, so a long TTL is safe. Not
   * connected means we are blind, and the cache must fall back to a short TTL
   * rather than serving an hour-old menu nobody can correct.
   */
  isLive(): boolean {
    return this.isConnected;
  }

  connect() {
    try {
      this.socket = io(`${config.socketUrl}/events`, {
        transports: ["websocket", "polling"],
        autoConnect: true,
        reconnection: true,
      });

      this.socket.on("connect", () => {
        const reconnected = this.hasEverConnected;
        this.isConnected = true;
        this.hasEverConnected = true;
        logger.info({ socketId: this.socket?.id }, "Connected to RestaurantOS WebSocket event stream");

        // Join default rooms
        this.socket?.emit("join:room", "kds");
        this.socket?.emit("join:room", "dashboard");

        // Anything could have changed while we were disconnected, and we did
        // not receive those events. Treat a reconnect as "assume everything is
        // stale" rather than trusting a cache that may have missed an
        // invalidation — that assumption is what makes a long TTL safe.
        if (reconnected) {
          logger.warn("Reconnected — dropping cached menu/settings, invalidations may have been missed");
        }
        this.invalidateAll("socket_connected");
      });

      this.socket.on("menu.changed", (data: any) => {
        logger.info(data, "Real-time Event: menu.changed — dropping cached menu");
        this.invalidateAll("menu.changed");
      });

      this.socket.on("settings.changed", (data: any) => {
        logger.info(data, "Real-time Event: settings.changed — dropping cached settings");
        this.invalidateAll("settings.changed");
      });

      this.socket.on("order.created", (data: any) => {
        logger.info({ orderId: data?.id, orderNumber: data?.orderNumber }, "Real-time Event: order.created");
      });

      this.socket.on("order.status_changed", (data: any) => {
        logger.info(data, "Real-time Event: order.status_changed");
      });

      this.socket.on("order.payment_changed", (data: any) => {
        logger.info(data, "Real-time Event: order.payment_changed");
      });

      this.socket.on("disconnect", () => {
        this.isConnected = false;
        logger.warn("Disconnected from WebSocket event stream");
      });

      this.socket.on("connect_error", (err: Error) => {
        logger.debug({ error: err.message }, "WebSocket connection attempt error");
      });
    } catch (err: any) {
      logger.warn({ error: err.message }, "Failed to initialize WebSocket client");
    }
  }

  onEvent(event: string, callback: (data: any) => void) {
    if (this.socket) {
      this.socket.on(event, callback);
    }
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
    }
  }
}

export const eventStreamClient = new EventStreamClient();
