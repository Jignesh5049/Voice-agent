import { Module } from "@nestjs/common";
import { OrdersModule } from "../orders/orders.module";
import { KitchenController } from "./kitchen.controller";
import { KitchenService } from "./kitchen.service";
import { KitchenRepository } from "./kitchen.repository";
import { DomainLogger } from "../../common/logging/domain-logger.service";

@Module({
  imports: [OrdersModule],
  controllers: [KitchenController],
  providers: [KitchenService, KitchenRepository, DomainLogger],
})
export class KitchenModule {}
