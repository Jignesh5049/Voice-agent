import {
  IsString,
  IsOptional,
  IsArray,
  ValidateNested,
  IsInt,
  Min,
  IsEnum,
} from "class-validator";
import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { OrderType, OrderSource, OrderPriority } from "@prisma/client";

class OrderModifierSelectionDto {
  @ApiProperty({ description: "Modifier ID" })
  @IsString()
  modifierId!: string;

  @ApiProperty({ description: "Quantity of this modifier", minimum: 1 })
  @IsInt()
  @Min(1)
  quantity!: number;
}

class CreateOrderItemDto {
  @ApiProperty({ description: "Menu item ID" })
  @IsString()
  menuItemId!: string;

  @ApiProperty({ description: "Quantity", minimum: 1 })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiPropertyOptional({ description: "Modifier selections", type: [OrderModifierSelectionDto] })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => OrderModifierSelectionDto)
  modifierSelections?: OrderModifierSelectionDto[];

  @ApiPropertyOptional({ description: "Item notes" })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class CreateOrderDto {
  @ApiProperty({ description: "Customer name" })
  @IsString()
  customerName!: string;

  @ApiPropertyOptional({ description: "Customer phone number" })
  @IsString()
  @IsOptional()
  customerPhone?: string;

  @ApiProperty({ description: "Order type", enum: OrderType })
  @IsEnum(OrderType)
  type!: OrderType;

  @ApiProperty({ description: "Order items", type: [CreateOrderItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items!: CreateOrderItemDto[];

  @ApiPropertyOptional({ description: "Order source", enum: OrderSource })
  @IsEnum(OrderSource)
  @IsOptional()
  source?: OrderSource;

  @ApiPropertyOptional({ description: "Order notes" })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ description: "Order priority", enum: OrderPriority })
  @IsEnum(OrderPriority)
  @IsOptional()
  priority?: OrderPriority;

  @ApiPropertyOptional({ description: "Estimated preparation time in minutes", minimum: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  estimatedPrepMinutes?: number;

  @ApiPropertyOptional({
    description:
      "Dedupe token. Retrying with the same key returns the original order instead of creating " +
      "a second one — required for clients that retry on timeout, such as the voice agent.",
  })
  @IsString()
  @IsOptional()
  idempotencyKey?: string;
}
