import { Type } from "class-transformer";
import { IsEnum, IsIn, IsISO8601, IsOptional, IsString, MaxLength } from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { OrderStatus, OrderType } from "@prisma/client";
import { PaginationQueryDto } from "../../../common/dto/pagination-query.dto";

/**
 * Query for the orders list. Extends pagination with the filters the dashboard
 * needs applied SERVER-SIDE, so that `meta.totalPages` reflects the filtered
 * set and the result isn't a filtered view of one arbitrary page.
 *
 * Everything is optional — an unfiltered call behaves exactly as before.
 */
export class OrdersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ["today"], description: "Store-local trading day; overrides from/to" })
  @IsIn(["today"])
  @IsOptional()
  period?: "today";

  @ApiPropertyOptional({
    description: "Free-text search over order number, customer name, and phone",
  })
  @Type(() => String)
  @IsString()
  @IsOptional()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ description: "Filter by order status", enum: OrderStatus })
  @IsEnum(OrderStatus)
  @IsOptional()
  status?: OrderStatus;

  @ApiPropertyOptional({ description: "Filter by order type", enum: OrderType })
  @IsEnum(OrderType)
  @IsOptional()
  type?: OrderType;

  @ApiPropertyOptional({
    description: "Only orders created at or after this ISO-8601 timestamp",
    example: "2026-10-28T00:00:00.000Z",
  })
  @IsISO8601()
  @IsOptional()
  from?: string;

  @ApiPropertyOptional({
    description: "Only orders created at or before this ISO-8601 timestamp",
  })
  @IsISO8601()
  @IsOptional()
  to?: string;
}
