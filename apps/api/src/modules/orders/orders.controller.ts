import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Header,
} from "@nestjs/common";
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
} from "@nestjs/swagger";
import { OrdersService } from "./orders.service";
import { OrderEventsService } from "./order-events.service";
import { CreateOrderDto } from "./dto/create-order.dto";
import { UpdateOrderStatusDto } from "./dto/update-order-status.dto";
import { UpdatePaymentStatusDto } from "./dto/update-payment-status.dto";
import { TrackOrderDto } from "./dto/track-order.dto";
import { OrderEntity } from "./entities/order.entity";
import { OrdersQueryDto } from "./dto/orders-query.dto";
import { OrderEventEntity } from "./entities/order-event.entity";
import { Public } from "../../common/decorators/public.decorator";
import { RateLimit } from "../../common/decorators/rate-limit.decorator";

@ApiTags("Orders")
@ApiBearerAuth()
@Controller("orders")
export class OrdersController {
  constructor(
    private service: OrdersService,
    private orderEventsService: OrderEventsService,
  ) {}

  @Post()
  @ApiOperation({ summary: "Create a new order" })
  @ApiResponse({
    status: 201,
    description: "Order created successfully",
    type: OrderEntity,
  })
  @ApiResponse({ status: 400, description: "Invalid input" })
  create(@Body() dto: CreateOrderDto) {
    return this.service.create(dto);
  }

  @Public()
  @RateLimit({ points: 10, durationSeconds: 60 })
  @Post("track")
  @ApiOperation({ summary: "Public order tracking — unlocked with order number + phone" })
  @ApiResponse({ status: 200, description: "Order, timeline, and receipt eligibility" })
  @ApiResponse({ status: 404, description: "Order not found or phone doesn't match" })
  track(@Body() dto: TrackOrderDto) {
    return this.service.trackOrder(dto.orderNumber, dto.phone);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get order by ID" })
  @ApiResponse({ status: 200, description: "Order found", type: OrderEntity })
  @ApiResponse({ status: 404, description: "Order not found" })
  findById(@Param("id") id: string) {
    return this.service.findById(id);
  }

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "List orders with optional search, status, type and date-range filters" })
  @ApiResponse({
    status: 200,
    description: "Paginated list of orders",
  })
  findAll(@Query() query: OrdersQueryDto) {
    return this.service.findAll(query);
  }

  @Get(":id/events")
  @ApiOperation({ summary: "Get order event timeline" })
  @ApiResponse({
    status: 200,
    description: "Order events",
    type: OrderEventEntity,
    isArray: true,
  })
  @ApiResponse({ status: 404, description: "Order not found" })
  getEvents(@Param("id") id: string) {
    return this.orderEventsService.findByOrderId(id);
  }

  @Patch(":id/status")
  @ApiOperation({ summary: "Update order status" })
  @ApiResponse({
    status: 200,
    description: "Status updated",
    type: OrderEntity,
  })
  @ApiResponse({ status: 400, description: "Invalid status" })
  @ApiResponse({ status: 409, description: "Invalid transition or version conflict" })
  @ApiResponse({ status: 404, description: "Order not found" })
  updateStatus(@Param("id") id: string, @Body() dto: UpdateOrderStatusDto) {
    return this.service.updateStatus(id, dto);
  }

  @Patch(":id/payment-status")
  @ApiOperation({ summary: "Update order payment status" })
  @ApiResponse({
    status: 200,
    description: "Payment status updated",
    type: OrderEntity,
  })
  @ApiResponse({ status: 400, description: "Invalid payment status" })
  @ApiResponse({ status: 409, description: "Version conflict" })
  @ApiResponse({ status: 404, description: "Order not found" })
  updatePaymentStatus(@Param("id") id: string, @Body() dto: UpdatePaymentStatusDto) {
    return this.service.updatePaymentStatus(id, dto);
  }

  @Patch(":id/cancel")
  @ApiOperation({ summary: "Cancel an order" })
  @ApiResponse({
    status: 200,
    description: "Order cancelled",
    type: OrderEntity,
  })
  @ApiResponse({ status: 404, description: "Order not found" })
  cancel(@Param("id") id: string) {
    return this.service.cancel(id);
  }
}
