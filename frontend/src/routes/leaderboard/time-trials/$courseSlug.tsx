import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  PixelBadge,
  PixelButton,
  PixelCard,
  PixelContainer,
  PixelEmptyState,
  PixelSectionHeader,
  PixelStack,
  useToast,
} from '@pxlkit/ui-kit'
import {
  getTimeTrialLeaderboard,
  type CourseLeaderboardEntry,
  type GetCourseLeaderboardResponse,
} from '../../../lib/timetrials-api'
import { formatDeltaMs } from '../../../lib/time-format'
import { RankBadge } from '../../../components/RankBadge'
import { StaffIcon, isSiteStaffRole } from '../../../components/StaffBadge'
import { Pagination } from '../../../components/Pagination'
import { PixelSkeletonTable } from '../../../components/LoadingSkeleton'
import { SubmitTimeTrialModal } from '../../../components/SubmitTimeTrialModal'
import { LeaderboardSubNav } from '../../../components/LeaderboardSubNav'
import {
  TimeTrialEvidenceModal,
  type EvidenceModalData,
} from '../../../components/TimeTrialEvidenceModal'
import { useAuth } from '../../../hooks/useAuth'
import { usePageHead } from '../../../hooks/usePageHead'

export const Route = createFileRoute('/leaderboard/time-trials/$courseSlug')({
  ssr: 'data-only',
  component: CourseTimeTrialLeaderboardPage,
})

function CourseTimeTrialLeaderboardPage() {
  const { courseSlug } = Route.useParams()
  const { session } = useAuth()
  const { toast } = useToast()

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<GetCourseLeaderboardResponse | null>(null)
  const [submitModalOpen, setSubmitModalOpen] = useState(false)
  const [evidenceData, setEvidenceData] = useState<EvidenceModalData | null>(null)

  const course = data?.racecourse
  const singleCourseList = useMemo(() => (course ? [course] : []), [course])

  usePageHead({
    title: course ? `${course.name} — Time Trials` : 'Time Trials',
    description: course
      ? `Staff-verified time trial records for ${course.name} (${course.distanceMeters}m ${course.trackType}) on UmaKeiba.`
      : 'Staff-verified time trial records on UmaKeiba.',
    image: course?.thumbnailUrl || undefined,
  })

  useEffect(() => {
    setPage(1)
  }, [courseSlug])

  useEffect(() => {
    let active = true
    const fetchBoard = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await getTimeTrialLeaderboard({ courseSlug, page, pageSize })
        if (active) setData(res)
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load course leaderboard')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void fetchBoard()
    return () => {
      active = false
    }
  }, [courseSlug, page, pageSize])

  const entries = data?.entries ?? []
  const total = data?.total ?? 0

  return (
    <PixelContainer maxWidth="full" padding="none" className="max-w-6xl mx-auto">
      <LeaderboardSubNav active="time-trials" />

      <div className="flex flex-col gap-5">
        <div>
          <Link
            to="/leaderboard/time-trials"
            className="font-pixel text-xs text-retro-cyan hover:underline inline-flex items-center gap-1"
          >
            ← ALL RACECOURSES
          </Link>
        </div>

        {course && (
          <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <PixelSectionHeader title={course.name.toUpperCase()} titleTone="cyan" size="md" className="!w-auto !mb-0" />
                  <PixelBadge tone={course.trackType.toLowerCase() === 'dirt' ? 'gold' : 'green'}>
                    {course.trackType.toUpperCase()} • {course.distanceMeters}M
                  </PixelBadge>
                  {!course.isActive && <PixelBadge tone="neutral">ARCHIVED</PixelBadge>}
                </div>
                {course.description && (
                  <p className="font-sans text-xs sm:text-sm text-retro-muted">{course.description}</p>
                )}
                <div className="flex items-center gap-3 flex-wrap text-xs font-sans text-retro-muted pt-1">
                  {course.location && <span>{course.location}</span>}
                  <span>
                    {course.verifiedRunnerCount}{' '}
                    {course.verifiedRunnerCount === 1 ? 'verified runner' : 'verified runners'}
                  </span>
                  {course.wrTimeFormatted && (
                    <span>
                      WR:{' '}
                      <strong className="font-mono text-retro-gold">{course.wrTimeFormatted}</strong>{' '}
                      ({course.wrUserName})
                    </span>
                  )}
                  {course.vrchatWorldUrl && (
                    <a
                      href={course.vrchatWorldUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-retro-cyan hover:underline font-semibold"
                    >
                      Open VRChat World ↗
                    </a>
                  )}
                </div>
              </div>

              {course.isActive && (
                <div className="shrink-0">
                  {session?.user ? (
                    <PixelButton
                      variant="solid"
                      tone="purple"
                      size="sm"
                      onClick={() => setSubmitModalOpen(true)}
                    >
                      + SUBMIT TIME
                    </PixelButton>
                  ) : (
                    <PixelButton asChild variant="solid" tone="purple" size="sm">
                      <Link to="/auth">SIGN IN TO SUBMIT</Link>
                    </PixelButton>
                  )}
                </div>
              )}
            </div>
          </PixelCard>
        )}

        {loading ? (
          <PixelSkeletonTable rows={8} />
        ) : error ? (
          <PixelEmptyState title="Unable to load racecourse" description={error} />
        ) : entries.length === 0 ? (
          <PixelEmptyState
            title="No verified times yet"
            description="Be the first to submit a verified time trial run for this racecourse!"
          />
        ) : (
          <PixelStack gap={5}>
            <div className="overflow-x-auto border-2 border-retro-border-strong rounded bg-retro-surface">
              <table className="w-full text-left font-sans text-sm border-collapse min-w-[36rem]">
                <thead>
                  <tr className="border-b-2 border-retro-border font-pixel text-xs text-retro-muted bg-retro-bg/60">
                    <th className="p-3 w-20 text-center">RANK</th>
                    <th className="p-3">RUNNER</th>
                    <th className="p-3 text-right">TIME</th>
                    <th className="p-3 text-right">GAP</th>
                    <th className="p-3 text-center">EVIDENCE</th>
                    <th className="p-3 text-right">VERIFIED BY</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-retro-border">
                  {entries.map((e: CourseLeaderboardEntry) => {
                    const targetSlug = e.slug || e.userId
                    const hasVideo = Boolean(e.evidenceUrl)
                    const hasImage = Boolean(e.evidenceImageUrl)
                    const hasEvidence = hasVideo || hasImage
                    return (
                      <tr key={e.submissionId} className="hover:bg-retro-bg/50 transition-colors">
                        <td className="p-3 text-center font-pixel text-sm">
                          <RankBadge rank={e.rank} />
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <img
                              src={e.image || '/fallback_avatar.jpg'}
                              alt={e.name}
                              onError={(ev) => {
                                ev.currentTarget.src = '/fallback_avatar.jpg'
                              }}
                              className="w-7 h-7 rounded-full object-cover border border-retro-border bg-retro-bg shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <Link
                                  to="/$user"
                                  params={{ user: targetSlug }}
                                  className="font-pixel text-xs sm:text-sm font-bold text-retro-primary hover:underline truncate"
                                >
                                  {e.name}
                                </Link>
                                {isSiteStaffRole(e.siteRole) && <StaffIcon size={13} />}
                              </div>
                              {e.slug && (
                                <div className="text-[11px] text-retro-muted">@{e.slug}</div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-3 text-right font-mono text-base font-bold text-retro-gold">
                          {e.timeFormatted}
                        </td>
                        <td className="p-3 text-right font-mono text-xs text-retro-muted">
                          {e.gapMs > 0 ? formatDeltaMs(e.gapMs) : '—'}
                        </td>
                        <td className="p-3 text-center">
                          {hasEvidence ? (
                            <button
                              type="button"
                              onClick={() =>
                                setEvidenceData({
                                  runnerUserId: e.userId,
                                  runnerName: e.name,
                                  runnerSlug: e.slug,
                                  runnerSiteRole: e.siteRole,
                                  timeFormatted: e.timeFormatted,
                                  courseName: course?.name,
                                  evidenceUrl: e.evidenceUrl,
                                  evidenceImageUrl: e.evidenceImageUrl,
                                  notes: e.notes,
                                  reviewedByName: e.reviewedByName,
                                  reviewedBySlug: e.reviewedBySlug,
                                  reviewedAt: e.reviewedAt,
                                })
                              }
                              className="inline-flex items-center gap-1 hover:opacity-80 cursor-pointer"
                            >
                              {hasVideo && <PixelBadge tone="purple">▶ VIDEO</PixelBadge>}
                              {hasImage && <PixelBadge tone="cyan">🖼 PROOF</PixelBadge>}
                            </button>
                          ) : (
                            <span className="font-mono text-xs text-retro-muted">—</span>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <PixelBadge tone="green">
                            ✓ {e.reviewedBySlug ? `@${e.reviewedBySlug}` : e.reviewedByName || 'STAFF'}
                          </PixelBadge>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <Pagination
                page={page}
                pageSize={pageSize}
                total={total}
                onPageChange={setPage}
                onPageSizeChange={(sz) => {
                  setPageSize(sz)
                  setPage(1)
                }}
                variant="pixel"
              />
            </div>
          </PixelStack>
        )}

        {course && (
          <SubmitTimeTrialModal
            open={submitModalOpen}
            onClose={() => setSubmitModalOpen(false)}
            racecourses={singleCourseList}
            defaultCourseId={course.id}
            suppressToast
            onSubmitted={() => {
              toast({ tone: 'green', title: 'Run submitted for staff review!' })
            }}
          />
        )}

        <TimeTrialEvidenceModal
          open={evidenceData !== null}
          onClose={() => setEvidenceData(null)}
          data={evidenceData}
        />
      </div>
    </PixelContainer>
  )
}
