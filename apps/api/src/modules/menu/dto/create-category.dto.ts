import { IsString, IsInt, IsOptional, Min, IsBoolean } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateCategoryDto {
  @ApiPropertyOptional({ description: "Restaurant ID" })
  @IsString()
  @IsOptional()
  restaurantId?: string;

  @ApiProperty({ description: "Category name" })
  @IsString()
  name!: string;

  @ApiProperty({ description: "Display order", minimum: 0 })
  @IsInt()
  @Min(0)
  displayOrder!: number;

  @ApiPropertyOptional({ description: "Is category active" })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
