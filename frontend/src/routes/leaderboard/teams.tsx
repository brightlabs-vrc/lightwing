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
  getTeamLeaderboard,
  type TeamLeaderboardEntry,
  type TeamLeaderboardResponse,
} from '../../lib/public-api'
import { Pagination } from '../../components/Pagination'
import { RankBadge } from '../../components/RankBadge'
import { PixelSkeletonTable } from '../../components/LoadingSkeleton'
import { LeaderboardSubNav } from '../../components/LeaderboardSubNav'
import { usePageHead } from '../../hooks/usePageHead'
import { buildSeoMeta } from '../../lib/seo'

type TeamSortBy = 'points' | 'avgRank' | 'avgPoints'

const VALID_TEAM_SORT = new Set<TeamSortBy>(['points', 'avgRank', 'avgPoints'])

export interface TeamLeaderboardSearch {
  year?: number
  sortBy?: TeamSortBy
  search?: string
  page?: number
  pageSize?: number
}

export const Route = createFileRoute('/leaderboard/teams')({
  ssr: 'data-only',
  validateSearch: (raw: Record<string, unknown>): TeamLeaderboardSearch => {
    const out: TeamLeaderboardSearch = {}
    if (raw.year !== undefined && raw.year !== '') {
      const y = Number(raw.year)
      if (Number.isInteger(y) && y >= 0) out.year = y
    }
    if (typeof raw.sortBy === 'string' && VALID_TEAM_SORT.has(raw.sortBy as TeamSortBy)) {
      out.sortBy = raw.sortBy as TeamSortBy
    }
    if (typeof raw.search === 'string' && raw.search.length > 0) {
      out.search = raw.search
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
      title: 'Team Standings — Leaderboard',
      description: 'Global competitive team standings and seasonal averages on UmaKeiba.',
    }),
  }),
  component: TeamLeaderboardPage,
})

function TeamLeaderboardPage() {
  usePageHead({
    title: 'Team Standings — Leaderboard',
    description: 'Global competitive team standings and seasonal averages on UmaKeiba.',
  })

  const currentYear = new Date().getUTCFullYear()
  const urlSearch = Route.useSearch()
  const navigate = Route.useNavigate()

  const teamSortBy: TeamSortBy = urlSearch.sortBy ?? 'points'
  const year = urlSearch.year ?? currentYear
  const page = urlSearch.page ?? 1
  const pageSize = urlSearch.pageSize ?? 25
  const urlSearchQuery = urlSearch.search ?? ''

  const [searchInput, setSearchInput] = useState(urlSearchQuery)
  const [loading, setLoading] = useState(true)
  const [teamData, setTeamData] = useState<TeamLeaderboardResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setSearchInput(urlSearchQuery)
  }, [urlSearchQuery])

  const updateSearch = (patch: Partial<TeamLeaderboardSearch>) => {
    void navigate({
      search: (prev) => {
        const next: TeamLeaderboardSearch = { ...prev, ...patch }
        if (!next.search) delete next.search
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
        const res = await getTeamLeaderboard({
          SortBy: teamSortBy,
          Search: urlSearchQuery.trim() || undefined,
          Limit: pageSize,
          Offset: (page - 1) * pageSize,
          Year: year,
          AllTime: year === 0,
        })
        if (active) setTeamData(res)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load team leaderboard')
      } finally {
        if (active) setLoading(false)
      }
    }
    void fetchBoard()
    return () => {
      active = false
    }
  }, [teamSortBy, urlSearchQuery, year, page, pageSize])

  const teamEntries = teamData?.entries ?? []
  const total = teamData?.total ?? 0
  const calculatedAt = teamData?.calculatedAt
  const availableYears =
    teamData?.availableYears && teamData.availableYears.length > 0
      ? teamData.availableYears
      : [currentYear]

  const isMemberAvgMode = Boolean(teamData?.rankingSource && teamData.rankingSource !== 'TEAM_EVENTS')
  const hasActiveFilters =
    searchInput.trim().length > 0 || year !== currentYear || teamSortBy !== 'points'

  const resetFilters = () => {
    setSearchInput('')
    void navigate({ search: {}, replace: true })
  }

  const activeTh = (col: TeamSortBy) =>
    !isMemberAvgMode && teamSortBy === col ? 'bg-retro-gold/10 text-retro-gold' : ''
  const activeTd = (col: TeamSortBy) =>
    !isMemberAvgMode && teamSortBy === col ? 'bg-retro-gold/5' : ''

  return (
    <PixelContainer maxWidth="full" padding="none" className="max-w-6xl mx-auto">
      <LeaderboardSubNav active="teams" year={year} />

      <PixelSectionHeader
        title="TEAM STANDINGS"
        titleTone="cyan"
        size="lg"
      />
      <p className="font-sans text-xs sm:text-sm text-retro-muted mt-1">
        Competitive team points, average event placement, and roster averages.
      </p>

      {/* Filter Bar */}
      <PixelCard className="mt-5 mb-6 bg-retro-surface border-2 border-retro-border-strong">
        <PixelStack direction="row" gap={4} align="center" justify="between" wrap>
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <div className="relative w-full sm:w-64">
              <input
                type="text"
                placeholder="Search team or @handle..."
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
              variant={teamSortBy === 'points' ? 'solid' : 'ghost'}
              tone={teamSortBy === 'points' ? 'gold' : 'neutral'}
              size="sm"
              onClick={() => updateSearch({ sortBy: 'points', page: 1 })}
            >
              TEAM POINTS
            </PixelButton>
            <PixelButton
              variant={teamSortBy === 'avgRank' ? 'solid' : 'ghost'}
              tone={teamSortBy === 'avgRank' ? 'gold' : 'neutral'}
              size="sm"
              onClick={() => updateSearch({ sortBy: 'avgRank', page: 1 })}
            >
              AVG PLACEMENT
            </PixelButton>
            <PixelButton
              variant={teamSortBy === 'avgPoints' ? 'solid' : 'ghost'}
              tone={teamSortBy === 'avgPoints' ? 'gold' : 'neutral'}
              size="sm"
              onClick={() => updateSearch({ sortBy: 'avgPoints', page: 1 })}
            >
              AVG PTS / EVENT
            </PixelButton>
          </PixelStack>
        </PixelStack>
      </PixelCard>

      {loading ? (
        <PixelSkeletonTable rows={8} />
      ) : error ? (
        <PixelEmptyState title="Error loading team leaderboard" description={error} />
      ) : teamEntries.length === 0 ? (
        <PixelEmptyState
          title="No teams found"
          description="No approved teams match the selected season or search criteria."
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
          {teamData?.rankingSource && (
            <div className="flex items-center gap-2">
              <PixelBadge tone={teamData.rankingSource === 'TEAM_EVENTS' ? 'cyan' : 'gold'}>
                {teamData.rankingSource === 'TEAM_EVENTS'
                  ? 'RANKED BY TEAM EVENTS'
                  : 'RANKED BY MEMBER AVERAGES (NO TEAM EVENTS YET)'}
              </PixelBadge>
            </div>
          )}

          <div className="overflow-x-auto border-2 border-retro-border-strong rounded bg-retro-surface">
            <table className="w-full text-left font-sans text-sm border-collapse">
              <thead>
                <tr className="border-b-2 border-retro-border font-pixel text-xs text-retro-muted bg-retro-bg/60">
                  <th className="p-3 w-20 text-center">RANK</th>
                  <th className="p-3">TEAM</th>
                  <th className={`p-3 text-right ${activeTh('points')}`}>TEAM POINTS</th>
                  <th className="p-3 text-right">TEAM EVENTS</th>
                  <th className={`p-3 text-right ${activeTh('avgRank')}`}>AVG TEAM PLACE</th>
                  <th className={`p-3 text-right ${activeTh('avgPoints')}`}>AVG TEAM PTS</th>
                  <th className={`p-3 text-right ${isMemberAvgMode ? 'bg-retro-gold/10 text-retro-gold' : ''}`}>
                    MEMBER AVG PTS
                  </th>
                  <th className="p-3 text-right">ROSTER</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-retro-border">
                {teamEntries.map((t: TeamLeaderboardEntry, idx: number) => {
                  const displayRank = t.rank || (page - 1) * pageSize + idx + 1
                  return (
                    <tr key={t.teamId} className="hover:bg-retro-bg/50 transition-colors duration-150">
                      <td className="p-3 font-pixel text-sm text-center">
                        <RankBadge rank={displayRank} />
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-2.5">
                          {t.logo ? (
                            <img
                              src={t.logo}
                              alt={t.name}
                              className="w-8 h-8 rounded border border-retro-border object-cover shrink-0 bg-retro-bg"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded border border-retro-border bg-retro-primary/15 text-retro-primary font-pixel text-[10px] font-bold flex items-center justify-center shrink-0">
                              {t.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <Link
                              to="/t/$team"
                              params={{ team: t.slug || t.teamId }}
                              className="font-pixel text-sm text-retro-primary hover:underline font-bold block truncate"
                            >
                              {t.name}
                            </Link>
                            <div className="font-sans text-xs text-retro-muted">@{t.slug}</div>
                          </div>
                        </div>
                      </td>
                      <td
                        className={`p-3 text-right ${
                          isMemberAvgMode
                            ? 'font-mono text-xs text-retro-muted'
                            : 'font-pixel text-base text-retro-gold font-bold'
                        } ${activeTd('points')}`}
                      >
                        {t.teamEventsParticipated > 0 ? t.teamTotalPoints.toLocaleString() : '—'}
                      </td>
                      <td className="p-3 text-right font-mono font-semibold text-retro-text">
                        {t.teamEventsParticipated}
                      </td>
                      <td className={`p-3 text-right font-mono font-semibold text-retro-text ${activeTd('avgRank')}`}>
                        {t.teamEventRankAverage > 0 ? `#${t.teamEventRankAverage.toFixed(1)}` : '—'}
                      </td>
                      <td className={`p-3 text-right font-mono font-semibold text-retro-green ${activeTd('avgPoints')}`}>
                        {t.teamEventsParticipated > 0 ? t.teamAveragePoints.toFixed(1) : '—'}
                      </td>
                      <td
                        className={`p-3 text-right ${
                          isMemberAvgMode
                            ? 'font-pixel text-base text-retro-gold font-bold bg-retro-gold/5'
                            : 'font-mono text-xs text-retro-muted'
                        }`}
                      >
                        {t.memberPointsAverage > 0 ? t.memberPointsAverage.toFixed(1) : '—'}
                      </td>
                      <td className="p-3 text-right text-xs text-retro-muted font-sans">
                        {t.memberCount}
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
