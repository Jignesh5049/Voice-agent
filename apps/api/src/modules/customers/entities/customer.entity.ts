import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CustomerEntity {
  @ApiProperty({ description: "Customer ID" })
  id!: string;

  @ApiProperty({ description: "Customer name" })
  name!: string;

  @ApiProperty({ description: "Customer phone number" })
  phone!: string;

  @ApiPropertyOptional({ description: "Customer email" })
  email?: string;

  @ApiProperty({ description: "Created at" })
  createdAt!: Date;

  @ApiProperty({ description: "Updated at" })
  updatedAt!: Date;
}
