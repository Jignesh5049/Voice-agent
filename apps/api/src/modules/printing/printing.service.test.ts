import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { PrintJobStatus } from "@prisma/client";
import { PrintingService } from "./printing.service";

/**
 * These drive the REAL node-thermal-printer path over a real TCP socket, not a
 * mocked printer object. A thermal printer is a socket that accepts bytes, so a
 * socket that accepts bytes is a fair stand-in for the parts that can be tested
 * without hardware: do we connect, do we send well-formed ESC/POS, and do we
 * record the right thing when the connection misbehaves.
 *
 * What this does NOT prove: that a physical Epson prints legible paper. Cut
 * commands, codepages and paper width still need one real print.
 */

/** A fake printer. Captures everything written so the payload can be asserted. */
function fakePrinter(opts: { dropAfterConnect?: boolean } = {}) {
  const chunks: Buffer[] = [];
  const server = net.createServer((socket) => {
    if (opts.dropAfterConnect) {
      // Printer accepted the connection then died — cable pulled, power lost.
      socket.destroy();
      return;
    }
    socket.on("data", (d) => chunks.push(d));
    socket.on("error", () => undefined);
  });

  return {
    server,
    chunks,
    listen: () =>
      new Promise<number>((resolve) => {
        server.listen(0, "127.0.0.1", () => resolve((server.address() as net.AddressInfo).port));
      }),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    received: () => Buffer.concat(chunks),
  };
}

/** In-memory stand-ins. The service's own logic is what's under test. */
function makeService(config: {
  enabled: boolean;
  ip: string | null;
  port: number;
  jobs?: Map<string, any>;
  order?: any;
  waitForResponse?: boolean;
}) {
  const jobs = config.jobs ?? new Map<string, any>();
  let seq = 0;

  const prisma: any = {
    restaurant: {
      findFirst: async () => ({
        printerEnabled: config.enabled,
        printerIp: config.ip,
        printerPort: config.port,
        printerType: "epson",
        printerWidth: 48,
      }),
    },
    order: { findUnique: async () => config.order ?? null },
    printJob: {
      create: async ({ data }: any) => {
        const row = { id: `job-${++seq}`, attempts: 0, ...data, updatedAt: new Date() };
        jobs.set(row.id, row);
        return row;
      },
      findUnique: async ({ where }: any) => jobs.get(where.id) ?? null,
      update: async ({ where, data }: any) => {
        const row = jobs.get(where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
      findMany: async ({ where }: any) =>
        [...jobs.values()].filter((j) => (where?.status ? j.status === where.status : true)),
    },
  };

  const configService: any = {
    get: (k: string) =>
      k === "PRINTER_WAIT_FOR_RESPONSE" ? (config.waitForResponse ? "true" : "false") : undefined,
  };

  return { service: new PrintingService(prisma, configService), jobs };
}

const ORDER = {
  id: "ord-1",
  orderNumber: "ORD-000042",
  type: "TAKEAWAY",
  source: "AI",
  customerName: "Mihir Patel",
  customerPhone: "+61412345678",
  createdAt: new Date("2026-08-23T06:30:00Z"),
  estimatedPrepMinutes: 15,
  subtotal: "10.00",
  tax: "0.80",
  total: "10.80",
  notes: "Severe peanut allergy",
  items: [{ menuItemName: "Veg Burger", quantity: 2, notes: null, modifiers: [] }],
};

describe("PrintingService against a real socket", () => {
  it("sends a well-formed ticket and marks the job PRINTED", async () => {
    const printer = fakePrinter();
    const port = await printer.listen();
    try {
      const { service, jobs } = makeService({ enabled: true, ip: "127.0.0.1", port, order: ORDER });

      const result = await service.queueOrderTicket("ord-1");
      assert.equal(result.queued, true);

      // queueOrderTicket fires the first attempt in the background.
      await new Promise((r) => setTimeout(r, 1500));

      const job = [...jobs.values()][0];
      assert.equal(job.status, PrintJobStatus.PRINTED, `expected PRINTED, got ${job.status}: ${job.lastError}`);
      assert.ok(job.printedAt, "printedAt should be set");

      const bytes = printer.received();
      assert.ok(bytes.length > 0, "nothing was sent to the printer");

      const text = bytes.toString("binary");
      assert.match(text, /ORD-000042/, "order number missing from the ticket");
      assert.match(text, /Veg Burger/, "item missing from the ticket");
      assert.match(text, /ALLERGY/, "allergy banner missing");
      // ESC @ (0x1B 0x40) is the ESC/POS initialise sequence every job opens with.
      assert.ok(bytes.includes(Buffer.from([0x1b, 0x40])), "no ESC @ initialise sequence");
      // GS V — the cut command. Without it tickets run together on the roll.
      assert.ok(bytes.includes(Buffer.from([0x1d, 0x56])), "no GS V cut command");
    } finally {
      await printer.close();
    }
  });

  it("does not lose the order when the printer is unreachable", async () => {
    // Port 1 with nothing listening: connection refused.
    const { service, jobs } = makeService({ enabled: true, ip: "127.0.0.1", port: 1, order: ORDER });

    const result = await service.queueOrderTicket("ord-1");
    // The job is still QUEUED — the order is committed regardless of paper.
    assert.equal(result.queued, true);

    await new Promise((r) => setTimeout(r, 1500));

    const job = [...jobs.values()][0];
    assert.equal(job.status, PrintJobStatus.PENDING, "an unreachable printer must leave the job retryable");
    assert.equal(job.attempts, 1);
    assert.ok(job.lastError, "the failure reason must be recorded for the kitchen");
    assert.ok(job.payload.includes("ORD-000042"), "the rendered ticket must be kept for the retry");
  });

  it("detects a mid-connection drop when PRINTER_WAIT_FOR_RESPONSE is on", async () => {
    // The honest position on this case.
    //
    // With waitForResponse OFF (the default) a printer that accepts the socket
    // and then dies IS recorded as PRINTED — Node buffers the write and the
    // error arrives after execute() resolved. That is a real silent-success
    // gap, documented in the service.
    //
    // It is not the default because many ESC/POS printers never acknowledge,
    // and enabling it for those would time out every job — trading a rare
    // silent success for a guaranteed total failure. This test pins the
    // behaviour for operators whose hardware does reply.
    const printer = fakePrinter({ dropAfterConnect: true });
    const port = await printer.listen();
    try {
      const { service, jobs } = makeService({
        enabled: true,
        ip: "127.0.0.1",
        port,
        order: ORDER,
        waitForResponse: true,
      });
      await service.queueOrderTicket("ord-1");
      await new Promise((r) => setTimeout(r, 1500));

      const job = [...jobs.values()][0];
      assert.notEqual(
        job.status,
        PrintJobStatus.PRINTED,
        "with waitForResponse on, a dropped connection must not be recorded as printed",
      );
      assert.ok(job.lastError, "the failure reason must be recorded");
    } finally {
      await printer.close();
    }
  });

  it("parks a job as FAILED once retries are exhausted", async () => {
    const jobs = new Map<string, any>();
    const { service } = makeService({ enabled: true, ip: "127.0.0.1", port: 1, order: ORDER, jobs });

    await service.queueOrderTicket("ord-1");
    await new Promise((r) => setTimeout(r, 1500));
    const jobId = [...jobs.keys()][0];

    // MAX_ATTEMPTS is 5; the queue call already used one.
    for (let i = 0; i < 5; i++) await service.attempt(jobId);

    const job = jobs.get(jobId);
    assert.equal(job.status, PrintJobStatus.FAILED);
    assert.ok(job.attempts >= 5);
  });

  it("does not queue anything when the printer is disabled", async () => {
    const { service, jobs } = makeService({ enabled: false, ip: "127.0.0.1", port: 9100, order: ORDER });
    const result = await service.queueOrderTicket("ord-1");
    assert.equal(result.queued, false);
    assert.equal(result.reason, "printer_disabled");
    assert.equal(jobs.size, 0, "a disabled printer must not create jobs that pile up forever");
  });

  it("does not queue when no IP is configured", async () => {
    const { service } = makeService({ enabled: true, ip: null, port: 9100, order: ORDER });
    const result = await service.queueOrderTicket("ord-1");
    assert.equal(result.queued, false);
    assert.equal(result.reason, "printer_ip_not_configured");
  });

  it("never throws, whatever the printer does", async () => {
    // An order is already committed and the customer already told. A printing
    // problem must never surface as a failed order.
    const { service } = makeService({ enabled: true, ip: "203.0.113.1", port: 9100, order: ORDER });
    const result = await service.queueOrderTicket("ord-1");
    assert.equal(typeof result.queued, "boolean");
  });
});
