-- Time Trials: Racecourses, Submissions, Approval Queue, and Public Leaderboards

-- name: CreateRacecourse :one
INSERT INTO "racecourse" (
    "id", "slug", "name", "location", "distanceMeters", "trackType",
    "vrchatWorldUrl", "thumbnailUrl", "description", "isActive",
    "createdBy", "createdAt", "updatedAt"
)
VALUES (
    $1, $2, $3, $4, $5, $6,
    $7, $8, $9, $10,
    $11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
)
RETURNING *;

-- name: UpdateRacecourse :one
UPDATE "racecourse"
SET
    "slug" = $2,
    "name" = $3,
    "location" = $4,
    "distanceMeters" = $5,
    "trackType" = $6,
    "vrchatWorldUrl" = $7,
    "thumbnailUrl" = $8,
    "description" = $9,
    "isActive" = $10,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = $1
RETURNING *;

-- name: DeleteRacecourse :exec
DELETE FROM "racecourse" WHERE "id" = $1;

-- name: CountApprovedSubmissionsForRacecourse :one
SELECT COUNT(*)::int AS count
FROM "time_trial_submission"
WHERE "racecourseId" = $1 AND "status" = 'APPROVED';

-- name: GetRacecourseByID :one
SELECT * FROM "racecourse" WHERE "id" = $1;

-- name: GetRacecourseBySlug :one
SELECT * FROM "racecourse" WHERE "slug" = $1;

-- name: ListRacecoursesWithWR :many
SELECT
    rc."id",
    rc."slug",
    rc."name",
    rc."location",
    rc."distanceMeters",
    rc."trackType",
    rc."vrchatWorldUrl",
    rc."thumbnailUrl",
    rc."description",
    rc."isActive",
    rc."createdBy",
    rc."createdAt",
    rc."updatedAt",
    COALESCE(wr."timeMs", 0)::int AS wr_time_ms,
    COALESCE(wr."userId", '')::text AS wr_user_id,
    wru."name" AS wr_user_name,
    wru."vrchatUsername" AS wr_user_vrc,
    wru."slug" AS wr_user_slug,
    wru."image" AS wr_user_image,
    COALESCE((
        SELECT COUNT(DISTINCT s."userId")::int
        FROM "time_trial_submission" s
        WHERE s."racecourseId" = rc."id" AND s."status" = 'APPROVED'
    ), 0)::int AS verified_runner_count,
    COALESCE((
        SELECT COUNT(*)::int
        FROM "time_trial_submission" s
        WHERE s."racecourseId" = rc."id" AND s."status" = 'APPROVED'
    ), 0)::int AS verified_run_count
FROM "racecourse" rc
LEFT JOIN LATERAL (
    SELECT s."timeMs", s."userId"
    FROM "time_trial_submission" s
    WHERE s."racecourseId" = rc."id" AND s."status" = 'APPROVED'
    ORDER BY s."timeMs" ASC, s."createdAt" ASC
    LIMIT 1
) wr ON TRUE
LEFT JOIN "user" wru ON wru."id" = wr."userId"
WHERE (sqlc.arg(include_inactive)::boolean = TRUE OR rc."isActive" = TRUE)
  AND (sqlc.arg(track_type)::text = '' OR LOWER(rc."trackType") = LOWER(sqlc.arg(track_type)::text))
ORDER BY rc."isActive" DESC, rc."name" ASC;

-- name: GetRacecourseWithWRBySlugOrID :one
SELECT
    rc."id",
    rc."slug",
    rc."name",
    rc."location",
    rc."distanceMeters",
    rc."trackType",
    rc."vrchatWorldUrl",
    rc."thumbnailUrl",
    rc."description",
    rc."isActive",
    rc."createdBy",
    rc."createdAt",
    rc."updatedAt",
    COALESCE(wr."timeMs", 0)::int AS wr_time_ms,
    COALESCE(wr."userId", '')::text AS wr_user_id,
    wru."name" AS wr_user_name,
    wru."vrchatUsername" AS wr_user_vrc,
    wru."slug" AS wr_user_slug,
    wru."image" AS wr_user_image,
    COALESCE((
        SELECT COUNT(DISTINCT s."userId")::int
        FROM "time_trial_submission" s
        WHERE s."racecourseId" = rc."id" AND s."status" = 'APPROVED'
    ), 0)::int AS verified_runner_count,
    COALESCE((
        SELECT COUNT(*)::int
        FROM "time_trial_submission" s
        WHERE s."racecourseId" = rc."id" AND s."status" = 'APPROVED'
    ), 0)::int AS verified_run_count
FROM "racecourse" rc
LEFT JOIN LATERAL (
    SELECT s."timeMs", s."userId"
    FROM "time_trial_submission" s
    WHERE s."racecourseId" = rc."id" AND s."status" = 'APPROVED'
    ORDER BY s."timeMs" ASC, s."createdAt" ASC
    LIMIT 1
) wr ON TRUE
LEFT JOIN "user" wru ON wru."id" = wr."userId"
WHERE rc."slug" = $1 OR rc."id" = $1
LIMIT 1;

-- name: CountUserPendingForCourse :one
SELECT COUNT(*)::int AS count
FROM "time_trial_submission"
WHERE "userId" = $1 AND "racecourseId" = $2 AND "status" = 'PENDING';

-- name: GetUserLatestSubmissionTime :one
SELECT "createdAt"
FROM "time_trial_submission"
WHERE "userId" = $1
ORDER BY "createdAt" DESC
LIMIT 1;

-- name: CreateTimeTrialSubmission :one
INSERT INTO "time_trial_submission" (
    "id", "racecourseId", "userId", "timeMs",
    "evidenceUrl", "evidenceImageUrl", "notes", "status",
    "createdAt", "updatedAt"
)
VALUES (
    $1, $2, $3, $4,
    $5, $6, $7, 'PENDING',
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
)
RETURNING *;

-- name: GetSubmissionByID :one
SELECT * FROM "time_trial_submission" WHERE "id" = $1;

-- name: DeletePendingSubmissionByUser :execrows
DELETE FROM "time_trial_submission"
WHERE "id" = $1 AND "userId" = $2 AND "status" = 'PENDING';

-- name: ReviewTimeTrialSubmission :one
UPDATE "time_trial_submission"
SET
    "status" = $2,
    "reviewedBy" = $3,
    "reviewedAt" = CURRENT_TIMESTAMP,
    "reviewNote" = $4,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = $1
RETURNING *;

-- name: ListMySubmissions :many
SELECT
    s."id",
    s."racecourseId",
    rc."name" AS racecourse_name,
    rc."slug" AS racecourse_slug,
    rc."distanceMeters" AS racecourse_distance_meters,
    rc."trackType" AS racecourse_track_type,
    s."userId",
    s."timeMs",
    s."evidenceUrl",
    s."evidenceImageUrl",
    s."notes",
    s."status",
    s."reviewedBy",
    s."reviewedAt",
    s."reviewNote",
    s."createdAt",
    s."updatedAt",
    rv."name" AS reviewer_name,
    rv."vrchatUsername" AS reviewer_vrc,
    rv."slug" AS reviewer_slug
FROM "time_trial_submission" s
JOIN "racecourse" rc ON rc."id" = s."racecourseId"
LEFT JOIN "user" rv ON rv."id" = s."reviewedBy"
WHERE s."userId" = $1
ORDER BY s."createdAt" DESC
LIMIT 100;

-- name: ListAdminSubmissionQueue :many
SELECT
    s."id",
    s."racecourseId",
    rc."name" AS racecourse_name,
    rc."slug" AS racecourse_slug,
    rc."distanceMeters" AS racecourse_distance_meters,
    rc."trackType" AS racecourse_track_type,
    s."userId",
    u."name" AS user_name,
    u."vrchatUsername" AS user_vrc,
    u."slug" AS user_slug,
    u."image" AS user_image,
    COALESCE(u."siteRole"::text, 'USER')::text AS user_site_role,
    s."timeMs",
    s."evidenceUrl",
    s."evidenceImageUrl",
    s."notes",
    s."status",
    s."reviewedBy",
    s."reviewedAt",
    s."reviewNote",
    s."createdAt",
    s."updatedAt",
    rv."name" AS reviewer_name,
    rv."vrchatUsername" AS reviewer_vrc,
    rv."slug" AS reviewer_slug,
    COALESCE((
        SELECT MIN(a."timeMs")
        FROM "time_trial_submission" a
        WHERE a."racecourseId" = s."racecourseId" AND a."status" = 'APPROVED'
    ), 0)::int AS current_wr_ms,
    COALESCE((
        SELECT MIN(p."timeMs")
        FROM "time_trial_submission" p
        WHERE p."racecourseId" = s."racecourseId" AND p."userId" = s."userId" AND p."status" = 'APPROVED'
    ), 0)::int AS user_pb_ms
FROM "time_trial_submission" s
JOIN "racecourse" rc ON rc."id" = s."racecourseId"
JOIN "user" u ON u."id" = s."userId"
LEFT JOIN "user" rv ON rv."id" = s."reviewedBy"
WHERE (sqlc.arg(status)::text = '' OR s."status" = sqlc.arg(status)::text)
  AND (sqlc.arg(racecourse_id)::text = '' OR s."racecourseId" = sqlc.arg(racecourse_id)::text)
  AND (
    sqlc.arg(search)::text = ''
    OR u."name" ILIKE '%' || sqlc.arg(search)::text || '%'
    OR COALESCE(u."vrchatUsername", '') ILIKE '%' || sqlc.arg(search)::text || '%'
    OR COALESCE(u."slug", '') ILIKE '%' || sqlc.arg(search)::text || '%'
    OR rc."name" ILIKE '%' || sqlc.arg(search)::text || '%'
  )
ORDER BY
    CASE WHEN sqlc.arg(racecourse_id)::text != '' AND s."status" = 'APPROVED' THEN s."timeMs" END ASC,
    CASE WHEN s."status" = 'PENDING' THEN s."createdAt" END ASC,
    s."updatedAt" DESC
LIMIT $1 OFFSET $2;

-- name: CountPendingSubmissions :one
SELECT COUNT(*)::int AS count
FROM "time_trial_submission"
WHERE "status" = 'PENDING';

-- name: ListCourseLeaderboard :many
WITH best_per_user AS (
    SELECT DISTINCT ON (s."userId")
        s."id",
        s."racecourseId",
        s."userId",
        s."timeMs",
        s."evidenceUrl",
        s."evidenceImageUrl",
        s."notes",
        s."reviewedBy",
        s."reviewedAt",
        s."createdAt"
    FROM "time_trial_submission" s
    WHERE s."racecourseId" = $1 AND s."status" = 'APPROVED'
    ORDER BY s."userId", s."timeMs" ASC, s."createdAt" ASC
)
SELECT
    b."id",
    b."racecourseId",
    b."userId",
    b."timeMs",
    b."evidenceUrl",
    b."evidenceImageUrl",
    b."notes",
    b."reviewedBy",
    b."reviewedAt",
    b."createdAt",
    u."name" AS user_name,
    u."vrchatUsername" AS user_vrc,
    u."slug" AS user_slug,
    u."image" AS user_image,
    COALESCE(u."siteRole"::text, 'USER')::text AS user_site_role,
    rv."name" AS reviewer_name,
    rv."vrchatUsername" AS reviewer_vrc,
    rv."slug" AS reviewer_slug
FROM best_per_user b
JOIN "user" u ON u."id" = b."userId"
LEFT JOIN "user" rv ON rv."id" = b."reviewedBy"
ORDER BY b."timeMs" ASC, b."createdAt" ASC
LIMIT $2 OFFSET $3;

-- name: CountCourseLeaderboardRunners :one
SELECT COUNT(DISTINCT "userId")::int AS count
FROM "time_trial_submission"
WHERE "racecourseId" = $1 AND "status" = 'APPROVED';

-- name: GetCourseBestTimeMs :one
SELECT COALESCE(MIN("timeMs"), 0)::int AS best_time_ms
FROM "time_trial_submission"
WHERE "racecourseId" = $1 AND "status" = 'APPROVED';

-- name: ListRecentVerifiedSubmissions :many
SELECT
    s."id",
    s."racecourseId",
    rc."name" AS racecourse_name,
    rc."slug" AS racecourse_slug,
    rc."distanceMeters" AS racecourse_distance_meters,
    rc."trackType" AS racecourse_track_type,
    s."userId",
    u."name" AS user_name,
    u."vrchatUsername" AS user_vrc,
    u."slug" AS user_slug,
    u."image" AS user_image,
    COALESCE(u."siteRole"::text, 'USER')::text AS user_site_role,
    s."timeMs",
    s."evidenceUrl",
    s."evidenceImageUrl",
    s."notes",
    s."reviewedBy",
    s."reviewedAt",
    s."createdAt",
    rv."name" AS reviewer_name,
    rv."vrchatUsername" AS reviewer_vrc,
    rv."slug" AS reviewer_slug
FROM "time_trial_submission" s
JOIN "racecourse" rc ON rc."id" = s."racecourseId"
JOIN "user" u ON u."id" = s."userId"
LEFT JOIN "user" rv ON rv."id" = s."reviewedBy"
WHERE s."status" = 'APPROVED' AND rc."isActive" = TRUE
ORDER BY COALESCE(s."reviewedAt", s."updatedAt") DESC, s."createdAt" DESC
LIMIT $1;
