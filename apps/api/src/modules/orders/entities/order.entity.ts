import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class OrderEntity {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  orderNumber!: string;

  @ApiPropertyOptional({ description: "Customer ID" })
  customerId?: string;

  @ApiProperty()
  customerName!: string;

  @ApiPropertyOptional()
  customerPhone?: string;

  @ApiProperty()
  status!: string;

  @ApiProperty({ description: "Payment status" })
  paymentStatus!: string;

  @ApiProperty({ description: "Order source" })
  source!: string;

  @ApiProperty()
  type!: string;

  @ApiProperty({ description: "Subtotal as decimal string" })
  subtotal!: string;

  @ApiProperty({ description: "Tax as decimal string" })
  tax!: string;

  @ApiProperty({ description: "Total as decimal string" })
  total!: string;

  @ApiPropertyOptional()
  notes?: string;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
