import { useEffect, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  PixelBadge,
  PixelButton,
  PixelCard,
  PixelContainer,
  PixelEmptyState,
  PixelSectionHeader,
  PixelStack,
} from '@pxlkit/ui-kit'
import {
  getLeaderboard,
  type LeaderboardEntry,
  type LeaderboardResponse,
} from '../../lib/public-api'
import { Pagination } from '../../components/Pagination'
import { RankBadge } from '../../components/RankBadge'
import { StaffIcon, isSiteStaffRole } from '../../components/StaffBadge'
import { PixelSkeletonTable } from '../../components/LoadingSkeleton'
import { LeaderboardSubNav } from '../../components/LeaderboardSubNav'
import { usePageHead } from '../../hooks/usePageHead'
import { buildSeoMeta } from '../../lib/seo'

type IndividualSortBy = 'points' | 'rating' | 'avgPosition' | 'avgPointsPerSeason'

const VALID_SORT_BY = new Set<IndividualSortBy>([
  'points',
  'rating',
  'avgPosition',
  'avgPointsPerSeason',
])

const VALID_TIERS = new Set(['', 'G1', 'G2', 'G3'])

export interface IndividualLeaderboardSearch {
  year?: number
  sortBy?: IndividualSortBy
  search?: string
  tier?: string
  page?: number
  pageSize?: number
}

export const Route = createFileRoute('/leaderboard/individual')({
  ssr: 'data-only',
  validateSearch: (raw: Record<string, unknown>): IndividualLeaderboardSearch => {
    const out: IndividualLeaderboardSearch = {}
    if (raw.year !== undefined && raw.year !== '') {
      const y = Number(raw.year)
      if (Number.isInteger(y) && y >= 0) out.year = y
    }
    if (typeof raw.sortBy === 'string' && VALID_SORT_BY.has(raw.sortBy as IndividualSortBy)) {
      out.sortBy = raw.sortBy as IndividualSortBy
    }
    if (typeof raw.search === 'string' && raw.search.length > 0) {
      out.search = raw.search
    }
    if (typeof raw.tier === 'string' && VALID_TIERS.has(raw.tier) && raw.tier.length > 0) {
      out.tier = raw.tier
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
      title: 'Individual Standings — Leaderboard',
      description: 'Global individual standings, Glicko-2 ratings, and season averages on UmaKeiba.',
    }),
  }),
  component: IndividualLeaderboardPage,
})

function IndividualLeaderboardPage() {
  usePageHead({
    title: 'Individual Standings — Leaderboard',
    description: 'Global individual standings, Glicko-2 ratings, and season averages on UmaKeiba.',
  })

  const currentYear = new Date().getUTCFullYear()
  const urlSearch = Route.useSearch()
  const navigate = Route.useNavigate()

  const sortBy: IndividualSortBy = urlSearch.sortBy ?? 'points'
  const classTier = urlSearch.tier ?? ''
  const year = urlSearch.year ?? currentYear
  const page = urlSearch.page ?? 1
  const pageSize = urlSearch.pageSize ?? 25
  const urlSearchQuery = urlSearch.search ?? ''

  const [searchInput, setSearchInput] = useState(urlSearchQuery)
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<LeaderboardResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setSearchInput(urlSearchQuery)
  }, [urlSearchQuery])

  const updateSearch = (patch: Partial<IndividualLeaderboardSearch>) => {
    void navigate({
      search: (prev) => {
        const next: IndividualLeaderboardSearch = { ...prev, ...patch }
        if (!next.search) delete next.search
        if (!next.tier) delete next.tier
        if (next.page === 1) delete next.page
        if (next.pageSize === 25) delete next.pageSize
        if (next.sortBy === 'points') delete next.sortBy
        return next
      },
      replace: true,
    })
  }

  useEffect(() => {
    if (searchInput === urlSearchQuery) return
    const timer = setTimeout(() => {
      updateSearch({ search: searchInput.trim() || undefined, page: 1 })
    }, 200)
    return () => clearTimeout(timer)
  }, [searchInput, urlSearchQuery])

  useEffect(() => {
    let active = true
    const fetchBoard = async () => {
      try {
        setLoading(true)
        setError(null)
        const res = await getLeaderboard({
          SortBy: sortBy,
          Search: urlSearchQuery.trim() || undefined,
          ClassTier: classTier || undefined,
          Limit: pageSize,
          Offset: (page - 1) * pageSize,
          Year: year,
          AllTime: year === 0,
        })
        if (active) setData(res)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load leaderboard')
      } finally {
        if (active) setLoading(false)
      }
    }
    void fetchBoard()
    return () => {
      active = false
    }
  }, [sortBy, urlSearchQuery, classTier, year, page, pageSize])

  const entries = data?.entries ?? []
  const total = data?.total ?? 0
  const calculatedAt = data?.calculatedAt
  const availableYears =
    data?.availableYears && data.availableYears.length > 0 ? data.availableYears : [currentYear]

  const hasActiveFilters =
    searchInput.trim().length > 0 || classTier !== '' || year !== currentYear || sortBy !== 'points'

  const resetFilters = () => {
    setSearchInput('')
    void navigate({ search: {}, replace: true })
  }

  const activeTh = (col: IndividualSortBy) =>
    sortBy === col ? 'bg-retro-gold/10 text-retro-gold' : ''
  const activeTd = (col: IndividualSortBy) =>
    sortBy === col ? 'bg-retro-gold/5' : ''

  return (
    <PixelContainer maxWidth="full" padding="none" className="max-w-6xl mx-auto">
      <LeaderboardSubNav active="individual" year={year} />

      <PixelSectionHeader
        title="INDIVIDUAL STANDINGS"
        titleTone="purple"
        size="lg"
      />
      <p className="font-sans text-xs sm:text-sm text-retro-muted mt-1">
        Global individual points, Glicko-2 ratings, and seasonal race averages.
      </p>

      {/* Filter Bar */}
      <PixelCard className="mt-5 mb-6 bg-retro-surface border-2 border-retro-border-strong">
        <PixelStack direction="row" gap={4} align="center" justify="between" wrap>
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <div className="relative w-full sm:w-64">
              <input
                type="text"
                placeholder="Search participant or @username..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="px-3 py-1.5 pr-8 bg-retro-bg border-2 border-retro-border rounded text-sm text-retro-text font-sans focus:outline-none focus:border-retro-primary w-full"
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

            <select
              aria-label="Class Tier"
              value={classTier}
              onChange={(e) => updateSearch({ tier: e.target.value || undefined, page: 1 })}
              className="px-3 py-1.5 bg-retro-bg border-2 border-retro-border rounded text-sm text-retro-text font-sans focus:outline-none focus:border-retro-primary flex-1 sm:flex-initial"
            >
              <option value="">All Class Tiers</option>
              <option value="G1">G1</option>
              <option value="G2">G2</option>
              <option value="G3">G3</option>
            </select>

            <select
              aria-label="Season Year"
              value={year}
              onChange={(e) => updateSearch({ year: Number(e.target.value), page: 1 })}
              className="px-3 py-1.5 bg-retro-bg border-2 border-retro-border rounded text-sm text-retro-text font-sans focus:outline-none focus:border-retro-primary flex-1 sm:flex-initial"
            >
              <option value={0}>All-Time</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y} Season
                </option>
              ))}
            </select>
          </div>

          <PixelStack direction="row" gap={2} align="center" wrap>
            <span className="font-pixel text-xs text-retro-muted uppercase">SORT BY:</span>
            <PixelButton
              variant={sortBy === 'points' ? 'solid' : 'ghost'}
              tone={sortBy === 'points' ? 'gold' : 'neutral'}
              size="sm"
              onClick={() => updateSearch({ sortBy: 'points', page: 1 })}
            >
              TOTAL POINTS
            </PixelButton>
            <PixelButton
              variant={sortBy === 'rating' ? 'solid' : 'ghost'}
              tone={sortBy === 'rating' ? 'gold' : 'neutral'}
              size="sm"
              onClick={() => updateSearch({ sortBy: 'rating', page: 1 })}
            >
              RATING
            </PixelButton>
            <PixelButton
              variant={sortBy === 'avgPosition' ? 'solid' : 'ghost'}
              tone={sortBy === 'avgPosition' ? 'gold' : 'neutral'}
              size="sm"
              onClick={() => updateSearch({ sortBy: 'avgPosition', page: 1 })}
            >
              AVG POSITION
            </PixelButton>
            <PixelButton
              variant={sortBy === 'avgPointsPerSeason' ? 'solid' : 'ghost'}
              tone={sortBy === 'avgPointsPerSeason' ? 'gold' : 'neutral'}
              size="sm"
              onClick={() => updateSearch({ sortBy: 'avgPointsPerSeason', page: 1 })}
            >
              AVG PTS / SEASON
            </PixelButton>
          </PixelStack>
        </PixelStack>
      </PixelCard>

      {loading ? (
        <PixelSkeletonTable rows={8} />
      ) : error ? (
        <PixelEmptyState title="Error loading leaderboard" description={error} />
      ) : entries.length === 0 ? (
        <PixelEmptyState
          title="No participants found"
          description="No participants match the search or filter criteria."
          action={
            hasActiveFilters ? (
              <PixelButton variant="outline" tone="cyan" size="sm" onClick={resetFilters}>
                RESET FILTERS
              </PixelButton>
            ) : undefined
          }
        />
      ) : (
        <PixelStack gap={6}>
          <div className="overflow-x-auto border-2 border-retro-border-strong rounded bg-retro-surface">
            <table className="w-full text-left font-sans text-sm border-collapse">
              <thead>
                <tr className="border-b-2 border-retro-border font-pixel text-xs text-retro-muted bg-retro-bg/60">
                  <th className="p-3 w-20 text-center">RANK</th>
                  <th className="p-3">PARTICIPANT</th>
                  <th className="p-3 w-24 text-center">TIER</th>
                  <th className={`p-3 text-right ${activeTh('rating')}`}>
                    <span className="inline-flex items-center justify-end gap-1.5">
                      <span>RATING</span>
                      <span
                        className="relative group inline-flex items-center justify-center w-4 h-4 rounded-full border border-retro-border text-[10px] text-retro-muted hover:text-retro-primary hover:border-retro-primary cursor-help"
                        tabIndex={0}
                        aria-label="We use Glicko-2 to calculate your rankings"
                        title="We use Glicko-2 to calculate your rankings"
                      >
                        ?
                        <span className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity absolute right-0 top-full mt-2 z-20 w-56 p-2 rounded border-2 border-retro-border-strong bg-retro-bg text-retro-text font-sans text-xs font-normal text-left shadow-lg normal-case">
                          We use Glicko-2 to calculate your rankings.
                        </span>
                      </span>
                    </span>
                  </th>
                  <th className={`p-3 text-right ${activeTh('points')}`}>TOTAL POINTS</th>
                  <th className={`p-3 text-right ${activeTh('avgPosition')}`}>AVG POSITION</th>
                  <th className={`p-3 text-right ${activeTh('avgPointsPerSeason')}`}>AVG PTS / SEASON</th>
                  <th className="p-3 text-right">WINS</th>
                  <th className="p-3 text-right">EVENTS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-retro-border">
                {entries.map((e: LeaderboardEntry, idx: number) => {
                  const displayRank = e.rank || (page - 1) * pageSize + idx + 1
                  const targetSlug = e.slug || e.userId
                  const ratingValue = e.rating ?? 1500
                  const rdValue = e.ratingDeviation ?? 350
                  const seasonDelta = e.seasonRatingDelta ?? 0

                  return (
                    <tr key={e.userId} className="hover:bg-retro-bg/50 transition-colors duration-150">
                      <td className="p-3 font-pixel text-sm text-center">
                        <RankBadge rank={displayRank} />
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Link
                            to="/$user"
                            params={{ user: targetSlug }}
                            className="font-pixel text-sm text-retro-primary hover:underline font-bold"
                          >
                            {e.name}
                          </Link>
                          {isSiteStaffRole(e.siteRole) && <StaffIcon size={14} />}
                        </div>
                        {e.slug && <div className="font-sans text-xs text-retro-muted">@{e.slug}</div>}
                      </td>
                      <td className="p-3 text-center">
                        {e.classTier ? (
                          <PixelBadge tone="purple">{e.classTier}</PixelBadge>
                        ) : (
                          <span className="text-xs text-retro-muted font-pixel">OPEN</span>
                        )}
                      </td>
                      <td className={`p-3 text-right ${activeTd('rating')}`}>
                        {e.isUnrated ? (
                          <>
                            <div className="inline-flex items-baseline justify-end gap-1">
                              <span
                                className="font-pixel text-xs text-retro-muted font-bold tracking-wide"
                                title="Complete 5 rated races to calibrate your Glicko-2 rating"
                              >
                                UNRATED
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-retro-muted">
                              {e.ratedRaces ?? 0}/5 races
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="inline-flex items-baseline justify-end gap-1">
                              <span className="font-pixel text-base text-retro-primary font-bold">
                                {ratingValue}
                              </span>
                              {e.isProvisional && (
                                <span
                                  className="font-pixel text-[9px] text-retro-muted"
                                  title="Provisional rating (high RD)"
                                >
                                  ?
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-retro-muted flex items-center justify-end gap-1.5">
                              <span>±{rdValue}</span>
                              {seasonDelta !== 0 && (
                                <span className={seasonDelta > 0 ? 'text-retro-green font-semibold' : 'text-retro-pink font-semibold'}>
                                  {seasonDelta > 0 ? `+${seasonDelta}` : seasonDelta}
                                </span>
                              )}
                            </div>
                          </>
                        )}
                      </td>
                      <td className={`p-3 text-right font-pixel text-base text-retro-gold font-bold ${activeTd('points')}`}>
                        {e.totalPoints.toLocaleString()}
                      </td>
                      <td className={`p-3 text-right font-mono font-semibold text-retro-text ${activeTd('avgPosition')}`}>
                        {e.averagePosition > 0 ? e.averagePosition.toFixed(1) : '—'}
                      </td>
                      <td className={`p-3 text-right font-mono font-semibold text-retro-text ${activeTd('avgPointsPerSeason')}`}>
                        {e.averagePointsPerSeason.toFixed(1)}
                      </td>
                      <td className="p-3 text-right font-pixel text-retro-green font-bold">
                        {e.wins}
                      </td>
                      <td className="p-3 text-right text-xs text-retro-muted font-sans">
                        {e.eventsParticipated} ({e.racesParticipated} races)
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="flex justify-between items-center flex-wrap gap-4">
            {calculatedAt && (
              <span className="font-pixel text-[10px] text-retro-muted">
                CALCULATED: {new Date(calculatedAt).toLocaleString()}
              </span>
            )}
            <Pagination
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={(nextPage) => updateSearch({ page: nextPage })}
              onPageSizeChange={(sz) => updateSearch({ pageSize: sz, page: 1 })}
              variant="pixel"
            />
          </div>
        </PixelStack>
      )}
    </PixelContainer>
  )
}
