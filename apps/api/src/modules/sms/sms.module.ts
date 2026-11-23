import { Module } from "@nestjs/common";
import { CustomersModule } from "../customers/customers.module";
import { SmsController } from "./sms.controller";
import { SmsService } from "./sms.service";

@Module({
  imports: [CustomersModule],
  controllers: [SmsController],
  providers: [SmsService],
  exports: [SmsService],
})
export class SmsModule {}
