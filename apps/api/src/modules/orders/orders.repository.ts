import { Injectable } from "@nestjs/common";
import { OrderStatus, OrderType, PaymentStatus, OrderPriority } from "@prisma/client";
import { PrismaService } from "../../infrastructure/database/prisma.service";

@Injectable()
export class OrdersRepository {
  constructor(private prisma: PrismaService) {}

  async create(
    data: {
      customerId?: string;
      customerName: string;
      customerPhone?: string;
      status: OrderStatus;
      type: OrderType;
      priority?: OrderPriority;
      estimatedPrepMinutes?: number;
      paymentStatus: PaymentStatus;
      source: string;
      subtotal: number;
      tax: number;
      total: number;
      notes?: string;
      idempotencyKey?: string;
      items: {
        create: Array<{
          menuItemId: string;
          menuItemName: string;
          unitPrice: number;
          quantity: number;
          totalPrice: number;
          notes?: string;
          modifiers: {
            create: Array<{
              modifierId: string;
              modifierName: string;
              priceAdjustment: number;
              quantity: number;
            }>;
          };
        }>;
      };
    },
    tx?: any,
  ) {
    const client = tx ?? this.prisma;
    const tempNumber = `TMP-${Date.now()}-${Math.floor(Math.random() * 1000000).toString(36)}`;
    const created = await client.order.create({
      data: { ...data, orderNumber: tempNumber },
      include: { items: { include: { modifiers: true } } },
    });
    const orderNumber = `ORD-${created.sequenceNumber.toString().padStart(6, "0")}`;
    return client.order.update({
      where: { id: created.id },
      data: { orderNumber },
      include: { items: { include: { modifiers: true } } },
    });
  }

  async findById(id: string) {
    return this.prisma.order.findUnique({
      where: { id },
      include: { items: { include: { modifiers: true } } },
    });
  }

  async findByOrderNumber(orderNumber: string) {
    return this.prisma.order.findUnique({
      where: { orderNumber },
      include: { items: { include: { modifiers: true } } },
    });
  }

  async findAll(
    page: number,
    limit: number,
    filters: {
      search?: string;
      status?: OrderStatus;
      type?: OrderType;
      from?: Date;
      to?: Date;
    } = {},
  ) {
    const skip = (page - 1) * limit;

    // Build the where clause from whatever filters were supplied. An absent
    // filter contributes nothing, so an unfiltered call lists everything as
    // before. Filtering here (not in the client) is what keeps `total` and the
    // returned page agreeing on the same filtered set.
    const where: any = {};

    if (filters.status) where.status = filters.status;
    if (filters.type) where.type = filters.type;

    if (filters.from || filters.to) {
      where.createdAt = {};
      if (filters.from) where.createdAt.gte = filters.from;
      if (filters.to) where.createdAt.lte = filters.to;
    }

    const search = filters.search?.trim();
    if (search) {
      where.OR = [
        { orderNumber: { contains: search, mode: "insensitive" } },
        { customerName: { contains: search, mode: "insensitive" } },
        { customerPhone: { contains: search, mode: "insensitive" } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: { items: { include: { modifiers: true } } },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.order.count({ where }),
    ]);

    return { data, total };
  }

  async updateStatus(id: string, status: OrderStatus, expectedVersion: number, tx?: any) {
    const client = tx ?? this.prisma;
    const updated = await client.order.updateMany({
      where: { id, version: expectedVersion },
      data: { status, version: { increment: 1 } },
    });

    if (updated.count === 0) {
      return null;
    }

    return client.order.findUnique({
      where: { id },
      include: { items: { include: { modifiers: true } } },
    });
  }

  async updatePaymentStatus(id: string, paymentStatus: PaymentStatus, expectedVersion: number, tx?: any) {
    const client = tx ?? this.prisma;
    const updated = await client.order.updateMany({
      where: { id, version: expectedVersion },
      data: { paymentStatus, version: { increment: 1 } },
    });

    if (updated.count === 0) {
      return null;
    }

    return client.order.findUnique({
      where: { id },
      include: { items: { include: { modifiers: true } } },
    });
  }

  async delete(id: string) {
    return this.prisma.order.delete({
      where: { id },
      include: { items: { include: { modifiers: true } } },
    });
  }
}
