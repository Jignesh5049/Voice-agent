import { IsArray, IsNotEmpty, IsString, ArrayMinSize } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class SendBulkSmsDto {
  @ApiProperty({ description: "Array of customer IDs to receive SMS", example: ["cuid1", "cuid2"] })
  @IsArray()
  @ArrayMinSize(1, { message: "Select at least one customer recipient" })
  @IsString({ each: true })
  recipientIds!: string[];

  @ApiProperty({
    description: "SMS message text template (supports {name} and {points} placeholders)",
    example: "Hi {name}, you have {points} loyalty points! Enjoy 20% off your next order today.",
  })
  @IsString()
  @IsNotEmpty({ message: "SMS message body cannot be empty" })
  message!: string;
}
