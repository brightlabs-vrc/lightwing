import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  PixelBadge,
  PixelButton,
  PixelCard,
  PixelContainer,
  PixelEmptyState,
  PixelSectionHeader,
} from '@pxlkit/ui-kit'
import {
  listMyTimeTrialSubmissions,
  listRacecourses,
  withdrawTimeTrialSubmission,
  type RacecourseView,
  type SubmissionView,
} from '../../../lib/timetrials-api'
import { SubmitTimeTrialModal } from '../../../components/SubmitTimeTrialModal'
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
  const [racecourses, setRacecourses] = useState<RacecourseView[]>([])
  const [mySubmissions, setMySubmissions] = useState<SubmissionView[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMine, setLoadingMine] = useState(false)
  const [trackFilter, setTrackFilter] = useState<'ALL' | 'Turf' | 'Dirt'>('ALL')
  const [search, setSearch] = useState('')
  const [submitModalOpen, setSubmitModalOpen] = useState(false)
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null)

  const loadRacecourses = () => {
    setLoading(true)
    listRacecourses({ includeInactive: false })
      .then((res) => setRacecourses(res.racecourses || []))
      .catch(() => setRacecourses([]))
      .finally(() => setLoading(false))
  }

  const loadMine = () => {
    if (!session?.user) return
    setLoadingMine(true)
    listMyTimeTrialSubmissions()
      .then((res) => setMySubmissions(res.submissions || []))
      .catch(() => setMySubmissions([]))
      .finally(() => setLoadingMine(false))
  }

  useEffect(() => {
    loadRacecourses()
  }, [])

  useEffect(() => {
    loadMine()
  }, [session?.user?.id])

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

  const handleWithdraw = async (id: string) => {
    setWithdrawingId(id)
    try {
      await withdrawTimeTrialSubmission(id)
      loadMine()
    } finally {
      setWithdrawingId(null)
    }
  }

  return (
    <PixelContainer maxWidth="full" padding="none" className="max-w-6xl mx-auto">
      <div className="flex flex-col gap-5">
        <div>
          <Link
            to="/leaderboard"
            className="font-pixel text-xs text-retro-cyan hover:underline inline-flex items-center gap-1"
          >
            ← LEADERBOARD
          </Link>
        </div>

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

      {/* Racecourses Directory */}
      <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-retro-border">
          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search racecourse or location..."
              className="px-3 py-1.5 bg-retro-bg border-2 border-retro-border rounded text-xs sm:text-sm text-retro-text font-sans focus:outline-none focus:border-retro-primary w-56"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {(['ALL', 'Turf', 'Dirt'] as const).map((t) => (
              <PixelButton
                key={t}
                variant={trackFilter === t ? 'solid' : 'ghost'}
                tone={trackFilter === t ? 'cyan' : 'neutral'}
                size="sm"
                onClick={() => setTrackFilter(t)}
              >
                {t.toUpperCase()}
              </PixelButton>
            ))}
          </div>
        </div>

        <div className="mt-4">
          {loading ? (
            <PixelSkeletonInlineRows rows={4} />
          ) : filteredCourses.length === 0 ? (
            <PixelEmptyState
              title="No racecourses found"
              description="No active racecourses match your current filter."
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

      {/* Authenticated User's Submissions */}
      {session?.user && (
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
            ) : mySubmissions.length === 0 ? (
              <div className="font-sans text-xs text-retro-muted italic py-3">
                You haven&apos;t submitted any time trial runs yet.
              </div>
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
                          onClick={() => void handleWithdraw(sub.id)}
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
      </div>
    </PixelContainer>
  )
}
