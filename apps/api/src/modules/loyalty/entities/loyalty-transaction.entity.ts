import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class LoyaltyTransactionEntity {
  @ApiProperty({ description: "Transaction ID" })
  id!: string;

  @ApiProperty({ description: "Customer ID" })
  customerId!: string;

  @ApiPropertyOptional({ description: "Order ID" })
  orderId?: string;

  @ApiProperty({ description: "Points as decimal string" })
  points!: string;

  @ApiProperty({ description: "Transaction type", example: "EARNED" })
  type!: string;

  @ApiProperty({ description: "Reason for the transaction" })
  reason!: string;

  @ApiPropertyOptional({ description: "Additional metadata (JSON string)" })
  metadata?: string;

  @ApiProperty({ description: "Transaction timestamp" })
  createdAt!: Date;
}
