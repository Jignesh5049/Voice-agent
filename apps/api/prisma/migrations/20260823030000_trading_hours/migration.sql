-- Trading hours and store status.
--
-- These previously existed only inside a Redis cache blob with a 1 hour TTL and
-- no columns behind them, while getSettings() returned hardcoded isOpen: true
-- and 09:00-22:00 on every cache miss. Closing the shop therefore lasted until
-- the key expired and then silently reopened, with the voice agent taking
-- orders the whole time.
--
-- Idempotent for the same reason as the rest of this series: it has to land on
-- a database previously managed by `prisma db push`.
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "isOpen" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "currentStatus" TEXT NOT NULL DEFAULT 'OPEN';
-- Nullable: unknown hours are NOT the same as open, and must not be defaulted
-- into an implicit 24/7 schedule.
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "opensAt" TEXT;
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "closesAt" TEXT;
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "statusMessage" TEXT;
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "timezone" TEXT NOT NULL DEFAULT 'Australia/Adelaide';
