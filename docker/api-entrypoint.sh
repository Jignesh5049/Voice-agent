#!/bin/sh
set -e

# API startup: migrate, then serve. Never serve on a failed migration.
#
# This exists because the API is deployed by Dokploy against RDS, where there is
# no reliable way to exec into a container that is crash-looping — and a missed
# one-time baseline puts it in exactly that state. So the baseline is handled
# here rather than in a runbook step someone has to remember.

echo "[entrypoint] Applying database migrations..."

# Capture output: P3005 needs different handling from a genuine failure.
set +e
MIGRATE_OUTPUT=$(pnpm prisma migrate deploy 2>&1)
MIGRATE_STATUS=$?
set -e

echo "$MIGRATE_OUTPUT"

if [ $MIGRATE_STATUS -ne 0 ]; then
  # P3005: the database has tables but no migration history. That is what a
  # database previously managed by `prisma db push` looks like. Baselining the
  # init migration is the documented fix, and it is safe here because the
  # condition is precise — schema present, history empty.
  if echo "$MIGRATE_OUTPUT" | grep -q "P3005"; then
    echo "[entrypoint] P3005: schema exists with no migration history."
    echo "[entrypoint] This database was built by 'db push'. Baselining the init migration once."

    pnpm prisma migrate resolve --applied 20260815000000_init

    echo "[entrypoint] Baseline recorded. Re-running migrate deploy..."
    pnpm prisma migrate deploy
  else
    # Anything else is a real failure — bad credentials, unreachable RDS, a
    # migration that genuinely cannot apply. Exit non-zero so the container
    # stops rather than serving traffic against a half-migrated schema.
    echo "[entrypoint] FATAL: migrations failed and this is not a baseline issue."
    echo "[entrypoint] The API will not start. Fix the migration before redeploying."
    exit $MIGRATE_STATUS
  fi
fi

echo "[entrypoint] Migrations up to date. Starting API..."
exec node dist/main.js
