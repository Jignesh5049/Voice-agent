import { IsString, IsInt, IsOptional, Min, IsBoolean } from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";

export class UpdateCategoryDto {
  @ApiPropertyOptional({ description: "Restaurant ID" })
  @IsString()
  @IsOptional()
  restaurantId?: string;

  @ApiPropertyOptional({ description: "Category name" })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ description: "Display order", minimum: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  displayOrder?: number;

  @ApiPropertyOptional({ description: "Is category active" })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
