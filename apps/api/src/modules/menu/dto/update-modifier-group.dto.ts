import { IsString, IsInt, IsOptional, Min, IsBoolean } from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";

export class UpdateModifierGroupDto {
  @ApiPropertyOptional({ description: "Modifier group name" })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ description: "Is selection required" })
  @IsBoolean()
  @IsOptional()
  required?: boolean;

  @ApiPropertyOptional({ description: "Minimum selections", minimum: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  minSelections?: number;

  @ApiPropertyOptional({ description: "Maximum selections", minimum: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  maxSelections?: number;

  @ApiPropertyOptional({ description: "Display order", minimum: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  displayOrder?: number;
}
