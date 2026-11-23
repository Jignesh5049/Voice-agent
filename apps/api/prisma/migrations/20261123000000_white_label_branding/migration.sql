-- Additive white-label branding and tenant-link columns.
-- Preserves all existing restaurant, menu, order, customer, and user data.

ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "slug" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "restaurants_slug_key" ON "restaurants"("slug");

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "restaurantId" TEXT;
CREATE INDEX IF NOT EXISTS "users_restaurantId_idx" ON "users"("restaurantId");

CREATE TABLE IF NOT EXISTS "restaurant_brandings" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "businessName" TEXT NOT NULL DEFAULT 'Restaurant Portal',
    "tagline" TEXT,
    "appTitle" TEXT NOT NULL DEFAULT 'Restaurant Operations Platform',
    "logoUrl" TEXT,
    "logoLightUrl" TEXT,
    "logoDarkUrl" TEXT,
    "faviconUrl" TEXT,
    "primaryColor" TEXT NOT NULL DEFAULT '#914F59',
    "primaryDarkColor" TEXT NOT NULL DEFAULT '#542B35',
    "secondaryColor" TEXT NOT NULL DEFAULT '#D6BDA5',
    "accentColor" TEXT NOT NULL DEFAULT '#B87950',
    "backgroundColor" TEXT NOT NULL DEFAULT '#F5F0E9',
    "surfaceColor" TEXT NOT NULL DEFAULT '#FFFFFF',
    "textPrimaryColor" TEXT NOT NULL DEFAULT '#292725',
    "textSecondaryColor" TEXT NOT NULL DEFAULT '#827A74',
    "borderColor" TEXT NOT NULL DEFAULT '#E5DCD2',
    "fontHeading" TEXT NOT NULL DEFAULT 'Plus Jakarta Sans',
    "fontBody" TEXT NOT NULL DEFAULT 'Inter',
    "loginHeadline" TEXT,
    "loginSubtitle" TEXT,
    "loginBannerUrl" TEXT,
    "dashboardWelcome" TEXT,
    "footerText" TEXT,
    "supportEmail" TEXT,
    "supportPhone" TEXT,
    "address" TEXT,
    "customDomain" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "restaurant_brandings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "restaurant_brandings_restaurantId_key" ON "restaurant_brandings"("restaurantId");
CREATE UNIQUE INDEX IF NOT EXISTS "restaurant_brandings_customDomain_key" ON "restaurant_brandings"("customDomain");

DO $$
BEGIN
    ALTER TABLE "users" ADD CONSTRAINT "users_restaurantId_fkey"
      FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE "restaurant_brandings" ADD CONSTRAINT "restaurant_brandings_restaurantId_fkey"
      FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
