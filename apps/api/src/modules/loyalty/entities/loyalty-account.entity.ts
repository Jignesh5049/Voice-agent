import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class LoyaltyAccountEntity {
  @ApiProperty({ description: "Account ID" })
  id!: string;

  @ApiProperty({ description: "Customer ID" })
  customerId!: string;

  @ApiProperty({ description: "Current balance as decimal string" })
  currentBalance!: string;

  @ApiProperty({ description: "Account creation timestamp" })
  createdAt!: Date;

  @ApiProperty({ description: "Last updated timestamp" })
  updatedAt!: Date;
}
