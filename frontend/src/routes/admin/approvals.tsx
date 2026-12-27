import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { Button, CounterLabel, Label, TextInput, UnderlineNav } from '@primer/react'
import {
  CheckIcon,
  LinkExternalIcon,
  OrganizationIcon,
  ShieldIcon,
  StopwatchIcon,
  SyncIcon,
  XIcon,
} from '@primer/octicons-react'
import { useAuth } from '../../hooks/useAuth'
import { requireAdminPanel } from '../../lib/auth-guard'
import { AdminLayout } from './-AdminLayout'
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
import type { teammanager } from '../../lib/client'

export const Route = createFileRoute('/admin/approvals')({
  beforeLoad: async ({ location }) => {
    await requireAdminPanel(location)
  },
  component: AdminApprovalsPage,
})

type QueueFilter = 'ALL' | 'ORGANIZATIONS' | 'TEAMS' | 'TIME_TRIALS'
type TimeTrialStatusView = 'PENDING' | 'APPROVED'

function AdminApprovalsPage() {
  const { session } = useAuth()
  const [orgApps, setOrgApps] = useState<teammanager.OrgApplicationView[]>([])
  const [teamApps, setTeamApps] = useState<teammanager.TeamApplicationView[]>([])
  const [timeTrials, setTimeTrials] = useState<SubmissionView[]>([])
  const [ttPendingCount, setTtPendingCount] = useState(0)
  const [ttStatusView, setTtStatusView] = useState<TimeTrialStatusView>('PENDING')
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({})
  const [expandedEvidenceId, setExpandedEvidenceId] = useState<string | null>(null)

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

  async function fetchQueues(statusView: TimeTrialStatusView = ttStatusView) {
    setLoading(true)
    setError(null)
    try {
      const [appsRes, ttRes] = await Promise.all([
        listAdminApplications(authHeader),
        listAdminTimeTrialQueue({ status: statusView, limit: 50 }),
      ])
      setOrgApps(appsRes.organizations || [])
      setTeamApps(appsRes.teams || [])
      setTimeTrials(ttRes.submissions || [])
      setTtPendingCount(ttRes.pendingCount ?? 0)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load pending approvals queue')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void fetchQueues(ttStatusView)
  }, [authHeader, ttStatusView])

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
      setSuccess(`Application ${action === 'APPROVE' ? 'approved' : 'rejected'} successfully.`)
      void fetchQueues()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to review application')
    } finally {
      setReviewingId(null)
    }
  }

  const handleTimeTrialReview = async (
    sub: SubmissionView,
    action: 'APPROVE' | 'REJECT' | 'REVOKE',
  ) => {
    const note = (rejectNotes[sub.id] || '').trim()
    if ((action === 'REJECT' || action === 'REVOKE') && !note) {
      setError('Please enter a reason before rejecting or revoking a time trial submission.')
      return
    }
    const key = `tt:${sub.id}`
    setReviewingId(key)
    setError(null)
    setSuccess(null)
    try {
      await reviewAdminTimeTrial({
        submissionId: sub.id,
        action,
        reviewNote: note,
      })
      setSuccess(
        action === 'APPROVE'
          ? `Approved ${sub.userName}'s time (${sub.timeFormatted}) on ${sub.racecourseName}.`
          : action === 'REVOKE'
            ? `Revoked ${sub.userName}'s verified record on ${sub.racecourseName}.`
            : `Rejected ${sub.userName}'s submission on ${sub.racecourseName}.`,
      )
      setRejectNotes((prev) => {
        const next = { ...prev }
        delete next[sub.id]
        return next
      })
      void fetchQueues()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to review time trial submission')
    } finally {
      setReviewingId(null)
    }
  }

  const totalPending = (isSiteAdmin ? orgApps.length : 0) + teamApps.length + ttPendingCount

  return (
    <AdminLayout
      title="Application & Record Approvals Queue"
      subtitle="Review pending organization/team applications and verify time trial submissions with evidence."
      breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Approvals' }]}
      actions={
        <Button type="button" leadingVisual={SyncIcon} onClick={() => void fetchQueues()} disabled={loading}>
          Refresh Queue
        </Button>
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
                    {ttStatusView === 'PENDING' ? 'Pending Time Trial Submissions' : 'Approved Time Trial Records'}
                  </h2>
                  <CounterLabel>{timeTrials.length}</CounterLabel>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <Button
                    type="button"
                    size="small"
                    variant={ttStatusView === 'PENDING' ? 'primary' : 'default'}
                    onClick={() => setTtStatusView('PENDING')}
                  >
                    Pending ({ttPendingCount})
                  </Button>
                  <Button
                    type="button"
                    size="small"
                    variant={ttStatusView === 'APPROVED' ? 'primary' : 'default'}
                    onClick={() => setTtStatusView('APPROVED')}
                  >
                    Approved (Revoke)
                  </Button>
                </div>
              </div>

              {timeTrials.length === 0 ? (
                <p style={{ margin: 0, padding: '20px 16px', fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
                  {ttStatusView === 'PENDING'
                    ? 'No pending time trial submissions in queue.'
                    : 'No approved time trial records found.'}
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {timeTrials.map((sub, idx) => {
                    const rowKey = `tt:${sub.id}`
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
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
                          <div style={{ flex: '1 1 360px', minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: '15px' }}>{sub.userName || sub.userId}</strong>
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
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '240px', maxWidth: '320px', flex: '0 1 280px' }}>
                            <TextInput
                              size="small"
                              block
                              placeholder={ttStatusView === 'PENDING' ? 'Note (required if rejecting)...' : 'Reason for revoking...'}
                              value={rejectNotes[sub.id] || ''}
                              onChange={(e) => setRejectNotes((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                            />
                            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                              {ttStatusView === 'PENDING' ? (
                                <>
                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="small"
                                    leadingVisual={CheckIcon}
                                    disabled={reviewingId === rowKey || blockedSelfApprove}
                                    title={blockedSelfApprove ? 'Event admins cannot approve their own submissions' : undefined}
                                    onClick={() => void handleTimeTrialReview(sub, 'APPROVE')}
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="danger"
                                    size="small"
                                    leadingVisual={XIcon}
                                    disabled={reviewingId === rowKey}
                                    onClick={() => void handleTimeTrialReview(sub, 'REJECT')}
                                  >
                                    Reject
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  type="button"
                                  variant="danger"
                                  size="small"
                                  leadingVisual={XIcon}
                                  disabled={reviewingId === rowKey}
                                  onClick={() => void handleTimeTrialReview(sub, 'REVOKE')}
                                >
                                  Revoke Record
                                </Button>
                              )}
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
                  {orgApps.map((app, idx) => (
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
                      }}
                    >
                      <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>{app.name}</h3>
                          <Label variant="accent" size="small">{app.orgType}</Label>
                          <span style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>@{app.slug}</span>
                        </div>
                        <div style={{ marginTop: '8px', fontSize: '13px', display: 'flex', gap: '16px', flexWrap: 'wrap', color: 'var(--fgColor-default, #1f2328)' }}>
                          <span><strong>Discord Invite:</strong> {app.discordInvite}</span>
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
                          disabled={reviewingId === `${app.id}:primary`}
                          onClick={() => void handleReview(app.id, 'ORGANIZATION', 'APPROVE')}
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="small"
                          leadingVisual={XIcon}
                          disabled={reviewingId === `${app.id}:primary`}
                          onClick={() => void handleReview(app.id, 'ORGANIZATION', 'REJECT')}
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  ))}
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
                            disabled={reviewingId === rowKey}
                            onClick={() => void handleReview(app.id, reviewType, 'APPROVE', targetOrgId)}
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            variant="danger"
                            size="small"
                            leadingVisual={XIcon}
                            disabled={reviewingId === rowKey}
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
    </AdminLayout>
  )
}
