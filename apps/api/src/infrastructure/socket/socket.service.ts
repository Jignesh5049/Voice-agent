import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { Server } from "socket.io";

@Injectable()
export class SocketService implements OnModuleDestroy {
  private server: Server | null = null;

  setServer(server: Server) {
    this.server = server;
  }

  emitToDashboard(event: string, data: unknown) {
    if (this.server) {
      this.server.to("dashboard").emit(event, data);
    }
  }

  emitOrderUpdate(orderId: string, status: string) {
    this.emitToDashboard("order:updated", { orderId, status });
  }

  async onModuleDestroy() {
    this.server = null;
  }
}