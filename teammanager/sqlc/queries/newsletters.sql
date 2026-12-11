-- Organization & Team Newsletters

-- name: CreateNewsletter :one
INSERT INTO "organization_newsletter" (
    id, "organizationId", "teamId", "authorId", title, slug, summary, "thumbnailUrl", content, status, "publishedAt", "createdAt", "updatedAt"
)
VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
)
RETURNING id;

-- name: GetNewsletterByID :one
SELECT
    n.id, n."organizationId", n."teamId", n."authorId", n.title, n.slug, n.summary, n."thumbnailUrl",
    n.content, n.status, n."publishedAt", n."editedAt", n."editedByUserId", n."createdAt", n."updatedAt",
    COALESCE(o.id, t.id, '')::text AS owner_id,
    COALESCE(o.name, t.name, '')::text AS owner_name,
    COALESCE(o.slug, t.slug, '')::text AS owner_slug,
    COALESCE(o.logo, t.logo) AS owner_logo,
    (CASE WHEN n."teamId" IS NOT NULL THEN 'TEAM' ELSE 'ORGANIZATION' END)::text AS owner_type,
    u.name AS author_name, u."vrchatUsername" AS author_vrc, u.slug AS author_slug, u.image AS author_image,
    eu.name AS editor_name, eu."vrchatUsername" AS editor_vrc, eu.slug AS editor_slug
FROM "organization_newsletter" n
LEFT JOIN "organization" o ON o.id = n."organizationId"
LEFT JOIN "team" t ON t.id = n."teamId"
JOIN "user" u ON u.id = n."authorId"
LEFT JOIN "user" eu ON eu.id = n."editedByUserId"
WHERE n.id = $1;

-- name: GetPublishedNewsletterByIDOrSlug :one
SELECT
    n.id, n."organizationId", n."teamId", n."authorId", n.title, n.slug, n.summary, n."thumbnailUrl",
    n.content, n.status, n."publishedAt", n."editedAt", n."editedByUserId", n."createdAt", n."updatedAt",
    COALESCE(o.id, t.id, '')::text AS owner_id,
    COALESCE(o.name, t.name, '')::text AS owner_name,
    COALESCE(o.slug, t.slug, '')::text AS owner_slug,
    COALESCE(o.logo, t.logo) AS owner_logo,
    (CASE WHEN n."teamId" IS NOT NULL THEN 'TEAM' ELSE 'ORGANIZATION' END)::text AS owner_type,
    u.name AS author_name, u."vrchatUsername" AS author_vrc, u.slug AS author_slug, u.image AS author_image,
    eu.name AS editor_name, eu."vrchatUsername" AS editor_vrc, eu.slug AS editor_slug
FROM "organization_newsletter" n
LEFT JOIN "organization" o ON o.id = n."organizationId"
LEFT JOIN "team" t ON t.id = n."teamId"
JOIN "user" u ON u.id = n."authorId"
LEFT JOIN "user" eu ON eu.id = n."editedByUserId"
WHERE n.status = 'PUBLISHED' AND (n.id = $1 OR n.slug = $1)
LIMIT 1;

-- name: NewsletterSlugExistsForOwner :one
SELECT id FROM "organization_newsletter"
WHERE (
    (sqlc.arg('owner_type')::text = 'ORGANIZATION' AND "organizationId" = sqlc.arg('owner_id')::text)
    OR (sqlc.arg('owner_type')::text = 'TEAM' AND "teamId" = sqlc.arg('owner_id')::text)
)
AND slug = sqlc.arg('slug')::text
AND id != sqlc.arg('exclude_id')::text
LIMIT 1;

-- name: UpdateNewsletter :exec
UPDATE "organization_newsletter"
SET
    title = sqlc.arg('title'),
    slug = sqlc.arg('slug'),
    summary = sqlc.narg('summary'),
    "thumbnailUrl" = sqlc.narg('thumbnail_url'),
    content = sqlc.arg('content'),
    status = sqlc.arg('status'),
    "publishedAt" = sqlc.narg('published_at'),
    "editedAt" = sqlc.narg('edited_at'),
    "editedByUserId" = sqlc.narg('edited_by_user_id'),
    "updatedAt" = CURRENT_TIMESTAMP
WHERE id = sqlc.arg('id');

-- name: DeleteNewsletter :exec
DELETE FROM "organization_newsletter" WHERE id = $1;

-- name: ListPublishedNewsletters :many
SELECT
    n.id, n."organizationId", n."teamId", n."authorId", n.title, n.slug, n.summary, n."thumbnailUrl",
    n.content, n.status, n."publishedAt", n."editedAt", n."editedByUserId", n."createdAt", n."updatedAt",
    COALESCE(o.id, t.id, '')::text AS owner_id,
    COALESCE(o.name, t.name, '')::text AS owner_name,
    COALESCE(o.slug, t.slug, '')::text AS owner_slug,
    COALESCE(o.logo, t.logo) AS owner_logo,
    (CASE WHEN n."teamId" IS NOT NULL THEN 'TEAM' ELSE 'ORGANIZATION' END)::text AS owner_type,
    u.name AS author_name, u."vrchatUsername" AS author_vrc, u.slug AS author_slug, u.image AS author_image,
    eu.name AS editor_name, eu."vrchatUsername" AS editor_vrc, eu.slug AS editor_slug
FROM "organization_newsletter" n
LEFT JOIN "organization" o ON o.id = n."organizationId"
LEFT JOIN "team" t ON t.id = n."teamId"
JOIN "user" u ON u.id = n."authorId"
LEFT JOIN "user" eu ON eu.id = n."editedByUserId"
WHERE n.status = 'PUBLISHED'
  AND (
    sqlc.arg('organization_id')::text = ''
    OR n."organizationId" = sqlc.arg('organization_id')::text
    OR n."teamId" = sqlc.arg('organization_id')::text
  )
  AND (
    sqlc.arg('search')::text = ''
    OR n.title ILIKE '%' || sqlc.arg('search')::text || '%'
    OR COALESCE(n.summary, '') ILIKE '%' || sqlc.arg('search')::text || '%'
    OR COALESCE(o.name, t.name, '') ILIKE '%' || sqlc.arg('search')::text || '%'
  )
ORDER BY COALESCE(n."publishedAt", n."createdAt") DESC, n."createdAt" DESC
LIMIT sqlc.arg('limit_val')::int OFFSET sqlc.arg('offset_val')::int;

-- name: CountPublishedNewsletters :one
SELECT COUNT(*)
FROM "organization_newsletter" n
LEFT JOIN "organization" o ON o.id = n."organizationId"
LEFT JOIN "team" t ON t.id = n."teamId"
WHERE n.status = 'PUBLISHED'
  AND (
    sqlc.arg('organization_id')::text = ''
    OR n."organizationId" = sqlc.arg('organization_id')::text
    OR n."teamId" = sqlc.arg('organization_id')::text
  )
  AND (
    sqlc.arg('search')::text = ''
    OR n.title ILIKE '%' || sqlc.arg('search')::text || '%'
    OR COALESCE(n.summary, '') ILIKE '%' || sqlc.arg('search')::text || '%'
    OR COALESCE(o.name, t.name, '') ILIKE '%' || sqlc.arg('search')::text || '%'
  );

-- name: ListOrgNewsletters :many
SELECT
    n.id, n."organizationId", n."teamId", n."authorId", n.title, n.slug, n.summary, n."thumbnailUrl",
    n.content, n.status, n."publishedAt", n."editedAt", n."editedByUserId", n."createdAt", n."updatedAt",
    COALESCE(o.id, t.id, '')::text AS owner_id,
    COALESCE(o.name, t.name, '')::text AS owner_name,
    COALESCE(o.slug, t.slug, '')::text AS owner_slug,
    COALESCE(o.logo, t.logo) AS owner_logo,
    (CASE WHEN n."teamId" IS NOT NULL THEN 'TEAM' ELSE 'ORGANIZATION' END)::text AS owner_type,
    u.name AS author_name, u."vrchatUsername" AS author_vrc, u.slug AS author_slug, u.image AS author_image,
    eu.name AS editor_name, eu."vrchatUsername" AS editor_vrc, eu.slug AS editor_slug
FROM "organization_newsletter" n
LEFT JOIN "organization" o ON o.id = n."organizationId"
LEFT JOIN "team" t ON t.id = n."teamId"
JOIN "user" u ON u.id = n."authorId"
LEFT JOIN "user" eu ON eu.id = n."editedByUserId"
WHERE n."organizationId" = sqlc.arg('organization_id')::text
   OR n."teamId" = sqlc.arg('organization_id')::text
ORDER BY n."updatedAt" DESC, n."createdAt" DESC
LIMIT sqlc.arg('limit_val')::int OFFSET sqlc.arg('offset_val')::int;

-- name: CountOrgNewsletters :one
SELECT COUNT(*)
FROM "organization_newsletter"
WHERE "organizationId" = $1 OR "teamId" = $1;

-- name: ListAdminNewsletters :many
SELECT
    n.id, n."organizationId", n."teamId", n."authorId", n.title, n.slug, n.summary, n."thumbnailUrl",
    n.content, n.status, n."publishedAt", n."editedAt", n."editedByUserId", n."createdAt", n."updatedAt",
    COALESCE(o.id, t.id, '')::text AS owner_id,
    COALESCE(o.name, t.name, '')::text AS owner_name,
    COALESCE(o.slug, t.slug, '')::text AS owner_slug,
    COALESCE(o.logo, t.logo) AS owner_logo,
    (CASE WHEN n."teamId" IS NOT NULL THEN 'TEAM' ELSE 'ORGANIZATION' END)::text AS owner_type,
    u.name AS author_name, u."vrchatUsername" AS author_vrc, u.slug AS author_slug, u.image AS author_image,
    eu.name AS editor_name, eu."vrchatUsername" AS editor_vrc, eu.slug AS editor_slug
FROM "organization_newsletter" n
LEFT JOIN "organization" o ON o.id = n."organizationId"
LEFT JOIN "team" t ON t.id = n."teamId"
JOIN "user" u ON u.id = n."authorId"
LEFT JOIN "user" eu ON eu.id = n."editedByUserId"
WHERE (sqlc.arg('status')::text = '' OR n.status = sqlc.arg('status')::text)
  AND (
    sqlc.arg('owner_type')::text = ''
    OR (sqlc.arg('owner_type')::text = 'TEAM' AND n."teamId" IS NOT NULL)
    OR (sqlc.arg('owner_type')::text = 'ORGANIZATION' AND n."organizationId" IS NOT NULL)
  )
  AND (
    sqlc.arg('owner_id')::text = ''
    OR n."organizationId" = sqlc.arg('owner_id')::text
    OR n."teamId" = sqlc.arg('owner_id')::text
  )
  AND (
    sqlc.arg('search')::text = ''
    OR n.title ILIKE '%' || sqlc.arg('search')::text || '%'
    OR COALESCE(n.summary, '') ILIKE '%' || sqlc.arg('search')::text || '%'
    OR COALESCE(o.name, t.name, '') ILIKE '%' || sqlc.arg('search')::text || '%'
    OR u.name ILIKE '%' || sqlc.arg('search')::text || '%'
    OR COALESCE(u."vrchatUsername", '') ILIKE '%' || sqlc.arg('search')::text || '%'
  )
ORDER BY n."updatedAt" DESC, n."createdAt" DESC
LIMIT sqlc.arg('limit_val')::int OFFSET sqlc.arg('offset_val')::int;

-- name: CountAdminNewsletters :one
SELECT COUNT(*)
FROM "organization_newsletter" n
LEFT JOIN "organization" o ON o.id = n."organizationId"
LEFT JOIN "team" t ON t.id = n."teamId"
JOIN "user" u ON u.id = n."authorId"
WHERE (sqlc.arg('status')::text = '' OR n.status = sqlc.arg('status')::text)
  AND (
    sqlc.arg('owner_type')::text = ''
    OR (sqlc.arg('owner_type')::text = 'TEAM' AND n."teamId" IS NOT NULL)
    OR (sqlc.arg('owner_type')::text = 'ORGANIZATION' AND n."organizationId" IS NOT NULL)
  )
  AND (
    sqlc.arg('owner_id')::text = ''
    OR n."organizationId" = sqlc.arg('owner_id')::text
    OR n."teamId" = sqlc.arg('owner_id')::text
  )
  AND (
    sqlc.arg('search')::text = ''
    OR n.title ILIKE '%' || sqlc.arg('search')::text || '%'
    OR COALESCE(n.summary, '') ILIKE '%' || sqlc.arg('search')::text || '%'
    OR COALESCE(o.name, t.name, '') ILIKE '%' || sqlc.arg('search')::text || '%'
    OR u.name ILIKE '%' || sqlc.arg('search')::text || '%'
    OR COALESCE(u."vrchatUsername", '') ILIKE '%' || sqlc.arg('search')::text || '%'
  );

-- name: MigrateTeamNewslettersToOrg :exec
UPDATE "organization_newsletter"
SET
    "organizationId" = sqlc.arg('organization_id')::text,
    "teamId" = NULL
WHERE "teamId" = sqlc.arg('team_id')::text;
