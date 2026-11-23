import {
  Controller,
  Get,
  Post,
  Param,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
} from "@nestjs/swagger";
import { KitchenService } from "./kitchen.service";
import { KitchenOrderEntity } from "./entities/kitchen-order.entity";

@ApiTags("Kitchen")
@ApiBearerAuth()
@Controller("kitchen")
export class KitchenController {
  constructor(private service: KitchenService) {}

  @Get("orders")
  @ApiOperation({ summary: "Get kitchen queue" })
  @ApiResponse({
    status: 200,
    description: "Kitchen queue",
    type: KitchenOrderEntity,
    isArray: true,
  })
  getQueue() {
    return this.service.getQueue();
  }

  @Post("orders/:id/start")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Start preparing an order" })
  @ApiResponse({
    status: 200,
    description: "Order started",
    type: KitchenOrderEntity,
  })
  @ApiResponse({ status: 409, description: "Invalid transition" })
  startOrder(@Param("id") id: string) {
    return this.service.startOrder(id);
  }

  @Post("orders/:id/ready")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Mark order as ready" })
  @ApiResponse({
    status: 200,
    description: "Order ready",
    type: KitchenOrderEntity,
  })
  @ApiResponse({ status: 409, description: "Invalid transition" })
  readyOrder(@Param("id") id: string) {
    return this.service.readyOrder(id);
  }

  @Post("orders/:id/complete")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Complete an order" })
  @ApiResponse({
    status: 200,
    description: "Order completed",
    type: KitchenOrderEntity,
  })
  @ApiResponse({ status: 409, description: "Invalid transition" })
  completeOrder(@Param("id") id: string) {
    return this.service.completeOrder(id);
  }
}
