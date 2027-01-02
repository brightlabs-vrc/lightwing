import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  PixelBadge,
  PixelButton,
  PixelCard,
  PixelContainer,
  PixelEmptyState,
  PixelSectionHeader,
  PixelStack,
} from '@pxlkit/ui-kit'
import { listPublicNewsletters } from '../../lib/public-api'
import { usePageHead } from '../../hooks/usePageHead'
import { buildSeoMeta } from '../../lib/seo'
import { formatLocalDateTime } from '../../lib/datetime'
import { OrgAvatar } from '../../components/OrgAvatar'
import { StaffIcon, isSiteStaffRole } from '../../components/StaffBadge'
import { Pagination } from '../../components/Pagination'
import { PixelSkeletonList } from '../../components/LoadingSkeleton'

type PublisherTypeFilter = 'ALL' | 'ORGANIZATION' | 'TEAM'

const VALID_TYPES = new Set<PublisherTypeFilter>(['ALL', 'ORGANIZATION', 'TEAM'])

export interface NewslettersFeedSearch {
  search?: string
  type?: PublisherTypeFilter
  page?: number
  pageSize?: number
}

export const Route = createFileRoute('/newsletters/')({
  ssr: 'data-only',
  validateSearch: (raw: Record<string, unknown>): NewslettersFeedSearch => {
    const out: NewslettersFeedSearch = {}
    if (typeof raw.search === 'string' && raw.search.length > 0) {
      out.search = raw.search
    }
    if (typeof raw.type === 'string' && VALID_TYPES.has(raw.type as PublisherTypeFilter) && raw.type !== 'ALL') {
      out.type = raw.type as PublisherTypeFilter
    }
    if (raw.page !== undefined) {
      const p = Number(raw.page)
      if (Number.isInteger(p) && p >= 1) out.page = p
    }
    if (raw.pageSize !== undefined) {
      const ps = Number(raw.pageSize)
      if (Number.isInteger(ps) && ps >= 1 && ps <= 100) out.pageSize = ps
    }
    return out
  },
  head: () => ({
    meta: buildSeoMeta({
      title: 'Community Newsletters',
      description: 'Read announcements, updates, and dispatches from organizations and teams on UmaKeiba.',
    }),
  }),
  component: NewslettersFeedPage,
})

function NewslettersFeedPage() {
  usePageHead({
    title: 'Community Newsletters',
    description: 'Read announcements, updates, and dispatches from organizations and teams on UmaKeiba.',
  })

  const urlSearch = Route.useSearch()
  const navigate = Route.useNavigate()

  const page = urlSearch.page ?? 1
  const pageSize = urlSearch.pageSize ?? 12
  const publisherType: PublisherTypeFilter = urlSearch.type ?? 'ALL'
  const urlQuery = urlSearch.search ?? ''

  const [searchInput, setSearchInput] = useState(urlQuery)
  const [brokenThumbs, setBrokenThumbs] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    setSearchInput(urlQuery)
  }, [urlQuery])

  const updateSearch = (patch: Partial<NewslettersFeedSearch>) => {
    void navigate({
      search: (prev) => {
        const next: NewslettersFeedSearch = { ...prev, ...patch }
        if (!next.search) delete next.search
        if (!next.type || next.type === 'ALL') delete next.type
        if (next.page === 1) delete next.page
        if (next.pageSize === 12) delete next.pageSize
        return next
      },
      replace: true,
    })
  }

  useEffect(() => {
    if (searchInput === urlQuery) return
    const timer = setTimeout(() => {
      updateSearch({ search: searchInput.trim() || undefined, page: 1 })
    }, 250)
    return () => clearTimeout(timer)
  }, [searchInput, urlQuery])

  const { data, isLoading, error } = useQuery({
    queryKey: ['public-newsletters', urlQuery, page, pageSize],
    queryFn: () =>
      listPublicNewsletters({
        OrganizationID: '',
        Search: urlQuery.trim(),
        Limit: pageSize,
        Offset: (page - 1) * pageSize,
      }),
  })

  const rawNewsletters = data?.newsletters ?? []
  const newsletters = useMemo(() => {
    if (publisherType === 'ALL') return rawNewsletters
    if (publisherType === 'TEAM') {
      return rawNewsletters.filter((nl) => nl.ownerType === 'TEAM')
    }
    return rawNewsletters.filter((nl) => nl.ownerType !== 'TEAM')
  }, [rawNewsletters, publisherType])

  const total = data?.total ?? 0
  const hasFilters = Boolean(searchInput.trim() || publisherType !== 'ALL')

  return (
    <PixelContainer maxWidth="full" padding="none" className="max-w-6xl mx-auto">
      <PixelStack gap={6}>
        <div className="flex flex-col gap-4">
          <PixelSectionHeader
            title="COMMUNITY NEWSLETTERS"
            titleTone="purple"
            size="lg"
          />

          <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <input
                  type="text"
                  placeholder="Search newsletters, orgs, or teams..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="w-full px-3 py-1.5 pr-8 bg-retro-bg border-2 border-retro-border rounded text-sm text-retro-text font-sans focus:outline-none focus:border-retro-primary"
                />
                {searchInput && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchInput('')
                      updateSearch({ search: undefined, page: 1 })
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-retro-muted hover:text-retro-text font-bold text-sm px-1 cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { key: 'ALL', label: 'ALL', tone: 'purple' as const },
                    { key: 'ORGANIZATION', label: 'ORGANIZATIONS', tone: 'purple' as const },
                    { key: 'TEAM', label: 'TEAMS', tone: 'cyan' as const },
                  ] as const
                ).map((pill) => (
                  <PixelButton
                    key={pill.key}
                    variant={publisherType === pill.key ? 'solid' : 'ghost'}
                    tone={publisherType === pill.key ? pill.tone : 'neutral'}
                    size="sm"
                    onClick={() => updateSearch({ type: pill.key, page: 1 })}
                  >
                    {pill.label}
                  </PixelButton>
                ))}
              </div>
            </div>
          </PixelCard>
        </div>

        {isLoading ? (
          <PixelSkeletonList count={4} />
        ) : error ? (
          <PixelEmptyState
            title="Unable to Load Newsletters"
            description={error instanceof Error ? error.message : 'An unexpected error occurred.'}
          />
        ) : newsletters.length === 0 ? (
          <PixelEmptyState
            title="No Newsletters Found"
            description={
              searchInput.trim()
                ? `No published newsletters matched "${searchInput}".`
                : publisherType !== 'ALL'
                  ? `No ${publisherType === 'TEAM' ? 'team' : 'organization'} newsletters found on this page.`
                  : 'Organizations and teams have not published any newsletters yet.'
            }
            action={
              hasFilters ? (
                <PixelButton
                  variant="outline"
                  tone="cyan"
                  size="sm"
                  onClick={() => {
                    setSearchInput('')
                    void navigate({ search: {}, replace: true })
                  }}
                >
                  RESET FILTERS
                </PixelButton>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {newsletters.map((nl) => {
                const showThumb = Boolean(nl.thumbnailUrl && !brokenThumbs.has(nl.id))
                return (
                  <Link
                    key={nl.id}
                    to="/newsletters/$newsletterId"
                    params={{ newsletterId: nl.id }}
                    className="block group"
                  >
                    <PixelCard className="h-full bg-retro-surface border-2 border-retro-border-strong group-hover:border-retro-primary transition-colors overflow-hidden flex flex-col">
                      {showThumb && (
                        <div className="-mx-4 -mt-4 mb-4 border-b-2 border-retro-border bg-retro-bg">
                          <img
                            src={nl.thumbnailUrl!}
                            alt={nl.title}
                            className="w-full h-44 object-cover"
                            onError={() => {
                              setBrokenThumbs((prev) => {
                                const next = new Set(prev)
                                next.add(nl.id)
                                return next
                              })
                            }}
                          />
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <OrgAvatar
                            name={nl.organizationName}
                            logo={nl.organizationLogo}
                            size="md"
                            className="group-hover:border-retro-primary transition-colors"
                          />
                          <span className="font-pixel text-[10px] text-retro-primary truncate">
                            {nl.organizationName}
                          </span>
                          {nl.ownerType === 'TEAM' && (
                            <PixelBadge tone="cyan">TEAM</PixelBadge>
                          )}
                        </div>
                        <span className="font-sans text-[11px] text-retro-muted shrink-0">
                          {nl.publishedAt
                            ? formatLocalDateTime(nl.publishedAt)
                            : formatLocalDateTime(nl.createdAt)}
                        </span>
                      </div>

                      <h2 className="font-pixel text-sm text-retro-text font-bold group-hover:text-retro-primary transition-colors line-clamp-2">
                        {nl.title}
                      </h2>

                      {nl.summary && (
                        <p className="font-sans text-xs text-retro-muted mt-2 line-clamp-3 flex-1">
                          {nl.summary}
                        </p>
                      )}

                      <div className="mt-4 pt-3 border-t border-retro-border flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          <span className="font-sans text-xs text-retro-muted truncate">
                            By {nl.authorName}
                          </span>
                          {isSiteStaffRole(nl.authorSiteRole) && <StaffIcon size={13} />}
                        </div>
                        <span className="font-pixel text-[10px] text-retro-primary shrink-0">
                          READ MORE →
                        </span>
                      </div>
                    </PixelCard>
                  </Link>
                )
              })}
            </div>

            <Pagination
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={(nextPage) => updateSearch({ page: nextPage })}
              onPageSizeChange={(next) => updateSearch({ pageSize: next, page: 1 })}
              variant="pixel"
            />
          </>
        )}
      </PixelStack>
    </PixelContainer>
  )
}
