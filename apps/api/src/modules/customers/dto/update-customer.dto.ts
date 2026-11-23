import {
  IsString,
  IsOptional,
  IsEmail,
} from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";

export class UpdateCustomerDto {
  @ApiPropertyOptional({ description: "Customer name" })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ description: "Customer phone number" })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ description: "Customer email" })
  @IsEmail()
  @IsOptional()
  email?: string;
}
