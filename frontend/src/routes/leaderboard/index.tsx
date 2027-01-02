import { useCallback, useEffect, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  PixelAlert,
  PixelBadge,
  PixelButton,
  PixelCard,
  PixelContainer,
  PixelSectionHeader,
  useToast,
} from '@pxlkit/ui-kit'
import {
  getLeaderboard,
  getTeamLeaderboard,
  type LeaderboardEntry,
  type TeamLeaderboardEntry,
} from '../../lib/public-api'
import {
  listRacecourses,
  listRecentVerifiedTimeTrials,
  type RacecourseView,
  type RecentVerifiedEntry,
} from '../../lib/timetrials-api'
import { RankBadge } from '../../components/RankBadge'
import { StaffIcon, isSiteStaffRole } from '../../components/StaffBadge'
import { PixelSkeletonInlineRows } from '../../components/LoadingSkeleton'
import { SubmitTimeTrialModal } from '../../components/SubmitTimeTrialModal'
import { LeaderboardSubNav } from '../../components/LeaderboardSubNav'
import { useAuth } from '../../hooks/useAuth'
import { usePageHead } from '../../hooks/usePageHead'
import { buildSeoMeta } from '../../lib/seo'
import { formatLocalDateTime } from '../../lib/datetime'

export const Route = createFileRoute('/leaderboard/')({
  ssr: 'data-only',
  head: () => ({
    meta: buildSeoMeta({
      title: 'Leaderboard',
      description: 'Season standings for individual racers, competitive teams, and verified time trials on UmaKeiba.',
    }),
  }),
  component: LeaderboardHubPage,
})

function LeaderboardHubPage() {
  usePageHead({
    title: 'Leaderboard',
    description: 'Season standings for individual racers, competitive teams, and verified time trials on UmaKeiba.',
  })

  const { session } = useAuth()
  const { toast } = useToast()
  const currentYear = new Date().getUTCFullYear()
  const [year, setYear] = useState<number>(currentYear)
  const [availableYears, setAvailableYears] = useState<number[]>([currentYear])

  const [individualTop, setIndividualTop] = useState<LeaderboardEntry[]>([])
  const [teamTop, setTeamTop] = useState<TeamLeaderboardEntry[]>([])
  const [racecourses, setRacecourses] = useState<RacecourseView[]>([])
  const [recentVerified, setRecentVerified] = useState<RecentVerifiedEntry[]>([])

  const [loadingStandings, setLoadingStandings] = useState(true)
  const [standingsError, setStandingsError] = useState<string | null>(null)
  const [loadingTimeTrials, setLoadingTimeTrials] = useState(true)
  const [timeTrialsError, setTimeTrialsError] = useState<string | null>(null)
  const [submitModalOpen, setSubmitModalOpen] = useState(false)

  const fetchStandings = useCallback(() => {
    let active = true
    setLoadingStandings(true)
    setStandingsError(null)
    Promise.all([
      getLeaderboard({
        SortBy: 'points',
        Limit: 5,
        Offset: 0,
        Year: year,
        AllTime: year === 0,
      }),
      getTeamLeaderboard({
        SortBy: 'points',
        Limit: 5,
        Offset: 0,
        Year: year,
        AllTime: year === 0,
      }),
    ])
      .then(([indRes, teamRes]) => {
        if (!active) return
        setIndividualTop(indRes?.entries ?? [])
        setTeamTop(teamRes?.entries ?? [])
        const yrs = indRes?.availableYears?.length
          ? indRes.availableYears
          : teamRes?.availableYears?.length
            ? teamRes.availableYears
            : [currentYear]
        setAvailableYears(yrs)
      })
      .catch((err) => {
        if (!active) return
        setStandingsError(err instanceof Error ? err.message : 'Failed to load season standings.')
      })
      .finally(() => {
        if (active) setLoadingStandings(false)
      })
    return () => {
      active = false
    }
  }, [year, currentYear])

  useEffect(() => {
    return fetchStandings()
  }, [fetchStandings])

  const fetchTimeTrialsOverview = useCallback(() => {
    setLoadingTimeTrials(true)
    setTimeTrialsError(null)
    Promise.all([
      listRacecourses({ includeInactive: false }),
      listRecentVerifiedTimeTrials(5),
    ])
      .then(([coursesRes, recentRes]) => {
        setRacecourses(coursesRes.racecourses || [])
        setRecentVerified(recentRes.entries || [])
      })
      .catch((err) => {
        setTimeTrialsError(err instanceof Error ? err.message : 'Failed to load time trial records.')
      })
      .finally(() => {
        setLoadingTimeTrials(false)
      })
  }, [])

  useEffect(() => {
    fetchTimeTrialsOverview()
  }, [fetchTimeTrialsOverview])

  const featuredCourses = racecourses.slice(0, 6)

  return (
    <PixelContainer maxWidth="full" padding="none" className="max-w-6xl mx-auto">
      <LeaderboardSubNav active="overview" year={year} />

      <div className="flex flex-col gap-5">
        {/* Clean Hub Header */}
        <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="min-w-0">
              <PixelSectionHeader
                title="LEADERBOARD"
                titleTone="cyan"
                size="md"
              />
              <p className="font-sans text-xs sm:text-sm text-retro-muted mt-1">
                Season standings for individual racers, competitive teams, and staff-verified time trials.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <select
                aria-label="Season Year"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="px-3 py-1.5 bg-retro-bg border-2 border-retro-border rounded text-xs sm:text-sm text-retro-text font-sans focus:outline-none focus:border-retro-primary"
              >
                <option value={0}>All-Time</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y} Season
                  </option>
                ))}
              </select>

              {session?.user ? (
                <PixelButton
                  variant="solid"
                  tone="purple"
                  size="sm"
                  className="whitespace-nowrap shrink-0"
                  onClick={() => setSubmitModalOpen(true)}
                  disabled={racecourses.length === 0}
                >
                  + SUBMIT TIME
                </PixelButton>
              ) : (
                <PixelButton asChild variant="solid" tone="purple" size="sm" className="whitespace-nowrap shrink-0">
                  <Link to="/auth">SIGN IN TO SUBMIT TIME</Link>
                </PixelButton>
              )}
            </div>
          </div>
        </PixelCard>

        {standingsError && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex-1">
              <PixelAlert tone="pink" message={standingsError} />
            </div>
            <PixelButton variant="outline" tone="cyan" size="sm" onClick={() => fetchStandings()}>
              RETRY
            </PixelButton>
          </div>
        )}

        {/* Row 1: Individual & Teams Podium Previews */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Top Individual Racers */}
          <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-retro-border">
              <PixelSectionHeader title="TOP INDIVIDUAL RACERS" titleTone="purple" size="sm" />
              <Link
                to="/leaderboard/individual"
                search={{ year }}
                className="font-pixel text-[11px] font-bold text-retro-cyan hover:underline whitespace-nowrap shrink-0"
              >
                FULL BOARD →
              </Link>
            </div>

            <div className="mt-3">
              {loadingStandings ? (
                <PixelSkeletonInlineRows rows={5} />
              ) : standingsError ? (
                <div className="font-sans text-xs text-retro-muted italic py-4">
                  Unable to load individual standings.
                </div>
              ) : individualTop.length === 0 ? (
                <div className="font-sans text-xs text-retro-muted italic py-4">
                  No individual standings recorded for this season yet.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {individualTop.map((e, idx) => {
                    const rank = e.rank || idx + 1
                    const targetSlug = e.slug || e.userId
                    return (
                      <div
                        key={e.userId}
                        className="flex items-center justify-between gap-3 p-2.5 rounded bg-retro-bg/70 border border-retro-border hover:border-retro-primary transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 flex justify-center shrink-0">
                            <RankBadge rank={rank} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <Link
                                to="/$user"
                                params={{ user: targetSlug }}
                                className="font-pixel text-xs sm:text-sm font-bold text-retro-text hover:text-retro-primary truncate"
                              >
                                {e.name}
                              </Link>
                              {isSiteStaffRole(e.siteRole) && <StaffIcon size={13} />}
                            </div>
                            <div className="font-sans text-[11px] text-retro-muted truncate">
                              {e.slug ? `@${e.slug}` : 'Participant'}
                              {e.classTier ? ` • ${e.classTier}` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-mono text-sm font-bold text-retro-gold">
                            {e.totalPoints.toLocaleString()} pts
                          </div>
                          <div className="font-mono text-[11px] text-retro-muted">
                            {e.isUnrated ? `Unrated (${e.ratedRaces ?? 0}/5)` : `${e.rating} Rtg`}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </PixelCard>

          {/* Top Competitive Teams */}
          <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-retro-border">
              <PixelSectionHeader title="TOP TEAMS" titleTone="cyan" size="sm" />
              <Link
                to="/leaderboard/teams"
                search={{ year }}
                className="font-pixel text-[11px] font-bold text-retro-cyan hover:underline whitespace-nowrap shrink-0"
              >
                FULL BOARD →
              </Link>
            </div>

            <div className="mt-3">
              {loadingStandings ? (
                <PixelSkeletonInlineRows rows={5} />
              ) : standingsError ? (
                <div className="font-sans text-xs text-retro-muted italic py-4">
                  Unable to load team standings.
                </div>
              ) : teamTop.length === 0 ? (
                <div className="font-sans text-xs text-retro-muted italic py-4">
                  No team standings recorded for this season yet.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {teamTop.map((t, idx) => {
                    const rank = t.rank || idx + 1
                    return (
                      <div
                        key={t.teamId}
                        className="flex items-center justify-between gap-3 p-2.5 rounded bg-retro-bg/70 border border-retro-border hover:border-retro-primary transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 flex justify-center shrink-0">
                            <RankBadge rank={rank} />
                          </div>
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
                              className="font-pixel text-xs sm:text-sm font-bold text-retro-text hover:text-retro-primary block truncate"
                            >
                              {t.name}
                            </Link>
                            <div className="font-sans text-[11px] text-retro-muted truncate">
                              @{t.slug} • {t.memberCount} {t.memberCount === 1 ? 'member' : 'members'}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-mono text-sm font-bold text-retro-gold">
                            {t.teamEventsParticipated > 0
                              ? `${t.teamTotalPoints.toLocaleString()} pts`
                              : t.memberPointsAverage > 0
                                ? `${t.memberPointsAverage.toFixed(1)} avg`
                                : '—'}
                          </div>
                          <div className="font-mono text-[11px] text-retro-muted">
                            {t.teamEventRankAverage > 0
                              ? `Avg #${t.teamEventRankAverage.toFixed(1)}`
                              : `${t.teamEventsParticipated} events`}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </PixelCard>
        </div>

        {/* Row 2: Time Trials Spotlight */}
        <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
          <div className="flex items-center justify-between gap-2 flex-wrap pb-2.5 border-b border-retro-border">
            <PixelSectionHeader title="TIME TRIALS — COURSE RECORDS" titleTone="gold" size="sm" />
            <Link
              to="/leaderboard/time-trials"
              className="font-pixel text-[11px] font-bold text-retro-cyan hover:underline whitespace-nowrap shrink-0"
            >
              ALL RACECOURSES ({racecourses.length}) →
            </Link>
          </div>

          <div className="mt-4">
            {loadingTimeTrials ? (
              <PixelSkeletonInlineRows rows={3} />
            ) : timeTrialsError ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
                <div className="flex-1">
                  <PixelAlert tone="pink" message={timeTrialsError} />
                </div>
                <PixelButton variant="outline" tone="cyan" size="sm" onClick={fetchTimeTrialsOverview}>
                  RETRY
                </PixelButton>
              </div>
            ) : featuredCourses.length === 0 ? (
              <div className="font-sans text-xs text-retro-muted italic py-4">
                No active racecourses have been published yet. Staff can add racecourses in the Admin Console.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {featuredCourses.map((c) => (
                  <Link
                    key={c.id}
                    to="/leaderboard/time-trials/$courseSlug"
                    params={{ courseSlug: c.slug }}
                    className="block p-3.5 rounded bg-retro-bg/70 border border-retro-border hover:border-retro-primary transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-pixel text-xs font-bold text-retro-text truncate" title={c.name}>
                        {c.name}
                      </div>
                      <PixelBadge tone={c.trackType.toLowerCase() === 'dirt' ? 'gold' : 'green'}>
                        {c.trackType.toUpperCase()} • {c.distanceMeters}M
                      </PixelBadge>
                    </div>

                    <div className="mt-2.5 flex items-baseline justify-between gap-2">
                      {c.wrTimeFormatted ? (
                        <span className="font-mono text-lg font-bold text-retro-gold">
                          {c.wrTimeFormatted}
                        </span>
                      ) : (
                        <span className="font-sans text-xs text-retro-muted italic">No record yet</span>
                      )}
                    </div>

                    <div className="mt-2 pt-2 border-t border-retro-border flex items-center justify-between text-[11px] text-retro-muted font-sans">
                      <span className="truncate">
                        {c.wrUserName ? (
                          <>
                            By <strong className="text-retro-text">{c.wrUserName}</strong>
                          </>
                        ) : (
                          'Be the first to set a WR!'
                        )}
                      </span>
                      <span className="shrink-0">
                        {c.verifiedRunnerCount} {c.verifiedRunnerCount === 1 ? 'runner' : 'runners'}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Recently Verified Runs Strip */}
          {recentVerified.length > 0 && (
            <div className="mt-5 pt-4 border-t border-retro-border">
              <div className="font-pixel text-[10px] text-retro-muted uppercase mb-2.5">
                RECENTLY VERIFIED RUNS
              </div>
              <div className="flex flex-col gap-1.5 text-xs font-sans">
                {recentVerified.map((item) => (
                  <div
                    key={item.submissionId}
                    className="px-3 py-2 rounded bg-retro-bg/60 border border-retro-border flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        to="/$user"
                        params={{ user: item.userSlug || item.userId }}
                        className="font-bold text-retro-text hover:text-retro-primary"
                      >
                        {item.userName}
                      </Link>
                      <span className="text-retro-muted">set</span>
                      <span className="font-mono font-bold text-retro-gold">{item.timeFormatted}</span>
                      <span className="text-retro-muted">on</span>
                      <Link
                        to="/leaderboard/time-trials/$courseSlug"
                        params={{ courseSlug: item.racecourseSlug }}
                        className="font-semibold text-retro-cyan hover:underline"
                      >
                        {item.racecourseName} ({item.racecourseDistanceMeters}m)
                      </Link>
                    </div>
                    <span className="text-[11px] text-retro-muted">
                      {item.reviewedByName ? `Verified by ${item.reviewedByName}` : 'Staff verified'}
                      {item.reviewedAt ? ` • ${formatLocalDateTime(item.reviewedAt)}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </PixelCard>

        <SubmitTimeTrialModal
          open={submitModalOpen}
          onClose={() => setSubmitModalOpen(false)}
          racecourses={racecourses}
          suppressToast
          onSubmitted={() => {
            toast({ tone: 'green', title: 'Run submitted for staff review!' })
            fetchTimeTrialsOverview()
          }}
        />
      </div>
    </PixelContainer>
  )
}
