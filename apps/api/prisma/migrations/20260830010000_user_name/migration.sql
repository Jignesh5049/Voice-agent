-- Display name for the operator profile. The dashboard has always shown a name
-- field on that form; it had no column behind it and lived in browser memory,
-- so it reset on every refresh.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "name" TEXT;
