import { IsNotEmpty, IsString } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class TrackOrderDto {
  @ApiProperty({ description: "Order number, e.g. ORD-000123" })
  @IsString()
  @IsNotEmpty()
  orderNumber!: string;

  @ApiProperty({ description: "Phone number the order was placed under — acts as the unlock password" })
  @IsString()
  @IsNotEmpty()
  phone!: string;
}
