import { Module } from "@nestjs/common";
import { PrintingController } from "./printing.controller";
import { PrintingService } from "./printing.service";
import { PrintingWorker } from "./printing.worker";

@Module({
  controllers: [PrintingController],
  providers: [PrintingService, PrintingWorker],
  exports: [PrintingService],
})
export class PrintingModule {}
