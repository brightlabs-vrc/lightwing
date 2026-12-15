-- Add approval status and review metadata to teamOrganization so existing teams
-- can submit append-only secondary organization affiliation applications without
-- overwriting their primary organization or team approval status.
ALTER TABLE "teamOrganization"
    ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'APPROVED',
    ADD COLUMN IF NOT EXISTS "submittedByUserId" TEXT REFERENCES "user"("id") ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS "reviewedByUserId" TEXT REFERENCES "user"("id") ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(6),
    ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(6);

CREATE INDEX IF NOT EXISTS "teamOrganization_status_idx" ON "teamOrganization"("status");
