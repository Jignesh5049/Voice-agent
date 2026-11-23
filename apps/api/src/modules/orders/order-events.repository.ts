import { Injectable } from "@nestjs/common";
import { EventType } from "@prisma/client";
import { PrismaService } from "../../infrastructure/database/prisma.service";

@Injectable()
export class OrderEventsRepository {
  constructor(private prisma: PrismaService) {}

  async findByOrderId(orderId: string) {
    return this.prisma.orderEvent.findMany({
      where: { orderId },
      orderBy: { createdAt: "asc" },
    });
  }

  async create(
    data: {
      orderId: string;
      type: EventType;
      previousValue?: string;
      newValue?: string;
      actor?: string;
      metadata?: string;
    },
    tx?: any,
  ) {
    const client = tx ?? this.prisma;
    return client.orderEvent.create({ data });
  }
}
