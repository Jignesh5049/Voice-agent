import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { PrintJobStatus } from "@prisma/client";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { renderTicket, TicketOrder } from "./ticket-renderer";

/** Attempts before a job is parked as FAILED and surfaced to the kitchen. */
const MAX_ATTEMPTS = 5;

/** Backoff between attempts. A printer that's out of paper needs a person, not a tighter loop. */
const RETRY_DELAYS_MS = [2_000, 10_000, 30_000, 120_000];

export interface PrinterConfig {
  enabled: boolean;
  ip: string | null;
  port: number;
  type: string;
  width: number;
  restaurantName: string;
}

@Injectable()
export class PrintingService {
  private readonly logger = new Logger(PrintingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async getPrinterConfig(): Promise<PrinterConfig> {
    const restaurant: any = await this.prisma.restaurant.findFirst({
      include: { branding: { select: { businessName: true } } },
    });
    return {
      enabled: restaurant?.printerEnabled ?? false,
      ip: restaurant?.printerIp ?? null,
      port: restaurant?.printerPort ?? 9100,
      type: restaurant?.printerType ?? "epson",
      width: restaurant?.printerWidth ?? 48,
      restaurantName: restaurant?.branding?.businessName || restaurant?.name || "Restaurant",
    };
  }

  /**
   * Queues a ticket for an order. Never throws.
   *
   * The order is already committed and the customer has already been told it's
   * placed. A printer being unplugged must not turn that into an error — it
   * turns into a PENDING job the kitchen can see and reprint.
   */
  async queueOrderTicket(orderId: string): Promise<{ queued: boolean; reason?: string }> {
    try {
      const config = await this.getPrinterConfig();
      if (!config.enabled) return { queued: false, reason: "printer_disabled" };
      if (!config.ip) return { queued: false, reason: "printer_ip_not_configured" };

      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: { items: { include: { modifiers: true } } },
      });
      if (!order) return { queued: false, reason: "order_not_found" };

      const payload = renderTicket(this.toTicketOrder(order), config.width, config.restaurantName);

      const job = await this.prisma.printJob.create({
        data: { orderId, payload, status: PrintJobStatus.PENDING },
      });

      // Attempt immediately; failures are retried by processPending().
      void this.attempt(job.id).catch(() => undefined);
      return { queued: true };
    } catch (err: any) {
      this.logger.error(`Failed to queue ticket for order ${orderId}: ${err?.message}`, err?.stack);
      return { queued: false, reason: err?.message ?? "exception" };
    }
  }

  /** Maps a Prisma order (Decimal columns, nested relations) onto the renderer's input. */
  private toTicketOrder(order: any): TicketOrder {
    return {
      orderNumber: order.orderNumber,
      type: order.type,
      source: order.source,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      createdAt: order.createdAt,
      estimatedPrepMinutes: order.estimatedPrepMinutes,
      subtotal: String(order.subtotal),
      tax: String(order.tax),
      total: String(order.total),
      notes: order.notes,
      items: (order.items ?? []).map((i: any) => ({
        menuItemName: i.menuItemName,
        quantity: i.quantity,
        notes: i.notes,
        modifiers: (i.modifiers ?? []).map((m: any) => ({
          modifierName: m.modifierName,
          quantity: m.quantity,
        })),
      })),
    };
  }

  /**
   * Sends one job to the printer. Import is lazy so the ESC/POS driver — which
   * opens sockets and is awkward in tests — is only loaded when a print is
   * actually attempted.
   */
  async attempt(jobId: string): Promise<boolean> {
    const job = await this.prisma.printJob.findUnique({ where: { id: jobId } });
    if (!job || job.status === PrintJobStatus.PRINTED) return true;

    const config = await this.getPrinterConfig();
    if (!config.enabled || !config.ip) return false;

    const attempts = job.attempts + 1;

    try {
      const { ThermalPrinter, PrinterTypes } = await import("node-thermal-printer");

      const printer = new ThermalPrinter({
        type: (PrinterTypes as any)[config.type.toUpperCase()] ?? PrinterTypes.EPSON,
        interface: `tcp://${config.ip}:${config.port}`,
        width: config.width,
        removeSpecialCharacters: false,
        options: { timeout: 5000 },
      });

      // Checked before writing: a disconnected printer otherwise buffers the
      // whole ticket and fails at execute(), which reads as a print that
      // happened when it did not.
      const connected = await printer.isPrinterConnected();
      if (!connected) throw new Error(`Printer at ${config.ip}:${config.port} is not reachable`);

      printer.print(job.payload);
      printer.cut();

      /**
       * Known limitation, stated plainly because it is a silent-success case.
       *
       * A printer that accepts the TCP connection and then dies mid-job — cable
       * pulled, power lost — is recorded as PRINTED. Node buffers the write and
       * the socket error arrives after execute() has already resolved, so we
       * cannot tell that outcome apart from a real print.
       *
       * waitForResponse detects it, and is correct for printers that
       * acknowledge. It is NOT the default because many ESC/POS printers never
       * reply at all, and turning it on for those would time out every single
       * job — trading a rare silent success for a guaranteed total failure.
       *
       * Set PRINTER_WAIT_FOR_RESPONSE=true if your hardware acknowledges. Verify
       * with POST /printing/test before relying on it.
       *
       * Mitigation while it is off: the ticket payload is retained, the kitchen
       * notices no paper, and POST /printing/reprint/:orderId re-sends it.
       */
      const waitForResponse = this.config.get<string>("PRINTER_WAIT_FOR_RESPONSE") === "true";
      await printer.execute(waitForResponse ? { waitForResponse: true } : undefined);

      await this.prisma.printJob.update({
        where: { id: job.id },
        data: { status: PrintJobStatus.PRINTED, attempts, printedAt: new Date(), lastError: null },
      });
      this.logger.log(`Printed ticket for order ${job.orderId} (job ${job.id}, attempt ${attempts})`);
      return true;
    } catch (err: any) {
      const exhausted = attempts >= MAX_ATTEMPTS;
      await this.prisma.printJob.update({
        where: { id: job.id },
        data: {
          attempts,
          lastError: String(err?.message ?? err).slice(0, 500),
          status: exhausted ? PrintJobStatus.FAILED : PrintJobStatus.PENDING,
        },
      });

      this.logger[exhausted ? "error" : "warn"](
        `Print attempt ${attempts}/${MAX_ATTEMPTS} failed for order ${job.orderId}: ${err?.message}` +
          (exhausted ? " — parked as FAILED, needs a reprint from the dashboard" : ""),
      );
      return false;
    }
  }

  /**
   * Retries pending jobs. Called on an interval by PrintingWorker.
   *
   * Only jobs whose backoff has elapsed are picked up, so a printer that is off
   * overnight is not hammered every tick.
   */
  async processPending(now = Date.now()): Promise<{ attempted: number }> {
    const pending = await this.prisma.printJob.findMany({
      where: { status: PrintJobStatus.PENDING },
      orderBy: { createdAt: "asc" },
      take: 20,
    });

    let attempted = 0;
    for (const job of pending) {
      const delay = RETRY_DELAYS_MS[Math.min(job.attempts, RETRY_DELAYS_MS.length - 1)];
      if (job.attempts > 0 && now - job.updatedAt.getTime() < delay) continue;
      await this.attempt(job.id);
      attempted++;
    }
    return { attempted };
  }

  /** Re-queues a ticket. Used by the kitchen when paper jams or a ticket is lost. */
  async reprint(orderId: string): Promise<{ jobId: string }> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { modifiers: true } } },
    });
    if (!order) throw new NotFoundException("Order not found");

    const config = await this.getPrinterConfig();
    const payload = renderTicket(this.toTicketOrder(order), config.width, config.restaurantName);

    const job = await this.prisma.printJob.create({
      data: { orderId, payload, status: PrintJobStatus.PENDING },
    });
    void this.attempt(job.id).catch(() => undefined);
    return { jobId: job.id };
  }

  /** Jobs the kitchen should know about — parked failures, newest first. */
  async listFailed() {
    return this.prisma.printJob.findMany({
      where: { status: PrintJobStatus.FAILED },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { order: { select: { orderNumber: true, customerName: true, createdAt: true } } },
    });
  }

  /** Connectivity check for the settings screen, so config can be verified without placing an order. */
  async testPrint(): Promise<{ ok: boolean; error?: string }> {
    const config = await this.getPrinterConfig();
    if (!config.enabled) return { ok: false, error: "Printer is disabled in settings" };
    if (!config.ip) return { ok: false, error: "No printer IP configured" };

    try {
      const { ThermalPrinter, PrinterTypes } = await import("node-thermal-printer");
      const printer = new ThermalPrinter({
        type: (PrinterTypes as any)[config.type.toUpperCase()] ?? PrinterTypes.EPSON,
        interface: `tcp://${config.ip}:${config.port}`,
        width: config.width,
        options: { timeout: 5000 },
      });

      if (!(await printer.isPrinterConnected())) {
        return { ok: false, error: `Printer at ${config.ip}:${config.port} is not reachable` };
      }

      printer.alignCenter();
      printer.print(`${config.restaurantName.toUpperCase()} test print\n${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}\n`);
      printer.cut();
      await printer.execute();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: String(err?.message ?? err) };
    }
  }
}
