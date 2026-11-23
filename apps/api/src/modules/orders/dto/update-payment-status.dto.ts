import { IsEnum, IsInt, IsOptional, Min } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { PaymentStatus } from "@prisma/client";

export class UpdatePaymentStatusDto {
  @ApiProperty({ description: "New payment status", enum: PaymentStatus })
  @IsEnum(PaymentStatus)
  status!: PaymentStatus;

  @ApiPropertyOptional({ description: "Expected current order version", minimum: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  expectedVersion?: number;
}
