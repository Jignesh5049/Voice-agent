import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
} from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { Injectable, Logger } from "@nestjs/common";

@WebSocketGateway({
  cors: {
    origin: "*",
  },
  namespace: "events",
})
@Injectable()
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(EventsGateway.name);

  handleConnection(client: Socket) {
    this.logger.log(`Client connected to real-time events: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage("join:room")
  handleJoinRoom(client: Socket, roomName: string) {
    client.join(roomName);
    return { event: "joined", room: roomName };
  }

  emitOrderCreated(order: Record<string, unknown>) {
    if (this.server) {
      this.server.emit("order.created", order);
      this.server.to("kds").emit("kds.order_new", order);
      this.server.to("dashboard").emit("dashboard.order_new", order);
    }
  }

  emitOrderStatusChanged(payload: {
    orderId: string;
    orderNumber: string;
    previousStatus: string;
    newStatus: string;
  }) {
    if (this.server) {
      this.server.emit("order.status_changed", payload);
      this.server.to("kds").emit("kds.order_updated", payload);
      this.server.to("dashboard").emit("dashboard.order_updated", payload);
    }
  }

  emitPaymentStatusChanged(payload: {
    orderId: string;
    orderNumber: string;
    previousStatus: string;
    newStatus: string;
  }) {
    if (this.server) {
      this.server.emit("order.payment_changed", payload);
      this.server.to("dashboard").emit("dashboard.payment_updated", payload);
    }
  }

  /**
   * The menu changed — an item added, renamed, repriced, or marked
   * unavailable.
   *
   * The MCP server caches the menu to avoid refetching it several times per
   * spoken sentence. Without this event its only way to notice a change is the
   * cache expiring, which means a sold-out item can still be offered to a
   * caller until then. This is what lets that TTL be long instead of seconds.
   */
  emitMenuChanged(reason: string) {
    if (this.server) {
      this.server.emit("menu.changed", { reason, at: new Date().toISOString() });
      this.server.to("dashboard").emit("dashboard.menu_updated", { reason });
    }
  }

  /**
   * Trading status or hours changed.
   *
   * Matters more than the menu: staff closing the shop early must stop the
   * voice agent taking orders now, not whenever a cache happens to expire.
   */
  emitSettingsChanged(payload: Record<string, unknown>) {
    if (this.server) {
      this.server.emit("settings.changed", payload);
      this.server.to("dashboard").emit("dashboard.settings_updated", payload);
    }
  }

  emitBrandingChanged(payload: { restaurantId: string; updatedAt: string }) {
    if (this.server) {
      this.server.emit("branding.changed", payload);
      this.server.to("dashboard").emit("dashboard.branding_updated", payload);
    }
  }
}
