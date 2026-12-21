-- Add avatar source tracking and 30-day cache metadata to "user".
ALTER TABLE "user"
  ADD COLUMN IF NOT EXISTS "avatarSource" TEXT NOT NULL DEFAULT 'discord',
  ADD COLUMN IF NOT EXISTS "avatarCachedAt" TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "avatarSourceUrl" TEXT;

-- Backfill avatarSourceUrl from existing image URLs where missing.
UPDATE "user"
SET "avatarSourceUrl" = image
WHERE "avatarSourceUrl" IS NULL
  AND image IS NOT NULL
  AND image <> '';
