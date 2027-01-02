import { usePageHead } from '../../hooks/usePageHead'
import { buildSeoMeta } from '../../lib/seo'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { listPublicEvents } from '../../lib/public-api'
import { Pagination } from '../../components/Pagination'
import { formatLocalDateTime } from '../../lib/datetime'
import {
  PixelContainer,
  PixelStack,
  PixelCard,
  PixelBadge,
  PixelSectionHeader,
  PixelButton,
  PixelEmptyState,
} from '@pxlkit/ui-kit'
import { PixelSkeletonList } from '../../components/LoadingSkeleton'
import { EventBanner } from '../../components/EventBanner'
import type { EventStatus, EventTag } from '../../types'

type EventsTab = 'ACTIVE' | 'CONCLUDED' | 'ALL'

interface EventsSearch {
  tab?: EventsTab
  q?: string
  page?: number
}

function stripMarkdown(text?: string | null): string {
  if (!text) return ''
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

const CLASS_TIER_LABELS: Record<string, string> = {
  PRE_OP: 'PRE-OP',
  OP: 'OP',
  G3: 'G3',
  G2: 'G2',
  G1: 'G1',
}

const SCORING_LABELS: Record<number, string> = {
  1: 'points-based',
  2: 'ladder-elo',
}

const STATUS_LABELS: Record<EventStatus, string> = {
  DRAFT: 'Draft',
  PENDING: 'Pending',
  ONGOING: 'Ongoing',
  CONCLUDED: 'Concluded',
  PENDING_DELETION: 'Pending Deletion',
}

const TAG_LABELS: Record<EventTag, string> = {
  OFFICIAL: 'Official',
  COMMUNITY: 'Community',
}

const STATUS_TONE: Record<EventStatus, 'neutral' | 'cyan' | 'green' | 'pink'> = {
  DRAFT: 'neutral',
  PENDING: 'cyan',
  ONGOING: 'green',
  CONCLUDED: 'pink',
  PENDING_DELETION: 'neutral',
}

const TAG_TONE: Record<EventTag, 'purple' | 'cyan'> = {
  OFFICIAL: 'purple',
  COMMUNITY: 'cyan',
}

export const Route = createFileRoute('/events/')({
  ssr: 'data-only',
  validateSearch: (search: Record<string, unknown>): EventsSearch => {
    const rawTab = typeof search.tab === 'string' ? search.tab.toUpperCase() : ''
    const tab: EventsTab | undefined =
      rawTab === 'ACTIVE' || rawTab === 'CONCLUDED' || rawTab === 'ALL'
        ? rawTab
        : undefined
    const q = typeof search.q === 'string' && search.q.length > 0 ? search.q : undefined
    const parsedPage = Number(search.page)
    const page = Number.isInteger(parsedPage) && parsedPage >= 2 ? parsedPage : undefined
    return {
      ...(tab ? { tab } : {}),
      ...(q ? { q } : {}),
      ...(page ? { page } : {}),
    }
  },
  head: () => ({
    meta: buildSeoMeta({
      title: 'Competitive Events',
      description: 'Explore competitive racing events on UmaKeiba.',
    }),
  }),
  component: EventsPage,
})

function EventsPage() {
  usePageHead({
    title: 'Competitive Events',
    description: 'Explore competitive racing events on UmaKeiba.',
  })

  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const [pageSize, setPageSize] = useState(10)

  const activeTab: EventsTab = search.tab ?? 'ACTIVE'
  const searchQuery = search.q ?? ''
  const page = search.page ?? 1

  const updateSearch = (patch: Partial<EventsSearch>) => {
    void navigate({
      search: (prev) => {
        const merged: EventsSearch = { ...prev, ...patch }
        const next: EventsSearch = {}
        if (merged.tab && merged.tab !== 'ACTIVE') {
          next.tab = merged.tab
        } else if (patch.tab === 'ACTIVE') {
          // Omit default tab from URL
        } else if (merged.tab) {
          next.tab = merged.tab
        }
        if (merged.q && merged.q.length > 0) {
          next.q = merged.q
        }
        if (merged.page && merged.page > 1) {
          next.page = merged.page
        }
        return next
      },
      replace: true,
    })
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['public-events'],
    queryFn: () => listPublicEvents(100, 0),
  })

  if (isLoading) {
    return (
      <PixelContainer maxWidth="full" padding="md" className="max-w-7xl mx-auto">
        <PixelSectionHeader
          title="COMPETITIVE EVENTS"
          titleTone="purple"
          size="lg"
        />
        <div className="mt-6">
          <PixelSkeletonList count={4} />
        </div>
      </PixelContainer>
    )
  }
  if (error) {
    return (
      <PixelContainer maxWidth="md" padding="md">
        <PixelEmptyState
          title="Error loading events"
          description="Something went wrong while fetching the event list."
          action={
            <PixelButton
              type="button"
              variant="solid"
              tone="purple"
              size="sm"
              onClick={() => void refetch()}
            >
              RETRY
            </PixelButton>
          }
        />
      </PixelContainer>
    )
  }

  // Exclude DRAFT and PENDING_DELETION
  const allEvents =
    data?.events.filter((event) => event.status !== 'DRAFT' && event.status !== 'PENDING_DELETION') || []

  const activeCount = allEvents.filter((e) => e.status === 'ONGOING' || e.status === 'PENDING').length
  const concludedCount = allEvents.filter((e) => e.status === 'CONCLUDED').length
  const allCount = allEvents.length

  // Apply tab filter
  const tabFiltered = allEvents.filter((e) => {
    if (activeTab === 'ACTIVE') {
      return e.status === 'ONGOING' || e.status === 'PENDING'
    }
    if (activeTab === 'CONCLUDED') {
      return e.status === 'CONCLUDED'
    }
    return true
  })

  // Apply search filter
  const searchTrimmed = searchQuery.trim().toLowerCase()
  const filteredEvents = tabFiltered.filter((e) => {
    if (!searchTrimmed) return true
    const nameMatch = e.name.toLowerCase().includes(searchTrimmed)
    const descMatch = e.description ? e.description.toLowerCase().includes(searchTrimmed) : false
    const ownerMatch = e.ownerName ? e.ownerName.toLowerCase().includes(searchTrimmed) : false
    return nameMatch || descMatch || ownerMatch
  })

  // Paginate
  const totalCount = filteredEvents.length
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginatedEvents = filteredEvents.slice((safePage - 1) * pageSize, safePage * pageSize)

  return (
    <PixelContainer maxWidth="full" padding="md" className="max-w-7xl mx-auto">
      <PixelSectionHeader
        title="COMPETITIVE EVENTS"
        titleTone="purple"
        size="lg"
        actions={
          <PixelBadge tone="neutral">{filteredEvents.length} EVENTS</PixelBadge>
        }
      />

      {/* Search & Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-6 mb-6">
        <div className="relative w-full sm:max-w-md">
          <input
            type="text"
            aria-label="Search events"
            placeholder="Search events by name, description, or organizer..."
            value={searchQuery}
            onChange={(e) => {
              updateSearch({ q: e.target.value, page: 1 })
            }}
            className="w-full pl-3.5 pr-9 py-2 bg-retro-bg border-2 border-retro-border rounded text-sm text-retro-text font-sans focus:outline-none focus:border-retro-primary text-left shadow-sm"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => updateSearch({ q: '', page: 1 })}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-retro-muted hover:text-retro-text text-sm leading-none px-1 cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PixelButton
            variant={activeTab === 'ACTIVE' ? 'solid' : 'ghost'}
            tone={activeTab === 'ACTIVE' ? 'purple' : 'neutral'}
            size="sm"
            onClick={() => updateSearch({ tab: 'ACTIVE', page: 1 })}
          >
            ACTIVE ({activeCount})
          </PixelButton>
          <PixelButton
            variant={activeTab === 'CONCLUDED' ? 'solid' : 'ghost'}
            tone={activeTab === 'CONCLUDED' ? 'purple' : 'neutral'}
            size="sm"
            onClick={() => updateSearch({ tab: 'CONCLUDED', page: 1 })}
          >
            CONCLUDED ({concludedCount})
          </PixelButton>
          <PixelButton
            variant={activeTab === 'ALL' ? 'solid' : 'ghost'}
            tone={activeTab === 'ALL' ? 'purple' : 'neutral'}
            size="sm"
            onClick={() => updateSearch({ tab: 'ALL', page: 1 })}
          >
            ALL ({allCount})
          </PixelButton>
        </div>
      </div>

      <PixelStack gap={6}>
        {paginatedEvents.length === 0 ? (
          <PixelEmptyState
            title="No events found"
            description="No events match your selected status tab or search criteria."
          />
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {paginatedEvents.map((event) => {
                const cleanDescription = stripMarkdown(event.description)
                return (
                  <Link
                    key={event.id}
                    to="/events/$eventId"
                    params={{ eventId: event.id }}
                    className="block h-full"
                  >
                    <PixelCard className="h-full flex flex-col hover:border-retro-primary transition-all duration-150 overflow-hidden">
                      <div className="-mx-4 -mt-4 mb-4 h-36 border-b-2 border-retro-border bg-retro-bg overflow-hidden shrink-0">
                        <EventBanner
                          id={event.id}
                          name={event.name}
                          bannerUrl={event.bannerUrl}
                          classRestriction={event.classRestriction}
                          tag={event.tag}
                          ownerName={event.ownerName}
                          ownerLogo={event.ownerLogo}
                          variant="card"
                        />
                      </div>
                      <PixelStack gap={4} className="flex-1 justify-between">
                        <PixelStack gap={3}>
                          <div className="flex items-start justify-between gap-3 flex-wrap">
                            <h2 className="text-lg font-pixel tracking-wide text-retro-text leading-snug">
                              {event.name}
                            </h2>
                            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                              <PixelBadge tone={TAG_TONE[(event.tag as EventTag) || 'COMMUNITY']}>
                                {(TAG_LABELS[(event.tag as EventTag) || 'COMMUNITY']).toUpperCase()}
                              </PixelBadge>
                              <PixelBadge tone={STATUS_TONE[event.status as EventStatus] || 'neutral'}>
                                {(STATUS_LABELS[event.status as EventStatus] || event.status).toUpperCase()}
                              </PixelBadge>
                            </div>
                          </div>

                          <div className="space-y-1">
                            {event.ownerName && (
                              <div className="font-pixel text-[11px] text-retro-primary">
                                ORGANIZER: {event.ownerName.toUpperCase()}
                              </div>
                            )}
                            {event.scheduledAt && (
                              <div className="font-pixel text-[11px] text-retro-gold">
                                SCHEDULED: {formatLocalDateTime(event.scheduledAt)}
                              </div>
                            )}
                          </div>

                          {cleanDescription && (
                            <p className="text-sm text-retro-muted font-sans leading-relaxed line-clamp-2">
                              {cleanDescription}
                            </p>
                          )}
                        </PixelStack>

                        <PixelStack direction="row" gap={2} wrap>
                          {event.isTeamEvent && (
                            <PixelBadge tone="purple">TEAM EVENT</PixelBadge>
                          )}
                          {event.signupsLocked && (
                            <PixelBadge tone="pink">SIGNUPS LOCKED</PixelBadge>
                          )}
                          <PixelBadge tone="neutral">
                            SCORING: {SCORING_LABELS[event.scoringType]?.toUpperCase() || 'UNKNOWN'}
                          </PixelBadge>
                          <PixelBadge tone="neutral">
                            CLASS:{' '}
                            {event.classRestriction && event.classRestriction !== 'PRE_OP' && event.classRestriction !== 'OP'
                              ? CLASS_TIER_LABELS[event.classRestriction as any]
                              : 'OPEN'}
                          </PixelBadge>
                          {event.minRating != null && (
                            <PixelBadge tone="gold">
                              MIN RATING: {event.minRating}+
                            </PixelBadge>
                          )}
                          <PixelBadge tone="neutral">RACES: {event.raceCount}</PixelBadge>
                          <PixelBadge tone="neutral">MEMBERS: {event.memberCount}</PixelBadge>
                        </PixelStack>
                      </PixelStack>
                    </PixelCard>
                  </Link>
                )
              })}
            </div>

            <Pagination
              page={safePage}
              pageSize={pageSize}
              total={totalCount}
              onPageChange={(nextPage) => updateSearch({ page: nextPage })}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize)
                updateSearch({ page: 1 })
              }}
              variant="pixel"
            />
          </>
        )}
      </PixelStack>
    </PixelContainer>
  )
}
