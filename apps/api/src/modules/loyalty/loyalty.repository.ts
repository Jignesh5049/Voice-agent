import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service";

@Injectable()
export class LoyaltyRepository {
  constructor(private prisma: PrismaService) {}

  async findAccountByCustomerId(customerId: string, tx?: any) {
    const client = tx ?? this.prisma;
    return client.loyaltyAccount.findUnique({
      where: { customerId },
    });
  }

  async upsertAccount(
    customerId: string,
    balance: number,
    tx?: any,
  ) {
    const client = tx ?? this.prisma;
    return client.loyaltyAccount.upsert({
      where: { customerId },
      create: {
        customerId,
        currentBalance: balance,
      },
      update: {
        currentBalance: balance,
      },
    });
  }

  async createTransaction(
    data: {
      customerId: string;
      orderId?: string;
      points: number;
      type: string;
      reason: string;
      metadata?: string;
    },
    tx?: any,
  ) {
    const client = tx ?? this.prisma;
    return client.loyaltyTransaction.create({ data });
  }

  async findTransactionsByCustomerId(customerId: string, page: number, limit: number) {
    const skip = (page - 1) * limit;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.loyaltyTransaction.findMany({
        where: { customerId },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.loyaltyTransaction.count({ where: { customerId } }),
    ]);

    return { data, total };
  }

  async findTransactionByOrderId(orderId: string, tx?: any) {
    const client = tx ?? this.prisma;
    return client.loyaltyTransaction.findFirst({
      where: { orderId },
    });
  }
}
