import {
  IsString,
  IsInt,
  IsOptional,
  Min,
  IsBoolean,
  IsNumber,
  IsArray,
} from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";

export class UpdateMenuItemDto {
  @ApiPropertyOptional({ description: "Category ID" })
  @IsString()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({ description: "Item name" })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ description: "Item description" })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ description: "Price", minimum: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  price?: number;

  @ApiPropertyOptional({ description: "Image URL" })
  @IsString()
  @IsOptional()
  imageUrl?: string;

  @ApiPropertyOptional({ description: "Is item available" })
  @IsBoolean()
  @IsOptional()
  isAvailable?: boolean;

  @ApiPropertyOptional({ description: "Display order", minimum: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  displayOrder?: number;

  @ApiPropertyOptional({ description: "Modifier group IDs", type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  modifierGroupIds?: string[];
}
