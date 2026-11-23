import { IsString, IsNumber, Min, IsOptional } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class RedeemPointsDto {
  @ApiProperty({ description: "Customer ID" })
  @IsString()
  customerId!: string;

  @ApiProperty({ description: "Points to redeem", minimum: 1 })
  @IsNumber()
  @Min(1)
  points!: number;

  @ApiPropertyOptional({ description: "Reason for redemption" })
  @IsString()
  @IsOptional()
  reason?: string;
}
