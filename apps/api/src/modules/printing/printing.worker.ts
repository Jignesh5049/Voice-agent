import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrintingService } from "./printing.service";

/** How often pending jobs are swept. Per-job backoff lives in PrintingService. */
const TICK_MS = 15_000;

/**
 * Retries pending print jobs on an interval.
 *
 * A timer rather than a BullMQ queue on purpose: the work is idempotent, the
 * volume is a handful of tickets an hour, and the job state already lives in
 * Postgres where the dashboard can read it. Adding a second source of truth in
 * Redis would mean a lost queue could hide a ticket that never printed.
 */
@Injectable()
export class PrintingWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrintingWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly printing: PrintingService) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    // Don't hold the process open on shutdown.
    this.timer.unref?.();
    this.logger.log(`Print retry worker started (every ${TICK_MS / 1000}s)`);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    // A slow or unreachable printer makes an attempt take seconds; overlapping
    // ticks would print the same ticket twice.
    if (this.running) return;
    this.running = true;
    try {
      const { attempted } = await this.printing.processPending();
      if (attempted > 0) this.logger.log(`Retried ${attempted} pending print job(s)`);
    } catch (err: any) {
      this.logger.error(`Print retry tick failed: ${err?.message}`);
    } finally {
      this.running = false;
    }
  }
}
