import { IsEnum, IsInt, IsOptional, Min } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { OrderStatus } from "@prisma/client";

export class UpdateOrderStatusDto {
  @ApiProperty({ description: "New order status", enum: OrderStatus })
  @IsEnum(OrderStatus)
  status!: OrderStatus;

  @ApiPropertyOptional({ description: "Expected current order version", minimum: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  expectedVersion?: number;
}
