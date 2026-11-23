import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
} from "@nestjs/common";
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
} from "@nestjs/swagger";
import { LoyaltyService } from "./loyalty.service";
import { RedeemPointsDto } from "./dto/redeem-points.dto";
import { LoyaltyAccountEntity } from "./entities/loyalty-account.entity";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";
import { LoyaltyTransactionEntity } from "./entities/loyalty-transaction.entity";

@ApiTags("Loyalty")
@Controller("loyalty")
export class LoyaltyController {
  constructor(private service: LoyaltyService) {}

  @Get(":customerId")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get loyalty account for a customer" })
  @ApiResponse({
    status: 200,
    description: "Loyalty account found",
    type: LoyaltyAccountEntity,
  })
  @ApiResponse({ status: 404, description: "Account not found" })
  getAccount(@Param("customerId") customerId: string) {
    return this.service.getAccount(customerId);
  }

  @Get(":customerId/transactions")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get loyalty transaction history for a customer" })
  @ApiResponse({
    status: 200,
    description: "Paginated transaction history",
  })
  getTransactions(
    @Param("customerId") customerId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.service.getTransactions(customerId, query);
  }

  @Post("redeem")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Redeem loyalty points" })
  @ApiResponse({
    status: 201,
    description: "Points redeemed successfully",
    type: LoyaltyTransactionEntity,
  })
  @ApiResponse({ status: 400, description: "Invalid request or insufficient balance" })
  @ApiResponse({ status: 404, description: "Account not found" })
  redeemPoints(@Body() dto: RedeemPointsDto) {
    return this.service.redeemPoints(dto);
  }
}
