import {
  IsString,
  IsOptional,
  IsEmail,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateCustomerDto {
  @ApiProperty({ description: "Customer name" })
  @IsString()
  name!: string;

  @ApiProperty({ description: "Customer phone number" })
  @IsString()
  phone!: string;

  @ApiPropertyOptional({ description: "Customer email" })
  @IsEmail()
  @IsOptional()
  email?: string;
}
