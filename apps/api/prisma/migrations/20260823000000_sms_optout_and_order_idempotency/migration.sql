-- Written defensively with IF NOT EXISTS because this migration has to land on
-- a database that was previously managed by `prisma db push`. Depending on when
-- the last push ran, some of these objects may already exist — push applies
-- whatever schema.prisma said at the time, without recording anything.
--
-- Plain ADD COLUMN would fail with "column already exists", and a failed
-- migration poisons the whole history (P3009): every later deploy refuses to
-- run until someone resolves it by hand. Idempotent DDL means the transition
-- works from either state.

-- SMS opt-out. Set by an inbound STOP message; suppresses all outbound SMS.
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "smsOptOut" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "smsOptOutAt" TIMESTAMP(3);

-- Checkout dedupe. A retried checkout (voice agent timing out after the write
-- committed) reuses the key and returns the original order rather than placing
-- a second one. Nullable so non-voice sources are unaffected; UNIQUE so two
-- concurrent retries cannot both insert.
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "orders_idempotencyKey_key" ON "orders"("idempotencyKey");
