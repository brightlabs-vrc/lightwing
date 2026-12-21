-- Key/value JSONB settings table for SITE_ADMIN runtime configuration.
CREATE TABLE IF NOT EXISTS "site_setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "site_setting_pkey" PRIMARY KEY ("key")
);
