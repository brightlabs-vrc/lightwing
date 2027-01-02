-- Add optional minimum Glicko-2 rating requirement per event
ALTER TABLE "event"
  ADD COLUMN IF NOT EXISTS "minRating" INTEGER;
