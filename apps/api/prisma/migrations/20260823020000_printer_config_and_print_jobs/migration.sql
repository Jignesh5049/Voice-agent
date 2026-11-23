-- Idempotent: see the note in 20260823000000. This has to apply cleanly to a
-- database previously managed by `prisma db push`.

-- Printer config. The dashboard has shown these fields since day one, but they
-- were only written to a Redis cache blob with no columns behind them — so the
-- config did not survive a cache flush and nothing ever read it.
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "printerEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "printerIp" TEXT;
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "printerPort" INTEGER NOT NULL DEFAULT 9100;
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "printerType" TEXT NOT NULL DEFAULT 'epson';
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "printerWidth" INTEGER NOT NULL DEFAULT 48;

-- CREATE TYPE has no IF NOT EXISTS in Postgres.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PrintJobStatus') THEN
    CREATE TYPE "PrintJobStatus" AS ENUM ('PENDING', 'PRINTED', 'FAILED');
  END IF;
END $$;

-- One row per kitchen ticket attempt. A thermal printer is the least reliable
-- thing in the building, so printing is queued and retried rather than allowed
-- to fail an order — and a ticket that never came out stays visible instead of
-- being silently lost.
CREATE TABLE IF NOT EXISTS "print_jobs" (
    "id"        TEXT NOT NULL,
    "orderId"   TEXT NOT NULL,
    "status"    "PrintJobStatus" NOT NULL DEFAULT 'PENDING',
    "attempts"  INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "payload"   TEXT NOT NULL,
    "printedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "print_jobs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "print_jobs_status_createdAt_idx" ON "print_jobs"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "print_jobs_orderId_idx" ON "print_jobs"("orderId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'print_jobs_orderId_fkey') THEN
    ALTER TABLE "print_jobs"
      ADD CONSTRAINT "print_jobs_orderId_fkey"
      FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
