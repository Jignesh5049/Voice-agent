import { IsString, IsInt, IsOptional, Min, IsBoolean } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateModifierGroupDto {
  @ApiProperty({ description: "Modifier group name" })
  @IsString()
  name!: string;

  @ApiPropertyOptional({ description: "Is selection required" })
  @IsBoolean()
  @IsOptional()
  required?: boolean;

  @ApiProperty({ description: "Minimum selections", minimum: 0 })
  @IsInt()
  @Min(0)
  minSelections!: number;

  @ApiProperty({ description: "Maximum selections", minimum: 0 })
  @IsInt()
  @Min(0)
  maxSelections!: number;

  @ApiProperty({ description: "Display order", minimum: 0 })
  @IsInt()
  @Min(0)
  displayOrder!: number;
}
