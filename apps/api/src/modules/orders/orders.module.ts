import { Module } from "@nestjs/common";
import { MenuModule } from "../menu/menu.module";
import { CustomersModule } from "../customers/customers.module";
import { LoyaltyModule } from "../loyalty/loyalty.module";
import { SmsModule } from "../sms/sms.module";
import { PrintingModule } from "../printing/printing.module";
import { OrdersController } from "./orders.controller";
import { OrdersService } from "./orders.service";
import { OrdersRepository } from "./orders.repository";
import { OrderEventsService } from "./order-events.service";
import { OrderEventsRepository } from "./order-events.repository";
import { DomainLogger } from "../../common/logging/domain-logger.service";

@Module({
  imports: [MenuModule, CustomersModule, LoyaltyModule, SmsModule, PrintingModule],
  controllers: [OrdersController],
  providers: [
    OrdersService,
    OrdersRepository,
    OrderEventsService,
    OrderEventsRepository,
    DomainLogger,
  ],
  exports: [OrdersService],
})
export class OrdersModule {}
