-- CreateTable: racecourse
CREATE TABLE IF NOT EXISTS "racecourse" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT NOT NULL DEFAULT '',
    "distanceMeters" INTEGER NOT NULL CHECK ("distanceMeters" > 0),
    "trackType" TEXT NOT NULL DEFAULT 'Turf',
    "vrchatWorldUrl" TEXT,
    "thumbnailUrl" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "racecourse_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "racecourse_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "racecourse_slug_key" ON "racecourse"("slug");
CREATE INDEX IF NOT EXISTS "racecourse_active_name_idx" ON "racecourse"("isActive", "name");

-- CreateTable: time_trial_submission
CREATE TABLE IF NOT EXISTS "time_trial_submission" (
    "id" TEXT NOT NULL,
    "racecourseId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "timeMs" INTEGER NOT NULL CHECK ("timeMs" > 0),
    "evidenceUrl" TEXT,
    "evidenceImageUrl" TEXT,
    "notes" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED')),
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(6),
    "reviewNote" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "time_trial_submission_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "time_trial_submission_evidence_check" CHECK (
        NULLIF(TRIM(COALESCE("evidenceUrl", '')), '') IS NOT NULL
        OR NULLIF(TRIM(COALESCE("evidenceImageUrl", '')), '') IS NOT NULL
    ),
    CONSTRAINT "time_trial_submission_racecourseId_fkey" FOREIGN KEY ("racecourseId") REFERENCES "racecourse"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "time_trial_submission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "time_trial_submission_reviewedBy_fkey" FOREIGN KEY ("reviewedBy") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tt_approved_leaderboard_idx"
    ON "time_trial_submission"("racecourseId", "timeMs" ASC, "createdAt" ASC)
    WHERE "status" = 'APPROVED';

CREATE INDEX IF NOT EXISTS "tt_pending_queue_idx"
    ON "time_trial_submission"("createdAt" ASC)
    WHERE "status" = 'PENDING';

CREATE INDEX IF NOT EXISTS "tt_user_submissions_idx"
    ON "time_trial_submission"("userId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "tt_recent_approved_idx"
    ON "time_trial_submission"("reviewedAt" DESC)
    WHERE "status" = 'APPROVED';
