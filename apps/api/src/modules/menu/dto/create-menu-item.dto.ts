import {
  IsString,
  IsInt,
  IsOptional,
  Min,
  IsBoolean,
  IsNumber,
  IsArray,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateMenuItemDto {
  @ApiProperty({ description: "Category ID" })
  @IsString()
  categoryId!: string;

  @ApiProperty({ description: "Item name" })
  @IsString()
  name!: string;

  @ApiPropertyOptional({ description: "Item description" })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: "Price", minimum: 0 })
  @IsNumber()
  @Min(0)
  price!: number;

  @ApiPropertyOptional({ description: "Image URL" })
  @IsString()
  @IsOptional()
  imageUrl?: string;

  @ApiProperty({ description: "Is item available" })
  @IsBoolean()
  isAvailable!: boolean;

  @ApiProperty({ description: "Display order", minimum: 0 })
  @IsInt()
  @Min(0)
  displayOrder!: number;

  @ApiProperty({ description: "Modifier group IDs", type: [String] })
  @IsArray()
  @IsString({ each: true })
  modifierGroupIds!: string[];
}
