import { ApiProperty } from "@nestjs/swagger";

export class KitchenItemEntity {
  @ApiProperty({ description: "Menu item name" })
  name!: string;

  @ApiProperty({ description: "Quantity" })
  quantity!: number;

  @ApiProperty({ description: "Modifier names", type: [String] })
  modifiers!: string[];
}
