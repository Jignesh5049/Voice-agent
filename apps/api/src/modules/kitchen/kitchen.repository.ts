import { Injectable } from "@nestjs/common";
import { OrderStatus } from "@prisma/client";
import { PrismaService } from "../../infrastructure/database/prisma.service";

@Injectable()
export class KitchenRepository {
  constructor(private prisma: PrismaService) {}

  async findQueue() {
    return this.prisma.order.findMany({
      where: {
        status: { in: [OrderStatus.CONFIRMED, OrderStatus.PREPARING, OrderStatus.READY] },
      },
      include: { items: { include: { modifiers: true } } },
      orderBy: [
        { priority: "desc" },
        { createdAt: "asc" },
      ],
    });
  }
}
