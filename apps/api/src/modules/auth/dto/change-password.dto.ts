import { IsString, IsNotEmpty, MinLength, MaxLength, IsOptional } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class ChangePasswordDto {
  @ApiProperty({ description: "The password currently in use" })
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;

  @ApiProperty({ description: "The new password", minLength: 12 })
  @IsString()
  // 12 rather than 8. This account can read every customer's phone number and
  // send SMS to all of them; the seeded default was "password123".
  @MinLength(12, { message: "Password must be at least 12 characters" })
  @MaxLength(200)
  newPassword!: string;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ description: "Display name shown in the dashboard" })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  name?: string;
}
