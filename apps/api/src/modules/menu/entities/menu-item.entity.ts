import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class MenuItemEntity {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  categoryId!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiProperty({ description: "Price as decimal string" })
  price!: string;

  @ApiPropertyOptional()
  imageUrl?: string;

  @ApiProperty()
  isAvailable!: boolean;

  @ApiProperty()
  displayOrder!: number;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
