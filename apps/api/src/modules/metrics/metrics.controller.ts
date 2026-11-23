import { BadRequestException, Controller, Get, Query, Header, Req, Res } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiQuery } from "@nestjs/swagger";
import { MetricsService } from "./metrics.service";
import { Timeframe } from "../../common/store-time";

@ApiTags("Metrics")
@Controller("metrics")
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  @Get("sales-summary")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Store-local daily KPIs and period sales analytics" })
  @ApiQuery({ name: "timeframe", enum: ["today", "7d", "30d", "12m"], required: false })
  getSalesSummary(@Query("timeframe") timeframe: Timeframe = "today") {
    if (!["today", "7d", "30d", "12m"].includes(timeframe)) {
      throw new BadRequestException("Invalid timeframe");
    }
    return this.metricsService.getSalesSummary(timeframe);
  }

  @Get()
  @ApiOperation({ summary: "Get application operational metrics" })
  async getMetrics() {
    return this.metricsService.getMetrics();
  }

  /**
   * End-of-day report as a CSV download.
   *
   * The dashboard button used to toast "sent to the primary thermal printer"
   * and do nothing at all. A sales report belongs in a spreadsheet anyway —
   * the owner hands it to a bookkeeper, who needs to sum a column, not read a
   * receipt.
   */
  @Get("z-report")
  @ApiOperation({ summary: "End-of-day sales report as CSV" })
  @ApiQuery({ name: "date", required: false, description: "YYYY-MM-DD in store time. Defaults to today." })
  async getZReport(
    @Req() req: any,
    @Query("date") date: string | undefined,
    @Res({ passthrough: true }) res: any,
  ) {
    const { csv, filename } = await this.metricsService.getZReportCsv(date, req.user?.restaurantId ?? null);
    // Content-Disposition is what makes the browser download it rather than
    // render a wall of text.
    res.header("Content-Type", "text/csv; charset=utf-8");
    res.header("Content-Disposition", `attachment; filename="${filename}"`);
    return csv;
  }

  @Get("revenue-trend")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Get revenue trend metrics aggregated by database" })
  @ApiQuery({ name: "timeframe", enum: ["7d", "30d", "12m"], required: false })
  async getRevenueTrend(@Query("timeframe") timeframe?: "7d" | "30d" | "12m") {
    if (timeframe && !["7d", "30d", "12m"].includes(timeframe)) {
      throw new BadRequestException("Invalid timeframe");
    }
    return this.metricsService.getRevenueTrend(timeframe || "7d");
  }
}
