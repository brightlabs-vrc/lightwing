import { Link, createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  Button,
  CounterLabel,
  Dialog,
  FormControl,
  Label,
  Textarea,
  TextInput,
  UnderlineNav,
} from '@primer/react'
import {
  ArrowRightIcon,
  CheckIcon,
  LinkExternalIcon,
  OrganizationIcon,
  SearchIcon,
  ShieldIcon,
  StopwatchIcon,
  SyncIcon,
  XIcon,
} from '@primer/octicons-react'
import { useAuth } from '../../hooks/useAuth'
import { requireAdminPanel } from '../../lib/auth-guard'
import { AdminLayout, useAdminLayout } from './-AdminLayout'
import { listAdminApplications, reviewAdminApplication } from '../../lib/admin-api'
import {
  listAdminTimeTrialQueue,
  reviewAdminTimeTrial,
  type SubmissionView,
} from '../../lib/timetrials-api'
import { formatDeltaMs, getVideoEmbedUrl } from '../../lib/time-format'
import { formatLocalDateTime } from '../../lib/datetime'
import { AlertBanner } from '../../components/AlertBanner'
import { PrimerSkeletonList } from '../../components/LoadingSkeleton'
import { UserLink } from '../../components/UserLink'
import type { teammanager } from '../../lib/client'

export const Route = createFileRoute('/admin/approvals')({
  beforeLoad: async ({ location }) => {
    await requireAdminPanel(location)
  },
  component: AdminApprovalsPage,
})

type QueueFilter = 'ALL' | 'ORGANIZATIONS' | 'TEAMS' | 'TIME_TRIALS'

function toExternalUrl(raw: string): string {
  const trimmed = raw.trim()
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (trimmed.startsWith('discord.gg/') || trimmed.startsWith('discord.com/')) {
    return `https://${trimmed}`
  }
  return `https://discord.gg/${trimmed}`
}

function AdminApprovalsPage() {
  const { session } = useAuth()
  const { refreshPendingCounts } = useAdminLayout()
  const [orgApps, setOrgApps] = useState<teammanager.OrgApplicationView[]>([])
  const [teamApps, setTeamApps] = useState<teammanager.TeamApplicationView[]>([])
  const [timeTrials, setTimeTrials] = useState<SubmissionView[]>([])
  const [ttPendingCount, setTtPendingCount] = useState(0)
  const [ttSearch, setTtSearch] = useState('')
  const [expandedEvidenceId, setExpandedEvidenceId] = useState<string | null>(null)

  const [rejectTarget, setRejectTarget] = useState<SubmissionView | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectValidationError, setRejectValidationError] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const [filter, setFilter] = useState<QueueFilter>('ALL')

  const isSiteAdmin = session?.user.siteRole === 'SITE_ADMIN'
  const currentUserId = session?.user.id

  const authHeader = useMemo(() => {
    const token = session?.session.token
    return token ? `Bearer ${token}` : ''
  }, [session?.session.token])

  async function fetchQueues() {
    setLoading(true)
    setError(null)
    try {
      const [appsRes, ttRes] = await Promise.all([
        listAdminApplications(authHeader),
        listAdminTimeTrialQueue({ status: 'PENDING', limit: 50 }),
      ])
      setOrgApps(appsRes.organizations || [])
      setTeamApps(appsRes.teams || [])
      setTimeTrials(ttRes.submissions || [])
      setTtPendingCount(ttRes.pendingCount ?? (ttRes.submissions?.length ?? 0))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load pending approvals queue')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void fetchQueues()
  }, [authHeader])

  const handleReview = async (
    id: string,
    type: 'ORGANIZATION' | 'TEAM' | 'TEAM_ORG',
    action: 'APPROVE' | 'REJECT',
    organizationId?: string,
  ) => {
    const key = `${id}:${organizationId ?? 'primary'}`
    setReviewingId(key)
    setError(null)
    setSuccess(null)
    try {
      await reviewAdminApplication(id, type, action, authHeader, organizationId)
      if (type === 'ORGANIZATION') {
        setOrgApps((prev) => prev.filter((item) => item.id !== id))
      } else {
        setTeamApps((prev) =>
          prev.filter(
            (item) =>
              !(
                item.id === id &&
                (item.targetOrganization?.id ?? undefined) === organizationId
              ),
          ),
        )
      }
      setSuccess(`Application ${action === 'APPROVE' ? 'approved' : 'rejected'} successfully.`)
      await refreshPendingCounts()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to review application')
    } finally {
      setReviewingId(null)
    }
  }

  const handleApproveTimeTrial = async (sub: SubmissionView) => {
    const key = `tt:${sub.id}`
    setReviewingId(key)
    setError(null)
    setSuccess(null)
    try {
      await reviewAdminTimeTrial({
        submissionId: sub.id,
        action: 'APPROVE',
        reviewNote: '',
      })
      setTimeTrials((prev) => prev.filter((item) => item.id !== sub.id))
      setTtPendingCount((prev) => Math.max(0, prev - 1))
      if (expandedEvidenceId === sub.id) {
        setExpandedEvidenceId(null)
      }
      setSuccess(`Approved ${sub.userName}'s time (${sub.timeFormatted}) on ${sub.racecourseName}.`)
      await refreshPendingCounts()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to approve time trial submission')
    } finally {
      setReviewingId(null)
    }
  }

  const openRejectDialog = (sub: SubmissionView) => {
    setRejectTarget(sub)
    setRejectReason('')
    setRejectValidationError(null)
  }

  const closeRejectDialog = () => {
    if (rejectTarget && reviewingId === `tt:${rejectTarget.id}`) return
    setRejectTarget(null)
    setRejectReason('')
    setRejectValidationError(null)
  }

  const handleConfirmRejectTimeTrial = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!rejectTarget) return
    const trimmed = rejectReason.trim()
    if (!trimmed) {
      setRejectValidationError('A rejection reason is required so the runner knows why their submission was declined.')
      return
    }
    const sub = rejectTarget
    const key = `tt:${sub.id}`
    setReviewingId(key)
    setRejectValidationError(null)
    setError(null)
    setSuccess(null)
    try {
      await reviewAdminTimeTrial({
        submissionId: sub.id,
        action: 'REJECT',
        reviewNote: trimmed,
      })
      setTimeTrials((prev) => prev.filter((item) => item.id !== sub.id))
      setTtPendingCount((prev) => Math.max(0, prev - 1))
      if (expandedEvidenceId === sub.id) {
        setExpandedEvidenceId(null)
      }
      setRejectTarget(null)
      setRejectReason('')
      setSuccess(`Rejected ${sub.userName}'s submission on ${sub.racecourseName}.`)
      await refreshPendingCounts()
    } catch (cause) {
      setRejectValidationError(
        cause instanceof Error ? cause.message : 'Failed to reject time trial submission',
      )
    } finally {
      setReviewingId(null)
    }
  }

  const filteredTimeTrials = useMemo(() => {
    const q = ttSearch.trim().toLowerCase()
    if (!q) return timeTrials
    return timeTrials.filter(
      (sub) =>
        (sub.userName || '').toLowerCase().includes(q) ||
        (sub.userSlug || '').toLowerCase().includes(q) ||
        (sub.racecourseName || '').toLowerCase().includes(q) ||
        (sub.racecourseTrackType || '').toLowerCase().includes(q),
    )
  }, [timeTrials, ttSearch])

  const totalPending = (isSiteAdmin ? orgApps.length : 0) + teamApps.length + ttPendingCount

  return (
    <AdminLayout
      title="Pending Approvals Queue"
      subtitle="Triage pending organization/team applications and verify incoming time trial submissions."
      breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Approvals' }]}
      actions={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link to="/admin/racecourses" style={{ textDecoration: 'none' }}>
            <Button type="button" trailingVisual={ArrowRightIcon}>
              Manage Course Records in Racecourses
            </Button>
          </Link>
          <Button type="button" leadingVisual={SyncIcon} onClick={() => void fetchQueues()} disabled={loading}>
            Refresh Queue
          </Button>
        </div>
      }
    >
      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {success && <AlertBanner variant="success">{success}</AlertBanner>}

      <div style={{ marginBottom: '20px' }}>
        <UnderlineNav aria-label="Approvals Queue Filter">
          <UnderlineNav.Item
            aria-current={filter === 'ALL' ? 'page' : undefined}
            counter={totalPending}
            onSelect={(e) => {
              e.preventDefault()
              setFilter('ALL')
            }}
          >
            All Pending
          </UnderlineNav.Item>
          <UnderlineNav.Item
            aria-current={filter === 'TIME_TRIALS' ? 'page' : undefined}
            icon={StopwatchIcon}
            counter={ttPendingCount}
            onSelect={(e) => {
              e.preventDefault()
              setFilter('TIME_TRIALS')
            }}
          >
            Time Trials
          </UnderlineNav.Item>
          {isSiteAdmin && (
            <UnderlineNav.Item
              aria-current={filter === 'ORGANIZATIONS' ? 'page' : undefined}
              icon={OrganizationIcon}
              counter={orgApps.length}
              onSelect={(e) => {
                e.preventDefault()
                setFilter('ORGANIZATIONS')
              }}
            >
              Organizations
            </UnderlineNav.Item>
          )}
          <UnderlineNav.Item
            aria-current={filter === 'TEAMS' ? 'page' : undefined}
            icon={ShieldIcon}
            counter={teamApps.length}
            onSelect={(e) => {
              e.preventDefault()
              setFilter('TEAMS')
            }}
          >
            Competitive Teams
          </UnderlineNav.Item>
        </UnderlineNav>
      </div>

      {loading ? (
        <PrimerSkeletonList count={3} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Time Trial Verification Queue */}
          {(filter === 'ALL' || filter === 'TIME_TRIALS') && (
            <section className="primer-box">
              <div
                className="primer-box-header"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <StopwatchIcon size={16} />
                  <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>
                    Pending Time Trial Submissions
                  </h2>
                  <CounterLabel>{ttPendingCount}</CounterLabel>
                </div>
                <div style={{ width: '260px', maxWidth: '100%' }}>
                  <TextInput
                    size="small"
                    block
                    leadingVisual={SearchIcon}
                    placeholder="Filter by runner or course..."
                    value={ttSearch}
                    onChange={(e) => setTtSearch(e.target.value)}
                  />
                </div>
              </div>

              {filteredTimeTrials.length === 0 ? (
                <p style={{ margin: 0, padding: '20px 16px', fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
                  {timeTrials.length === 0
                    ? 'No pending time trial submissions in queue.'
                    : `No pending submissions matching "${ttSearch}".`}
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {filteredTimeTrials.map((sub, idx) => {
                    const rowKey = `tt:${sub.id}`
                    const isBusy = reviewingId === rowKey
                    const isSelf = sub.userId === currentUserId
                    const blockedSelfApprove = isSelf && !isSiteAdmin
                    const embedUrl = getVideoEmbedUrl(sub.evidenceUrl)
                    const isExpanded = expandedEvidenceId === sub.id
                    const wrDelta = sub.currentWrMs != null ? sub.timeMs - sub.currentWrMs : null
                    const pbDelta = sub.userPbMs != null ? sub.timeMs - sub.userPbMs : null

                    return (
                      <div
                        key={sub.id}
                        style={{
                          padding: '16px',
                          borderTop: idx === 0 ? 'none' : '1px solid var(--borderColor-muted, #d8dee4)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '12px',
                          opacity: isBusy ? 0.65 : 1,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
                          <div style={{ flex: '1 1 360px', minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <UserLink
                                admin
                                userId={sub.userId}
                                name={sub.userName || sub.userId}
                                slug={sub.userSlug}
                              />
                              {sub.userSlug && (
                                <span style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>@{sub.userSlug}</span>
                              )}
                              <Label variant={sub.racecourseTrackType.toLowerCase() === 'dirt' ? 'attention' : 'success'} size="small">
                                {sub.racecourseName} • {sub.racecourseTrackType} {sub.racecourseDistanceMeters}m
                              </Label>
                              <Label variant="accent" size="small">
                                {sub.timeFormatted}
                              </Label>
                            </div>

                            <div style={{ marginTop: '6px', fontSize: '12px', display: 'flex', gap: '14px', flexWrap: 'wrap', color: 'var(--fgColor-muted, #636c76)' }}>
                              <span>
                                <strong>Current WR:</strong>{' '}
                                {sub.currentWrFormatted ? (
                                  <>
                                    <code>{sub.currentWrFormatted}</code>{' '}
                                    {wrDelta !== null && (
                                      <span style={{ color: wrDelta < 0 ? '#cf222e' : undefined, fontWeight: wrDelta < 0 ? 600 : 400 }}>
                                        ({wrDelta < 0 ? 'NEW WR ' : ''}{formatDeltaMs(wrDelta)})
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  'None yet (would set WR)'
                                )}
                              </span>
                              <span>
                                <strong>Runner PB:</strong>{' '}
                                {sub.userPbFormatted ? (
                                  <>
                                    <code>{sub.userPbFormatted}</code>{' '}
                                    {pbDelta !== null && `(${formatDeltaMs(pbDelta)})`}
                                  </>
                                ) : (
                                  'First verified run'
                                )}
                              </span>
                              <span>
                                <strong>Submitted:</strong> {formatLocalDateTime(sub.createdAt)}
                              </span>
                            </div>

                            {sub.notes && (
                              <p style={{ margin: '6px 0 0', fontSize: '13px', color: 'var(--fgColor-default, #1f2328)' }}>
                                <strong>Notes:</strong> {sub.notes}
                              </p>
                            )}

                            {/* Evidence links + toggle */}
                            <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: '12px' }}>
                              {sub.evidenceUrl && (
                                <a
                                  href={sub.evidenceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#0969da', fontWeight: 600 }}
                                >
                                  Video Evidence <LinkExternalIcon size={12} />
                                </a>
                              )}
                              {sub.evidenceImageUrl && (
                                <a
                                  href={sub.evidenceImageUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#0969da', fontWeight: 600 }}
                                >
                                  Screenshot Evidence <LinkExternalIcon size={12} />
                                </a>
                              )}
                              {(embedUrl || sub.evidenceImageUrl) && (
                                <Button
                                  type="button"
                                  size="small"
                                  onClick={() => setExpandedEvidenceId(isExpanded ? null : sub.id)}
                                >
                                  {isExpanded ? 'Hide Preview' : 'Preview Evidence'}
                                </Button>
                              )}
                            </div>
                          </div>

                          {/* Review actions */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'flex-end', flexShrink: 0 }}>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                              <Button
                                type="button"
                                variant="primary"
                                size="small"
                                leadingVisual={CheckIcon}
                                disabled={isBusy || blockedSelfApprove}
                                title={blockedSelfApprove ? 'Event admins cannot approve their own submissions' : undefined}
                                onClick={() => void handleApproveTimeTrial(sub)}
                              >
                                {isBusy ? 'Approving...' : 'Approve'}
                              </Button>
                              <Button
                                type="button"
                                variant="danger"
                                size="small"
                                leadingVisual={XIcon}
                                disabled={isBusy}
                                onClick={() => openRejectDialog(sub)}
                              >
                                Reject
                              </Button>
                            </div>
                            {blockedSelfApprove && (
                              <span style={{ fontSize: '11px', color: 'var(--fgColor-muted, #636c76)', textAlign: 'right' }}>
                                Another staff member must approve your own run.
                              </span>
                            )}
                          </div>
                        </div>

                        {isExpanded && (
                          <div
                            style={{
                              padding: '12px',
                              borderRadius: '6px',
                              background: 'var(--bgColor-muted, #f6f8fa)',
                              border: '1px solid var(--borderColor-muted, #d8dee4)',
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                              gap: '12px',
                            }}
                          >
                            {embedUrl && (
                              <iframe
                                src={embedUrl}
                                title={`Video evidence for ${sub.id}`}
                                style={{ width: '100%', aspectRatio: '16 / 9', border: 'none', borderRadius: '4px' }}
                                allowFullScreen
                              />
                            )}
                            {sub.evidenceImageUrl && (
                              <img
                                src={sub.evidenceImageUrl}
                                alt={`Screenshot evidence by ${sub.userName}`}
                                style={{ width: '100%', maxHeight: '320px', objectFit: 'contain', borderRadius: '4px', background: '#000' }}
                              />
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* Organization Applications (SITE_ADMIN only) */}
          {isSiteAdmin && (filter === 'ALL' || filter === 'ORGANIZATIONS') && (
            <section className="primer-box">
              <div className="primer-box-header" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <OrganizationIcon size={16} />
                <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Pending Organization Applications</h2>
                <CounterLabel>{orgApps.length}</CounterLabel>
              </div>

              {orgApps.length === 0 ? (
                <p style={{ margin: 0, padding: '20px 16px', fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
                  No pending organization applications in queue.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {orgApps.map((app, idx) => {
                    const rowKey = `${app.id}:primary`
                    const isBusy = reviewingId === rowKey
                    return (
                      <div
                        key={app.id}
                        style={{
                          padding: '16px',
                          borderTop: idx === 0 ? 'none' : '1px solid var(--borderColor-muted, #d8dee4)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '16px',
                          flexWrap: 'wrap',
                          opacity: isBusy ? 0.65 : 1,
                        }}
                      >
                        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>{app.name}</h3>
                            <Label variant="accent" size="small">{app.orgType}</Label>
                            <span style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>@{app.slug}</span>
                          </div>
                          <div style={{ marginTop: '8px', fontSize: '13px', display: 'flex', gap: '16px', flexWrap: 'wrap', color: 'var(--fgColor-default, #1f2328)' }}>
                            <span>
                              <strong>Discord Invite:</strong>{' '}
                              {app.discordInvite ? (
                                <a
                                  href={toExternalUrl(app.discordInvite)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--fgColor-accent, #0969da)' }}
                                >
                                  {app.discordInvite} <LinkExternalIcon size={12} />
                                </a>
                              ) : (
                                '—'
                              )}
                            </span>
                            <span><strong>VRChat Group ID:</strong> <code>{app.vrchatGroupId}</code></span>
                          </div>
                          {app.members && app.members.length > 0 && (
                            <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>
                              <strong>Staff Roster ({app.members.length}):</strong> {app.members.map((m) => m.name).join(', ')}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                          <Button
                            type="button"
                            variant="primary"
                            size="small"
                            leadingVisual={CheckIcon}
                            disabled={isBusy}
                            onClick={() => void handleReview(app.id, 'ORGANIZATION', 'APPROVE')}
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            variant="danger"
                            size="small"
                            leadingVisual={XIcon}
                            disabled={isBusy}
                            onClick={() => void handleReview(app.id, 'ORGANIZATION', 'REJECT')}
                          >
                            Reject
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* Team Applications (SITE_ADMIN and EVENT_ADMIN) */}
          {(filter === 'ALL' || filter === 'TEAMS') && (
            <section className="primer-box">
              <div className="primer-box-header" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldIcon size={16} />
                <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Pending Competitive Team Applications</h2>
                <CounterLabel>{teamApps.length}</CounterLabel>
              </div>

              {teamApps.length === 0 ? (
                <p style={{ margin: 0, padding: '20px 16px', fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
                  No pending team applications in queue.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {teamApps.map((app, idx) => {
                    const isAffiliation = app.applicationType === 'ORG_AFFILIATION' && !!app.targetOrganization?.id
                    const targetOrgId = isAffiliation ? app.targetOrganization?.id : undefined
                    const reviewType: 'TEAM' | 'TEAM_ORG' = isAffiliation ? 'TEAM_ORG' : 'TEAM'
                    const rowKey = `${app.id}:${targetOrgId ?? 'primary'}`
                    const isBusy = reviewingId === rowKey
                    return (
                      <div
                        key={rowKey}
                        style={{
                          padding: '16px',
                          borderTop: idx === 0 ? 'none' : '1px solid var(--borderColor-muted, #d8dee4)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '16px',
                          flexWrap: 'wrap',
                          opacity: isBusy ? 0.65 : 1,
                        }}
                      >
                        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>{app.name}</h3>
                            <Label variant={isAffiliation ? 'attention' : 'secondary'} size="small">
                              {isAffiliation ? 'ORG AFFILIATION' : 'NEW TEAM'}
                            </Label>
                            <span style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>@{app.slug}</span>
                          </div>
                          <div style={{ marginTop: '8px', fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {isAffiliation && app.targetOrganization && (
                              <div>
                                <strong>Applying to Organization:</strong> {app.targetOrganization.name} (@{app.targetOrganization.slug})
                              </div>
                            )}
                            {app.primaryOrganization?.name && (
                              <div>
                                <strong>Primary Organization:</strong> {app.primaryOrganization.name} (@{app.primaryOrganization.slug})
                              </div>
                            )}
                            {app.secondaryOrganizations && app.secondaryOrganizations.length > 0 && (
                              <div>
                                <strong>Secondary Organizations:</strong> {app.secondaryOrganizations.map((s) => s.name).join(', ')}
                              </div>
                            )}
                            {app.members && app.members.length > 0 && (
                              <div style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>
                                <strong>Preliminary Roster ({app.members.length}):</strong> {app.members.map((m) => m.name).join(', ')}
                              </div>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                          <Button
                            type="button"
                            variant="primary"
                            size="small"
                            leadingVisual={CheckIcon}
                            disabled={isBusy}
                            onClick={() => void handleReview(app.id, reviewType, 'APPROVE', targetOrgId)}
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            variant="danger"
                            size="small"
                            leadingVisual={XIcon}
                            disabled={isBusy}
                            onClick={() => void handleReview(app.id, reviewType, 'REJECT', targetOrgId)}
                          >
                            Reject
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Focused Rejection Reason Dialog */}
      {rejectTarget && (
        <Dialog
          title={`Reject Time Trial — ${rejectTarget.userName || rejectTarget.userId}`}
          onClose={closeRejectDialog}
          width="medium"
        >
          <form onSubmit={(e) => void handleConfirmRejectTimeTrial(e)}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
                Course: <strong>{rejectTarget.racecourseName}</strong> · Time:{' '}
                <code>{rejectTarget.timeFormatted}</code>
              </div>

              <FormControl required>
                <FormControl.Label>Rejection Reason</FormControl.Label>
                <Textarea
                  block
                  rows={3}
                  autoFocus
                  value={rejectReason}
                  onChange={(e) => {
                    setRejectReason(e.target.value)
                    if (rejectValidationError) setRejectValidationError(null)
                  }}
                  placeholder="Explain why this submission is being rejected (e.g. missing timer, cropped screenshot, wrong course)..."
                  disabled={reviewingId === `tt:${rejectTarget.id}`}
                />
                {rejectValidationError && (
                  <FormControl.Validation variant="error">{rejectValidationError}</FormControl.Validation>
                )}
              </FormControl>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '8px',
                  paddingTop: '10px',
                  borderTop: '1px solid var(--borderColor-muted, #d8dee4)',
                }}
              >
                <Button
                  type="button"
                  onClick={closeRejectDialog}
                  disabled={reviewingId === `tt:${rejectTarget.id}`}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  disabled={reviewingId === `tt:${rejectTarget.id}`}
                >
                  {reviewingId === `tt:${rejectTarget.id}` ? 'Rejecting...' : 'Confirm Rejection'}
                </Button>
              </div>
            </div>
          </form>
        </Dialog>
      )}
    </AdminLayout>
  )
}
