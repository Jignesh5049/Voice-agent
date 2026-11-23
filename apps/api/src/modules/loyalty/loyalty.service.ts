import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { LoyaltyRepository } from "./loyalty.repository";
import { RedeemPointsDto } from "./dto/redeem-points.dto";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";
import { createPaginatedResponse } from "../../common/pagination/paginated-response";
import { DomainLogger } from "../../common/logging/domain-logger.service";

export const LoyaltyTransactionType = {
  EARNED: "EARNED",
  REDEEMED: "REDEEMED",
} as const;

@Injectable()
export class LoyaltyService {
  constructor(
    private repository: LoyaltyRepository,
    private prisma: PrismaService,
    private domainLogger: DomainLogger,
  ) {}

  /**
   * Award loyalty points when an order is completed and paid.
   * Idempotent: skips if a transaction for this order already exists.
   */
  async processOrderCompletion(order: { id: string; customerId: string | null; total: unknown }, tx?: any) {
    if (!order.customerId) {
      return null;
    }

    // Idempotency check
    const existing = await this.repository.findTransactionByOrderId(order.id, tx);
    if (existing) {
      return existing;
    }

    const points = Math.floor(Number(order.total));
    if (points <= 0) {
      return null;
    }

    const account = await this.repository.findAccountByCustomerId(order.customerId, tx);
    const currentBalance = account ? Number(account.currentBalance) : 0;
    const newBalance = currentBalance + points;

    await this.repository.upsertAccount(order.customerId, newBalance, tx);

    this.domainLogger.log("LOYALTY_AWARDED", {
      orderId: order.id,
      customerId: order.customerId,
      points,
      newBalance,
    });

    return this.repository.createTransaction(
      {
        customerId: order.customerId,
        orderId: order.id,
        points,
        type: LoyaltyTransactionType.EARNED,
        reason: `Points earned for order ${order.id}`,
      },
      tx,
    );
  }

  async getAccount(customerId: string) {
    const account = await this.repository.findAccountByCustomerId(customerId);
    if (!account) {
      throw new NotFoundException("Loyalty account not found for this customer");
    }
    return account;
  }

  async getTransactions(customerId: string, query: PaginationQueryDto) {
    const { data, total } = await this.repository.findTransactionsByCustomerId(
      customerId,
      query.page,
      query.limit,
    );
    return createPaginatedResponse(data, total, query.page, query.limit);
  }

  async redeemPoints(dto: RedeemPointsDto) {
    const { customerId, points, reason } = dto;
    if (points <= 0) {
      throw new BadRequestException("Points to redeem must be greater than 0");
    }

    return this.prisma.$transaction(async (tx) => {
      const account = await this.repository.findAccountByCustomerId(customerId, tx);
      if (!account) {
        throw new NotFoundException("Loyalty account not found");
      }

      const currentBalance = Number(account.currentBalance);
      if (currentBalance < points) {
        throw new BadRequestException(
          `Insufficient balance. Available: ${currentBalance}, requested: ${points}`,
        );
      }

      const newBalance = currentBalance - points;
      await this.repository.upsertAccount(customerId, newBalance, tx);

      return this.repository.createTransaction(
        {
          customerId,
          points,
          type: LoyaltyTransactionType.REDEEMED,
          reason: reason ?? "Points redeemed",
        },
        tx,
      );
    });
  }
}
