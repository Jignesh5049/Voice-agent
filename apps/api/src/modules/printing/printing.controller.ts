import { Controller, Get, Param, Post } from "@nestjs/common";
import { ApiTags, ApiOperation } from "@nestjs/swagger";
import { PrintingService } from "./printing.service";

@ApiTags("Printing")
@Controller("printing")
export class PrintingController {
  constructor(private readonly printing: PrintingService) {}

  @Get("config")
  @ApiOperation({ summary: "Current printer configuration" })
  async config() {
    return this.printing.getPrinterConfig();
  }

  @Get("failed")
  @ApiOperation({ summary: "Print jobs that exhausted their retries and need attention" })
  async failed() {
    return this.printing.listFailed();
  }

  @Post("test")
  @ApiOperation({ summary: "Send a test ticket, to verify printer config without placing an order" })
  async test() {
    return this.printing.testPrint();
  }

  @Post("reprint/:orderId")
  @ApiOperation({ summary: "Reprint an order's kitchen ticket" })
  async reprint(@Param("orderId") orderId: string) {
    return this.printing.reprint(orderId);
  }
}
