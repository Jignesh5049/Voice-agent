import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class OrderEventEntity {
  @ApiProperty({ description: "Event ID" })
  id!: string;

  @ApiProperty({ description: "Order ID" })
  orderId!: string;

  @ApiProperty({ description: "Event type" })
  type!: string;

  @ApiPropertyOptional({ description: "Previous value" })
  previousValue?: string;

  @ApiPropertyOptional({ description: "New value" })
  newValue?: string;

  @ApiPropertyOptional({ description: "Actor who triggered the event" })
  actor?: string;

  @ApiPropertyOptional({ description: "Additional metadata (JSON string)" })
  metadata?: string;

  @ApiProperty({ description: "Event timestamp" })
  createdAt!: Date;
}
