import { ApiProperty } from "@nestjs/swagger";
import { KitchenItemEntity } from "./kitchen-item.entity";

export class KitchenOrderEntity {
  @ApiProperty({ description: "Order number" })
  orderNumber!: string;

  @ApiProperty({ description: "Order status" })
  status!: string;

  @ApiProperty({ description: "Order priority" })
  priority!: string;

  @ApiProperty({ description: "Kitchen items", type: [KitchenItemEntity] })
  items!: KitchenItemEntity[];

  @ApiProperty({ description: "Elapsed minutes since order creation" })
  elapsedMinutes!: number;

  @ApiProperty({ description: "Remaining preparation minutes" })
  remainingPrepMinutes!: number;
}
