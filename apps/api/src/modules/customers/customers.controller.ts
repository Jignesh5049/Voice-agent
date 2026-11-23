import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
} from "@nestjs/swagger";
import { Public } from "../../common/decorators/public.decorator";
import { CustomersService } from "./customers.service";
import { CreateCustomerDto } from "./dto/create-customer.dto";
import { UpdateCustomerDto } from "./dto/update-customer.dto";
import { SendBulkSmsDto } from "./dto/send-bulk-sms.dto";
import { CustomerEntity } from "./entities/customer.entity";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";

@ApiTags("Customers")
@Controller("customers")
export class CustomersController {
  constructor(private service: CustomersService) {}

  @Public()
  @Post()
  @ApiOperation({ summary: "Create a new customer" })
  @ApiResponse({
    status: 201,
    description: "Customer created successfully",
    type: CustomerEntity,
  })
  @ApiResponse({ status: 400, description: "Invalid input" })
  @ApiResponse({ status: 409, description: "Phone number already exists" })
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateCustomerDto) {
    return this.service.create(dto);
  }

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: "List all customers" })
  @ApiResponse({
    status: 200,
    description: "Paginated list of customers",
  })
  findAll(@Query() query: PaginationQueryDto) {
    return this.service.findAll(query);
  }

  @Get(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get customer by ID" })
  @ApiResponse({ status: 200, description: "Customer found", type: CustomerEntity })
  @ApiResponse({ status: 404, description: "Customer not found" })
  findById(@Param("id") id: string) {
    return this.service.findById(id);
  }

  @Public()
  @Get("phone/:phone")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Find customer by phone number" })
  @ApiResponse({ status: 200, description: "Customer found", type: CustomerEntity })
  @ApiResponse({ status: 404, description: "Customer not found" })
  findByPhone(@Param("phone") phone: string) {
    return this.service.findByPhone(phone);
  }

  @Patch(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update a customer" })
  @ApiResponse({ status: 200, description: "Customer updated", type: CustomerEntity })
  @ApiResponse({ status: 404, description: "Customer not found" })
  @ApiResponse({ status: 409, description: "Phone number already in use" })
  update(@Param("id") id: string, @Body() dto: UpdateCustomerDto) {
    return this.service.update(id, dto);
  }

  @Delete(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Delete a customer" })
  @ApiResponse({ status: 200, description: "Customer deleted" })
  @ApiResponse({ status: 404, description: "Customer not found" })
  delete(@Param("id") id: string) {
    return this.service.delete(id);
  }

  /**
   * Exact-phone lookup for the SMS screen.
   *
   * A query parameter rather than a path segment because a real number starts
   * with "+", which would need escaping in a path and is easy to get wrong.
   */
  @Get("sms/lookup")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Look up one customer by full phone number — profile, loyalty and SMS status",
  })
  lookupForSms(@Query("phone") phone: string) {
    return this.service.lookupForSms(phone);
  }

  /**
   * Audience SIZE for a loyalty filter. Returns counts and opaque ids, never
   * names or numbers — a bulk send needs to know how many, not who.
   */
  @Get("sms/audience")
  @ApiBearerAuth()
  @ApiOperation({ summary: "How many customers match a loyalty-point range, and how many are reachable" })
  audience(@Query("minPoints") min?: string, @Query("maxPoints") max?: string) {
    return this.service.audienceByLoyalty({
      minPoints: min !== undefined && min !== "" ? Number(min) : undefined,
      maxPoints: max !== undefined && max !== "" ? Number(max) : undefined,
    });
  }

  @Post("sms/send-bulk")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Send bulk SMS via Twilio to selected customers" })
  @ApiResponse({ status: 200, description: "SMS delivery results" })
  sendBulkSms(@Body() dto: SendBulkSmsDto) {
    return this.service.sendBulkSms(dto);
  }
}
