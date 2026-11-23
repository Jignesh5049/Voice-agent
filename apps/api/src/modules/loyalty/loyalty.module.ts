import { Module } from "@nestjs/common";
import { LoyaltyController } from "./loyalty.controller";
import { LoyaltyService } from "./loyalty.service";
import { LoyaltyRepository } from "./loyalty.repository";
import { DomainLogger } from "../../common/logging/domain-logger.service";

@Module({
  controllers: [LoyaltyController],
  providers: [LoyaltyService, LoyaltyRepository, DomainLogger],
  exports: [LoyaltyService],
})
export class LoyaltyModule {}
