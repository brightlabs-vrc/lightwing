import React, { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { PixelBadge, PixelCard, PixelStack } from '@pxlkit/ui-kit'
import { MarkdownView } from './MarkdownView'
import { UserLink } from './UserLink'
import { StaffIcon, isSiteStaffRole } from './StaffBadge'
import { formatLocalDateTime } from '../lib/datetime'

export function isNewsletterEditedPostPublish(
  editedAt?: string | null,
  publishedAt?: string | null,
): boolean {
  if (!editedAt || !editedAt.trim()) return false
  const editedMs = Date.parse(editedAt)
  if (Number.isNaN(editedMs)) return false
  if (!publishedAt || !publishedAt.trim()) return true
  const pubMs = Date.parse(publishedAt)
  if (Number.isNaN(pubMs)) return true
  return editedMs > pubMs
}

export interface NewsletterArticleViewProps {
  title: string
  summary?: string | null
  thumbnailUrl?: string | null
  content: string
  status?: string
  ownerType?: string
  organizationId: string
  organizationName: string
  organizationSlug: string
  organizationLogo?: string | null
  authorId?: string
  authorName: string
  authorSlug?: string | null
  authorImage?: string | null
  authorSiteRole?: string | null
  publishedAt?: string | null
  editedAt?: string | null
  editedByUserId?: string | null
  editedByName?: string | null
  editedBySlug?: string | null
  editedBySiteRole?: string | null
  createdAt?: string | null
  isPreview?: boolean
}

export const NewsletterArticleView: React.FC<NewsletterArticleViewProps> = ({
  title,
  summary,
  thumbnailUrl,
  content,
  status = 'PUBLISHED',
  ownerType,
  organizationId,
  organizationName,
  organizationSlug,
  organizationLogo,
  authorId,
  authorName,
  authorSlug,
  authorImage,
  authorSiteRole,
  publishedAt,
  editedAt,
  editedByUserId,
  editedByName,
  editedBySlug,
  editedBySiteRole,
  createdAt,
  isPreview = false,
}) => {
  const displayDate = publishedAt || createdAt
  const cleanThumb = thumbnailUrl?.trim()
  const isTeamPublisher = ownerType === 'TEAM'
  const showEditedIndicator = isNewsletterEditedPostPublish(editedAt, publishedAt)
  const editedByDifferentUser = Boolean(
    editedByName && editedByUserId && authorId && editedByUserId !== authorId,
  )

  const [thumbFailed, setThumbFailed] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)

  useEffect(() => {
    setThumbFailed(false)
  }, [cleanThumb])

  useEffect(() => {
    setLogoFailed(false)
  }, [organizationLogo])

  return (
    <PixelCard className="bg-retro-surface border-2 border-retro-border-strong overflow-hidden">
      {cleanThumb && !thumbFailed && (
        <div className="-mx-4 -mt-4 mb-5 border-b-2 border-retro-border-strong bg-retro-bg">
          <img
            src={cleanThumb}
            alt={title || 'Newsletter thumbnail'}
            className="w-full max-h-80 object-cover"
            onError={() => setThumbFailed(true)}
          />
        </div>
      )}

      <PixelStack gap={4}>
        {/* Org/Team + Status + Date Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {organizationLogo && !logoFailed ? (
              <img
                src={organizationLogo}
                alt={organizationName}
                onError={() => setLogoFailed(true)}
                className="w-7 h-7 rounded border border-retro-border object-cover bg-retro-bg shrink-0"
              />
            ) : (
              <div className="w-7 h-7 rounded border border-retro-border bg-retro-primary/20 text-retro-primary font-pixel text-[10px] font-bold flex items-center justify-center shrink-0">
                {organizationName.slice(0, 2).toUpperCase()}
              </div>
            )}
            {isPreview ? (
              <span className="font-pixel text-xs text-retro-cyan font-bold truncate">
                {organizationName}
              </span>
            ) : (
              <Link
                to="/t/$team"
                params={{ team: organizationSlug || organizationId }}
                className="font-pixel text-xs text-retro-cyan hover:text-retro-primary font-bold truncate"
              >
                {organizationName}
              </Link>
            )}
            {ownerType && (
              <PixelBadge tone={isTeamPublisher ? 'cyan' : 'purple'}>
                {isTeamPublisher ? 'TEAM' : 'ORG'}
              </PixelBadge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status !== 'PUBLISHED' && (
              <PixelBadge tone="gold">{status}</PixelBadge>
            )}
            {displayDate && (
              <span className="font-sans text-xs text-retro-muted">
                {formatLocalDateTime(displayDate)}
              </span>
            )}
          </div>
        </div>

        {/* Title & Summary */}
        <div>
          <h1 className="font-pixel text-xl sm:text-2xl text-retro-text font-bold leading-snug">
            {title.trim() || 'Untitled Newsletter'}
          </h1>
          {summary && summary.trim() && (
            <p className="mt-2 font-sans text-sm text-retro-muted leading-relaxed">
              {summary}
            </p>
          )}
        </div>

        {/* Author & Edit Attribution */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-retro-border">
          <div className="flex items-center gap-2 flex-wrap">
            <img
              src={authorImage || '/fallback_avatar.jpg'}
              alt={authorName}
              onError={(e) => {
                e.currentTarget.src = '/fallback_avatar.jpg'
              }}
              className="w-6 h-6 rounded-full object-cover border border-retro-border"
            />
            <span className="font-sans text-xs text-retro-muted">By</span>
            {isPreview || !authorId ? (
              <span className="inline-flex items-center gap-1.5 font-sans text-xs font-semibold text-retro-text">
                <span>{authorName}</span>
                {isSiteStaffRole(authorSiteRole) && <StaffIcon size={13} />}
              </span>
            ) : (
              <UserLink
                userId={authorId}
                name={authorName}
                slug={authorSlug}
                siteRole={authorSiteRole}
                className="font-sans text-xs font-semibold text-retro-text hover:text-retro-primary"
              />
            )}
          </div>

          {showEditedIndicator && editedAt && (
            <div className="font-sans text-xs text-retro-muted flex items-center gap-1.5 flex-wrap">
              <span>Edited {formatLocalDateTime(editedAt)}</span>
              {editedByDifferentUser && editedByName && (
                <>
                  <span>by</span>
                  {isPreview || !editedByUserId ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-retro-text">
                      <span>{editedByName}</span>
                      {isSiteStaffRole(editedBySiteRole) && <StaffIcon size={13} />}
                    </span>
                  ) : (
                    <UserLink
                      userId={editedByUserId}
                      name={editedByName}
                      slug={editedBySlug}
                      siteRole={editedBySiteRole}
                      className="font-semibold text-retro-text hover:text-retro-primary"
                    />
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Markdown Body */}
        <div className="pt-1">
          <MarkdownView
            content={content}
            fallbackText={
              isPreview
                ? 'Start writing Markdown in the editor to see your newsletter preview here.'
                : 'No content available for this newsletter.'
            }
          />
        </div>
      </PixelStack>
    </PixelCard>
  )
}
