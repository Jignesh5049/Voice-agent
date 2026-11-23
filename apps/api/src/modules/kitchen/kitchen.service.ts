import { Injectable, ConflictException } from "@nestjs/common";
import { OrderStatus } from "@prisma/client";
import { OrdersService } from "../orders/orders.service";
import { DomainLogger } from "../../common/logging/domain-logger.service";
import { KitchenRepository } from "./kitchen.repository";
import { KitchenOrderEntity } from "./entities/kitchen-order.entity";

interface OrderWithItems {
  orderNumber: string;
  status: OrderStatus;
  priority: string;
  estimatedPrepMinutes: number;
  createdAt: Date;
  items: Array<{
    menuItemName: string;
    quantity: number;
    modifiers: Array<{ modifierName: string }>;
  }>;
}

@Injectable()
export class KitchenService {
  constructor(
    private ordersService: OrdersService,
    private repository: KitchenRepository,
    private domainLogger: DomainLogger,
  ) {}

  async getQueue() {
    const orders = await this.repository.findQueue();
    return orders.map((o) => this.toKitchenView(o as unknown as OrderWithItems));
  }

  async startOrder(id: string) {
    const order = await this.ordersService.findById(id);
    if (order.status !== OrderStatus.CONFIRMED) {
      throw new ConflictException(`Order must be CONFIRMED to start. Current status: ${order.status}`);
    }
    const updated = await this.ordersService.updateStatus(id, {
      status: OrderStatus.PREPARING,
      expectedVersion: order.version,
    });
    this.domainLogger.log("KITCHEN_ORDER_STARTED", { orderId: id, orderNumber: updated.orderNumber });
    return this.toKitchenView(updated as unknown as OrderWithItems);
  }

  async readyOrder(id: string) {
    const order = await this.ordersService.findById(id);
    if (order.status !== OrderStatus.PREPARING) {
      throw new ConflictException(`Order must be PREPARING to mark ready. Current status: ${order.status}`);
    }
    const updated = await this.ordersService.updateStatus(id, {
      status: OrderStatus.READY,
      expectedVersion: order.version,
    });
    this.domainLogger.log("KITCHEN_ORDER_READY", { orderId: id, orderNumber: updated.orderNumber });
    return this.toKitchenView(updated as unknown as OrderWithItems);
  }

  async completeOrder(id: string) {
    const order = await this.ordersService.findById(id);
    if (order.status === OrderStatus.COMPLETED) {
      return this.toKitchenView(order as unknown as OrderWithItems);
    }
    if (order.status !== OrderStatus.READY) {
      throw new ConflictException(`Order must be READY to complete. Current status: ${order.status}`);
    }
    const updated = await this.ordersService.updateStatus(id, {
      status: OrderStatus.COMPLETED,
      expectedVersion: order.version,
    });
    this.domainLogger.log("KITCHEN_ORDER_COMPLETED", { orderId: id, orderNumber: updated.orderNumber });
    return this.toKitchenView(updated as unknown as OrderWithItems);
  }

  private toKitchenView(order: OrderWithItems): KitchenOrderEntity {
    const elapsedMinutes = Math.floor((Date.now() - new Date(order.createdAt).getTime()) / 60000);
    return {
      orderNumber: order.orderNumber,
      status: order.status,
      priority: order.priority,
      items: order.items.map((item) => ({
        name: item.menuItemName,
        quantity: item.quantity,
        modifiers: item.modifiers.map((m) => m.modifierName),
      })),
      elapsedMinutes,
      remainingPrepMinutes: Math.max(0, (order.estimatedPrepMinutes ?? 15) - elapsedMinutes),
    };
  }
}
