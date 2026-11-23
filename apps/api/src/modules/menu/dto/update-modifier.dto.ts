import { IsString, IsInt, IsOptional, Min, IsBoolean, IsNumber } from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";

export class UpdateModifierDto {
  @ApiPropertyOptional({ description: "Modifier group ID" })
  @IsString()
  @IsOptional()
  modifierGroupId?: string;

  @ApiPropertyOptional({ description: "Modifier name" })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ description: "Price adjustment", minimum: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  priceAdjustment?: number;

  @ApiPropertyOptional({ description: "Is modifier available" })
  @IsBoolean()
  @IsOptional()
  isAvailable?: boolean;

  @ApiPropertyOptional({ description: "Display order", minimum: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  displayOrder?: number;
}
