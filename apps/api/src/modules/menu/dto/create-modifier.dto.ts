import { IsString, IsInt, IsOptional, Min, IsBoolean, IsNumber } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateModifierDto {
  @ApiProperty({ description: "Modifier group ID" })
  @IsString()
  modifierGroupId!: string;

  @ApiProperty({ description: "Modifier name" })
  @IsString()
  name!: string;

  @ApiProperty({ description: "Price adjustment", minimum: 0 })
  @IsNumber()
  @Min(0)
  priceAdjustment!: number;

  @ApiPropertyOptional({ description: "Is modifier available" })
  @IsBoolean()
  @IsOptional()
  isAvailable?: boolean;

  @ApiProperty({ description: "Display order", minimum: 0 })
  @IsInt()
  @Min(0)
  displayOrder!: number;
}
