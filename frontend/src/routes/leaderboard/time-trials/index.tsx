import { useCallback, useEffect, useMemo, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  PixelAlert,
  PixelBadge,
  PixelButton,
  PixelCard,
  PixelContainer,
  PixelEmptyState,
  PixelModal,
  PixelSectionHeader,
  useToast,
} from '@pxlkit/ui-kit'
import {
  listMyTimeTrialSubmissions,
  listRacecourses,
  withdrawTimeTrialSubmission,
  type RacecourseView,
  type SubmissionView,
} from '../../../lib/timetrials-api'
import { SubmitTimeTrialModal } from '../../../components/SubmitTimeTrialModal'
import { LeaderboardSubNav } from '../../../components/LeaderboardSubNav'
import { PixelSkeletonInlineRows } from '../../../components/LoadingSkeleton'
import { useAuth } from '../../../hooks/useAuth'
import { usePageHead } from '../../../hooks/usePageHead'
import { buildSeoMeta } from '../../../lib/seo'
import { formatLocalDateTime } from '../../../lib/datetime'

export const Route = createFileRoute('/leaderboard/time-trials/')({
  ssr: 'data-only',
  head: () => ({
    meta: buildSeoMeta({
      title: 'Time Trials — Leaderboard',
      description: 'Browse official racecourses and staff-verified time trial records on UmaKeiba.',
    }),
  }),
  component: TimeTrialsDirectoryPage,
})

function TimeTrialsDirectoryPage() {
  usePageHead({
    title: 'Time Trials — Leaderboard',
    description: 'Browse official racecourses and staff-verified time trial records on UmaKeiba.',
  })

  const { session } = useAuth()
  const { toast } = useToast()
  const [activeTab, setActiveTab] = useState<'courses' | 'submissions'>('courses')
  const [racecourses, setRacecourses] = useState<RacecourseView[]>([])
  const [mySubmissions, setMySubmissions] = useState<SubmissionView[]>([])
  const [loading, setLoading] = useState(true)
  const [coursesError, setCoursesError] = useState<string | null>(null)
  const [loadingMine, setLoadingMine] = useState(false)
  const [mineError, setMineError] = useState<string | null>(null)
  const [trackFilter, setTrackFilter] = useState<'ALL' | 'Turf' | 'Dirt'>('ALL')
  const [search, setSearch] = useState('')
  const [submitModalOpen, setSubmitModalOpen] = useState(false)
  const [confirmWithdrawSub, setConfirmWithdrawSub] = useState<SubmissionView | null>(null)
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null)

  const loadRacecourses = useCallback(() => {
    setLoading(true)
    setCoursesError(null)
    listRacecourses({ includeInactive: false })
      .then((res) => setRacecourses(res.racecourses || []))
      .catch((err) => {
        setCoursesError(err instanceof Error ? err.message : 'Failed to load racecourses.')
      })
      .finally(() => setLoading(false))
  }, [])

  const loadMine = useCallback(() => {
    if (!session?.user) return
    setLoadingMine(true)
    setMineError(null)
    listMyTimeTrialSubmissions()
      .then((res) => setMySubmissions(res.submissions || []))
      .catch((err) => {
        setMineError(err instanceof Error ? err.message : 'Failed to load your submissions.')
      })
      .finally(() => setLoadingMine(false))
  }, [session?.user])

  useEffect(() => {
    loadRacecourses()
  }, [loadRacecourses])

  useEffect(() => {
    loadMine()
  }, [loadMine])

  const trackCounts = useMemo(() => {
    let turf = 0
    let dirt = 0
    for (const c of racecourses) {
      const t = c.trackType.toLowerCase()
      if (t === 'turf') turf += 1
      else if (t === 'dirt') dirt += 1
    }
    return { all: racecourses.length, turf, dirt }
  }, [racecourses])

  const pendingCount = useMemo(
    () => mySubmissions.filter((s) => s.status === 'PENDING').length,
    [mySubmissions],
  )

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase()
    return racecourses.filter((c) => {
      if (trackFilter !== 'ALL' && c.trackType.toLowerCase() !== trackFilter.toLowerCase()) {
        return false
      }
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.location.toLowerCase().includes(q) ||
          c.slug.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [racecourses, trackFilter, search])

  const handleConfirmWithdraw = async () => {
    if (!confirmWithdrawSub) return
    const sub = confirmWithdrawSub
    setWithdrawingId(sub.id)
    try {
      await withdrawTimeTrialSubmission(sub.id)
      toast({
        tone: 'cyan',
        title: `Withdrew your ${sub.timeFormatted} run on ${sub.racecourseName}.`,
      })
      setConfirmWithdrawSub(null)
      loadMine()
    } catch (err) {
      toast({
        tone: 'pink',
        title: err instanceof Error ? err.message : 'Failed to withdraw submission.',
      })
    } finally {
      setWithdrawingId(null)
    }
  }

  return (
    <PixelContainer maxWidth="full" padding="none" className="max-w-6xl mx-auto">
      <LeaderboardSubNav active="time-trials" />

      <div className="flex flex-col gap-5">
        {/* Header Card */}
        <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="min-w-0">
              <PixelSectionHeader
                title="TIME TRIALS"
                titleTone="gold"
                size="md"
              />
              <p className="font-sans text-xs sm:text-sm text-retro-muted mt-1">
                Select a racecourse to view staff-verified personal bests or submit your own run.
              </p>
            </div>
            <div className="shrink-0">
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

        {/* Tab Strip: RACECOURSES vs MY SUBMISSIONS */}
        <div className="flex flex-wrap items-center gap-2">
          <PixelButton
            variant={activeTab === 'courses' ? 'solid' : 'ghost'}
            tone={activeTab === 'courses' ? 'cyan' : 'neutral'}
            size="sm"
            onClick={() => setActiveTab('courses')}
          >
            RACECOURSES ({racecourses.length})
          </PixelButton>
          {session?.user && (
            <PixelButton
              variant={activeTab === 'submissions' ? 'solid' : 'ghost'}
              tone={activeTab === 'submissions' ? 'purple' : 'neutral'}
              size="sm"
              onClick={() => setActiveTab('submissions')}
            >
              <span className="inline-flex items-center gap-1.5">
                <span>MY SUBMISSIONS ({mySubmissions.length})</span>
                {pendingCount > 0 && (
                  <PixelBadge tone="gold">{pendingCount} PENDING</PixelBadge>
                )}
              </span>
            </PixelButton>
          )}
        </div>

        {/* Racecourses Directory Tab */}
        {activeTab === 'courses' && (
          <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-retro-border">
              <div className="relative w-full sm:w-64">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search racecourse or location..."
                  className="px-3 py-1.5 pr-8 bg-retro-bg border-2 border-retro-border rounded text-xs sm:text-sm text-retro-text font-sans focus:outline-none focus:border-retro-primary w-full"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-retro-muted hover:text-retro-text font-bold text-sm px-1 cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { key: 'ALL', label: `ALL (${trackCounts.all})` },
                    { key: 'Turf', label: `TURF (${trackCounts.turf})` },
                    { key: 'Dirt', label: `DIRT (${trackCounts.dirt})` },
                  ] as const
                ).map((t) => (
                  <PixelButton
                    key={t.key}
                    variant={trackFilter === t.key ? 'solid' : 'ghost'}
                    tone={trackFilter === t.key ? 'cyan' : 'neutral'}
                    size="sm"
                    onClick={() => setTrackFilter(t.key)}
                  >
                    {t.label}
                  </PixelButton>
                ))}
              </div>
            </div>

            <div className="mt-4">
              {loading ? (
                <PixelSkeletonInlineRows rows={4} />
              ) : coursesError ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
                  <div className="flex-1">
                    <PixelAlert tone="pink" message={coursesError} />
                  </div>
                  <PixelButton variant="outline" tone="cyan" size="sm" onClick={loadRacecourses}>
                    RETRY
                  </PixelButton>
                </div>
              ) : filteredCourses.length === 0 ? (
                <PixelEmptyState
                  title="No racecourses found"
                  description="No active racecourses match your current filter."
                  action={
                    search.trim() || trackFilter !== 'ALL' ? (
                      <PixelButton
                        variant="outline"
                        tone="cyan"
                        size="sm"
                        onClick={() => {
                          setSearch('')
                          setTrackFilter('ALL')
                        }}
                      >
                        RESET FILTERS
                      </PixelButton>
                    ) : undefined
                  }
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {filteredCourses.map((c) => (
                    <Link
                      key={c.id}
                      to="/leaderboard/time-trials/$courseSlug"
                      params={{ courseSlug: c.slug }}
                      className="block p-3.5 rounded bg-retro-bg/70 border border-retro-border hover:border-retro-primary transition-colors"
                    >
                      {c.thumbnailUrl && (
                        <img
                          src={c.thumbnailUrl}
                          alt={c.name}
                          className="w-full h-28 object-cover rounded border border-retro-border mb-3 bg-retro-bg"
                        />
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-pixel text-xs font-bold text-retro-text">{c.name}</div>
                        <PixelBadge tone={c.trackType.toLowerCase() === 'dirt' ? 'gold' : 'green'}>
                          {c.trackType.toUpperCase()} • {c.distanceMeters}M
                        </PixelBadge>
                      </div>
                      {c.location && (
                        <div className="text-[11px] text-retro-muted font-sans mt-1">{c.location}</div>
                      )}
                      {c.description && (
                        <p className="text-xs text-retro-muted font-sans mt-1.5 line-clamp-2">
                          {c.description}
                        </p>
                      )}
                      <div className="mt-3 pt-2 border-t border-retro-border flex items-center justify-between text-xs">
                        {c.wrTimeFormatted ? (
                          <span className="font-mono font-bold text-retro-gold">
                            WR {c.wrTimeFormatted}
                          </span>
                        ) : (
                          <span className="font-sans text-retro-muted italic">No WR yet</span>
                        )}
                        <span className="font-pixel text-[10px] font-bold text-retro-cyan">
                          VIEW BOARD →
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </PixelCard>
        )}

        {/* Authenticated User's Submissions Tab */}
        {activeTab === 'submissions' && session?.user && (
          <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-retro-border">
              <PixelSectionHeader title="MY SUBMISSIONS" titleTone="purple" size="sm" />
              <PixelButton
                variant="ghost"
                tone="purple"
                size="sm"
                className="whitespace-nowrap shrink-0"
                onClick={() => setSubmitModalOpen(true)}
                disabled={racecourses.length === 0}
              >
                + SUBMIT TIME
              </PixelButton>
            </div>

            <div className="mt-3">
              {loadingMine ? (
                <PixelSkeletonInlineRows rows={3} />
              ) : mineError ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
                  <div className="flex-1">
                    <PixelAlert tone="pink" message={mineError} />
                  </div>
                  <PixelButton variant="outline" tone="cyan" size="sm" onClick={loadMine}>
                    RETRY
                  </PixelButton>
                </div>
              ) : mySubmissions.length === 0 ? (
                <PixelEmptyState
                  title="No submissions yet"
                  description="You haven't submitted any time trial runs yet."
                  action={
                    racecourses.length > 0 ? (
                      <PixelButton
                        variant="solid"
                        tone="purple"
                        size="sm"
                        onClick={() => setSubmitModalOpen(true)}
                      >
                        + SUBMIT YOUR FIRST TIME
                      </PixelButton>
                    ) : undefined
                  }
                />
              ) : (
                <div className="flex flex-col gap-2">
                  {mySubmissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-3 rounded bg-retro-bg/70 border border-retro-border flex flex-wrap items-center justify-between gap-3 text-xs font-sans"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            to="/leaderboard/time-trials/$courseSlug"
                            params={{ courseSlug: sub.racecourseSlug }}
                            className="font-pixel text-xs font-bold text-retro-text hover:text-retro-primary"
                          >
                            {sub.racecourseName} ({sub.racecourseDistanceMeters}m)
                          </Link>
                          <span className="font-mono font-bold text-retro-gold text-sm">
                            {sub.timeFormatted}
                          </span>
                        </div>
                        <div className="text-[11px] text-retro-muted">
                          Submitted {formatLocalDateTime(sub.createdAt)}
                          {sub.reviewedByName && ` • Reviewed by ${sub.reviewedByName}`}
                        </div>
                        {sub.status === 'REJECTED' && sub.reviewNote && (
                          <div className="text-[11px] text-red-700 font-semibold">
                            Staff note: {sub.reviewNote}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <PixelBadge
                          tone={
                            sub.status === 'APPROVED'
                              ? 'green'
                              : sub.status === 'REJECTED'
                                ? 'pink'
                                : 'gold'
                          }
                        >
                          {sub.status === 'APPROVED'
                            ? '✓ APPROVED'
                            : sub.status === 'REJECTED'
                              ? 'REJECTED'
                              : 'PENDING REVIEW'}
                        </PixelBadge>
                        {sub.status === 'PENDING' && (
                          <PixelButton
                            variant="ghost"
                            tone="neutral"
                            size="sm"
                            disabled={withdrawingId === sub.id}
                            onClick={() => setConfirmWithdrawSub(sub)}
                          >
                            {withdrawingId === sub.id ? '...' : 'WITHDRAW'}
                          </PixelButton>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </PixelCard>
        )}

        <SubmitTimeTrialModal
          open={submitModalOpen}
          onClose={() => setSubmitModalOpen(false)}
          racecourses={racecourses}
          onSubmitted={() => {
            loadMine()
            loadRacecourses()
          }}
        />

        <PixelModal
          open={confirmWithdrawSub !== null}
          onClose={() => {
            if (!withdrawingId) setConfirmWithdrawSub(null)
          }}
          title="WITHDRAW SUBMISSION?"
        >
          {confirmWithdrawSub && (
            <div className="space-y-4 font-sans text-sm">
              <p className="text-retro-text">
                Are you sure you want to withdraw your pending{' '}
                <strong className="font-mono text-retro-gold">{confirmWithdrawSub.timeFormatted}</strong>{' '}
                run on <strong>{confirmWithdrawSub.racecourseName}</strong>? This action cannot be undone.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-retro-border">
                <PixelButton
                  type="button"
                  variant="ghost"
                  tone="neutral"
                  size="sm"
                  disabled={Boolean(withdrawingId)}
                  onClick={() => setConfirmWithdrawSub(null)}
                >
                  CANCEL
                </PixelButton>
                <PixelButton
                  type="button"
                  variant="solid"
                  tone="pink"
                  size="sm"
                  disabled={Boolean(withdrawingId)}
                  onClick={() => void handleConfirmWithdraw()}
                >
                  {withdrawingId ? 'WITHDRAWING...' : 'WITHDRAW RUN'}
                </PixelButton>
              </div>
            </div>
          )}
        </PixelModal>
      </div>
    </PixelContainer>
  )
}
