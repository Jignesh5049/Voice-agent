import { Module } from "@nestjs/common";
import { CustomersController } from "./customers.controller";
import { CustomersService } from "./customers.service";
import { CustomersRepository } from "./customers.repository";
import { TwilioService } from "./twilio.service";

@Module({
  controllers: [CustomersController],
  providers: [CustomersService, CustomersRepository, TwilioService],
  exports: [CustomersService, TwilioService],
})
export class CustomersModule {}
