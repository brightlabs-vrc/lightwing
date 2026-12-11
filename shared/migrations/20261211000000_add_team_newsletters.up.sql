-- Support team-owned newsletters and preserve original authorship with edit tracking

ALTER TABLE "organization_newsletter"
    ALTER COLUMN "organizationId" DROP NOT NULL;

ALTER TABLE "organization_newsletter"
    ADD COLUMN IF NOT EXISTS "teamId" TEXT,
    ADD COLUMN IF NOT EXISTS "editedAt" TIMESTAMP(6),
    ADD COLUMN IF NOT EXISTS "editedByUserId" TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'organization_newsletter_teamId_fkey'
    ) THEN
        ALTER TABLE "organization_newsletter"
            ADD CONSTRAINT "organization_newsletter_teamId_fkey"
            FOREIGN KEY ("teamId") REFERENCES "team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'organization_newsletter_editedByUserId_fkey'
    ) THEN
        ALTER TABLE "organization_newsletter"
            ADD CONSTRAINT "organization_newsletter_editedByUserId_fkey"
            FOREIGN KEY ("editedByUserId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'organization_newsletter_owner_xor_check'
    ) THEN
        ALTER TABLE "organization_newsletter"
            ADD CONSTRAINT "organization_newsletter_owner_xor_check"
            CHECK (
                ("organizationId" IS NOT NULL AND "teamId" IS NULL)
                OR ("organizationId" IS NULL AND "teamId" IS NOT NULL)
            );
    END IF;
END $$;

DROP INDEX IF EXISTS "organization_newsletter_org_slug_key";

CREATE UNIQUE INDEX IF NOT EXISTS "organization_newsletter_org_slug_key"
    ON "organization_newsletter"("organizationId", "slug")
    WHERE "organizationId" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "organization_newsletter_team_slug_key"
    ON "organization_newsletter"("teamId", "slug")
    WHERE "teamId" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "organization_newsletter_team_status_pub_idx"
    ON "organization_newsletter"("teamId", "status", "publishedAt" DESC, "createdAt" DESC)
    WHERE "teamId" IS NOT NULL;
