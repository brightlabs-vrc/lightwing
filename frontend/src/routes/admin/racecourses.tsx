import { Link, createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Button,
  CounterLabel,
  Dialog,
  FormControl,
  Label,
  SegmentedControl,
  Select,
  Textarea,
  TextInput,
  UnderlineNav,
} from '@primer/react'
import {
  ArchiveIcon,
  CheckIcon,
  LinkExternalIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  StopwatchIcon,
  SyncIcon,
  TrashIcon,
  UndoIcon,
  XIcon,
} from '@primer/octicons-react'
import { useAuth } from '../../hooks/useAuth'
import { requireAdminPanel } from '../../lib/auth-guard'
import { AdminLayout, useAdminLayout } from './-AdminLayout'
import { AlertBanner } from '../../components/AlertBanner'
import { PrimerSkeletonList } from '../../components/LoadingSkeleton'
import { AdminWebPUploadButton } from '../../components/admin/AdminWebPUploadButton'
import { DangerZoneDeleteDialog } from '../../components/DangerZoneDeleteDialog'
import { UserLink } from '../../components/UserLink'
import { formatDeltaMs, getVideoEmbedUrl } from '../../lib/time-format'
import { formatLocalDateTime } from '../../lib/datetime'
import {
  createRacecourse,
  deleteRacecourse,
  listAdminTimeTrialQueue,
  listRacecourses,
  reviewAdminTimeTrial,
  updateRacecourse,
  type RacecourseView,
  type SubmissionView,
} from '../../lib/timetrials-api'

export const Route = createFileRoute('/admin/racecourses')({
  beforeLoad: async ({ location }) => {
    await requireAdminPanel(location)
  },
  component: AdminRacecoursesPage,
})

interface CourseFormState {
  name: string
  slug: string
  location: string
  distanceMeters: string
  trackType: 'Turf' | 'Dirt'
  vrchatWorldUrl: string
  thumbnailUrl: string
  description: string
}

const emptyForm: CourseFormState = {
  name: '',
  slug: '',
  location: '',
  distanceMeters: '2000',
  trackType: 'Turf',
  vrchatWorldUrl: '',
  thumbnailUrl: '',
  description: '',
}

type CourseStatusFilter = 'ALL' | 'ACTIVE' | 'ARCHIVED'
type RecordTabStatus = 'APPROVED' | 'PENDING' | 'REJECTED'

function AdminRacecoursesPage() {
  const { session } = useAuth()
  const { refreshPendingCounts } = useAdminLayout()
  const isSiteAdmin = session?.user.siteRole === 'SITE_ADMIN'
  const currentUserId = session?.user.id

  // Racecourses list state
  const [courses, setCourses] = useState<RacecourseView[]>([])
  const [loadingCourses, setLoadingCourses] = useState(true)
  const [courseSearch, setCourseSearch] = useState('')
  const [courseFilter, setCourseFilter] = useState<CourseStatusFilter>('ALL')
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null)

  // Banners
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  // Create / Edit Course Dialog state
  const [courseDialogOpen, setCourseDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<CourseFormState>(emptyForm)
  const [formError, setFormError] = useState<string | null>(null)
  const [savingCourse, setSavingCourse] = useState(false)

  // Archive / Delete state
  const [togglingArchiveId, setTogglingArchiveId] = useState<string | null>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)

  // Selected course records state
  const [recordTab, setRecordTab] = useState<RecordTabStatus>('APPROVED')
  const [runnerSearchInput, setRunnerSearchInput] = useState('')
  const [debouncedRunnerSearch, setDebouncedRunnerSearch] = useState('')
  const [records, setRecords] = useState<SubmissionView[]>([])
  const [tabCounts, setTabCounts] = useState<{ APPROVED: number; PENDING: number; REJECTED: number }>({
    APPROVED: 0,
    PENDING: 0,
    REJECTED: 0,
  })
  const [loadingRecords, setLoadingRecords] = useState(false)
  const [expandedEvidenceId, setExpandedEvidenceId] = useState<string | null>(null)
  const [busyRecordId, setBusyRecordId] = useState<string | null>(null)

  // Reject / Revoke Dialog state
  const [reasonTarget, setReasonTarget] = useState<{
    sub: SubmissionView
    action: 'REJECT' | 'REVOKE'
  } | null>(null)
  const [reasonText, setReasonText] = useState('')
  const [reasonValidationError, setReasonValidationError] = useState<string | null>(null)

  // Debounce runner search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedRunnerSearch(runnerSearchInput.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [runnerSearchInput])

  const loadCourses = useCallback(async (preferredSelectId?: string | null) => {
    setLoadingCourses(true)
    setError(null)
    try {
      const res = await listRacecourses({ includeInactive: true })
      const list = res.racecourses || []
      setCourses(list)
      setSelectedCourseId((prev) => {
        const target = preferredSelectId ?? prev
        if (target && list.some((c) => c.id === target)) {
          return target
        }
        return list[0]?.id ?? null
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to load racecourses')
    } finally {
      setLoadingCourses(false)
    }
  }, [])

  useEffect(() => {
    void loadCourses()
  }, [loadCourses])

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? null,
    [courses, selectedCourseId],
  )

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase()
    return courses.filter((c) => {
      if (courseFilter === 'ACTIVE' && !c.isActive) return false
      if (courseFilter === 'ARCHIVED' && c.isActive) return false
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        (c.location || '').toLowerCase().includes(q) ||
        c.trackType.toLowerCase().includes(q)
      )
    })
  }, [courses, courseSearch, courseFilter])

  // Load tab counts whenever selected course changes
  const loadCourseTabCounts = useCallback(async (courseId: string) => {
    try {
      const [approvedRes, pendingRes, rejectedRes] = await Promise.all([
        listAdminTimeTrialQueue({ status: 'APPROVED', racecourseId: courseId, limit: 200 }),
        listAdminTimeTrialQueue({ status: 'PENDING', racecourseId: courseId, limit: 200 }),
        listAdminTimeTrialQueue({ status: 'REJECTED', racecourseId: courseId, limit: 200 }),
      ])
      setTabCounts({
        APPROVED: approvedRes.submissions?.length ?? 0,
        PENDING: pendingRes.submissions?.length ?? 0,
        REJECTED: rejectedRes.submissions?.length ?? 0,
      })
    } catch {
      // non-fatal count refresh
    }
  }, [])

  // Load records for the active tab & search
  const loadRecords = useCallback(async () => {
    if (!selectedCourseId) {
      setRecords([])
      return
    }
    setLoadingRecords(true)
    try {
      const res = await listAdminTimeTrialQueue({
        status: recordTab,
        racecourseId: selectedCourseId,
        search: debouncedRunnerSearch || undefined,
        limit: 100,
      })
      const list = res.submissions || []
      setRecords(list)
      if (!debouncedRunnerSearch) {
        setTabCounts((prev) => ({
          ...prev,
          [recordTab]: list.length,
        }))
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to load course records')
    } finally {
      setLoadingRecords(false)
    }
  }, [selectedCourseId, recordTab, debouncedRunnerSearch])

  useEffect(() => {
    if (selectedCourseId) {
      setExpandedEvidenceId(null)
      void loadCourseTabCounts(selectedCourseId)
    }
  }, [selectedCourseId, loadCourseTabCounts])

  useEffect(() => {
    void loadRecords()
  }, [loadRecords])

  // Course CRUD handlers
  function openCreateDialog() {
    setEditingId(null)
    setForm(emptyForm)
    setFormError(null)
    setCourseDialogOpen(true)
  }

  function openEditDialog(c: RacecourseView) {
    setEditingId(c.id)
    setForm({
      name: c.name,
      slug: c.slug,
      location: c.location || '',
      distanceMeters: String(c.distanceMeters),
      trackType: c.trackType.toLowerCase() === 'dirt' ? 'Dirt' : 'Turf',
      vrchatWorldUrl: c.vrchatWorldUrl || '',
      thumbnailUrl: c.thumbnailUrl || '',
      description: c.description || '',
    })
    setFormError(null)
    setCourseDialogOpen(true)
  }

  function closeCourseDialog() {
    if (savingCourse) return
    setCourseDialogOpen(false)
    setFormError(null)
  }

  async function handleSaveCourse(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    setError(null)
    setSuccess(null)

    const dist = Number(form.distanceMeters)
    if (!form.name.trim()) {
      setFormError('Racecourse name is required.')
      return
    }
    if (!Number.isInteger(dist) || dist <= 0) {
      setFormError('Distance must be a positive integer in meters.')
      return
    }

    setSavingCourse(true)
    try {
      let saved: RacecourseView
      if (editingId) {
        saved = await updateRacecourse({
          id: editingId,
          name: form.name.trim(),
          slug: form.slug.trim() || undefined,
          location: form.location.trim(),
          distanceMeters: dist,
          trackType: form.trackType,
          vrchatWorldUrl: form.vrchatWorldUrl.trim(),
          thumbnailUrl: form.thumbnailUrl.trim(),
          description: form.description.trim(),
        })
        setSuccess(`Updated racecourse "${saved.name}".`)
      } else {
        saved = await createRacecourse({
          name: form.name.trim(),
          slug: form.slug.trim() || undefined,
          location: form.location.trim(),
          distanceMeters: dist,
          trackType: form.trackType,
          vrchatWorldUrl: form.vrchatWorldUrl.trim() || undefined,
          thumbnailUrl: form.thumbnailUrl.trim() || undefined,
          description: form.description.trim(),
        })
        setSuccess(`Created racecourse "${saved.name}".`)
      }
      setCourseDialogOpen(false)
      setEditingId(null)
      setForm(emptyForm)
      await loadCourses(saved.id)
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Failed to save racecourse')
    } finally {
      setSavingCourse(false)
    }
  }

  async function handleToggleActive(c: RacecourseView) {
    setTogglingArchiveId(c.id)
    setError(null)
    setSuccess(null)
    try {
      await updateRacecourse({ id: c.id, isActive: !c.isActive })
      setSuccess(`Racecourse "${c.name}" ${c.isActive ? 'archived' : 'restored'}.`)
      await loadCourses(c.id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to update racecourse status')
    } finally {
      setTogglingArchiveId(null)
    }
  }

  async function handleConfirmDeleteCourse() {
    if (!selectedCourse) return
    const name = selectedCourse.name
    await deleteRacecourse(selectedCourse.id)
    setSuccess(`Racecourse "${name}" permanently deleted.`)
    setDeleteDialogOpen(false)
    await loadCourses(null)
  }

  // Record moderation handlers
  async function handleApproveRecord(sub: SubmissionView) {
    setBusyRecordId(sub.id)
    setError(null)
    setSuccess(null)
    try {
      await reviewAdminTimeTrial({
        submissionId: sub.id,
        action: 'APPROVE',
        reviewNote: '',
      })
      setRecords((prev) => prev.filter((r) => r.id !== sub.id))
      setTabCounts((prev) => ({
        ...prev,
        PENDING: Math.max(0, prev.PENDING - 1),
        APPROVED: prev.APPROVED + 1,
      }))
      if (expandedEvidenceId === sub.id) setExpandedEvidenceId(null)
      setSuccess(`Approved ${sub.userName}'s time (${sub.timeFormatted}).`)
      await Promise.all([refreshPendingCounts(), loadCourses(selectedCourseId)])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to approve submission')
    } finally {
      setBusyRecordId(null)
    }
  }

  function openReasonDialog(sub: SubmissionView, action: 'REJECT' | 'REVOKE') {
    setReasonTarget({ sub, action })
    setReasonText('')
    setReasonValidationError(null)
  }

  function closeReasonDialog() {
    if (reasonTarget && busyRecordId === reasonTarget.sub.id) return
    setReasonTarget(null)
    setReasonText('')
    setReasonValidationError(null)
  }

  async function handleConfirmReasonAction(e: React.FormEvent) {
    e.preventDefault()
    if (!reasonTarget) return
    const trimmed = reasonText.trim()
    if (!trimmed) {
      setReasonValidationError(
        `A reason is required before ${reasonTarget.action === 'REVOKE' ? 'revoking' : 'rejecting'} this record.`,
      )
      return
    }
    const { sub, action } = reasonTarget
    setBusyRecordId(sub.id)
    setReasonValidationError(null)
    setError(null)
    setSuccess(null)
    try {
      await reviewAdminTimeTrial({
        submissionId: sub.id,
        action,
        reviewNote: trimmed,
      })
      setRecords((prev) => prev.filter((r) => r.id !== sub.id))
      setTabCounts((prev) => ({
        ...prev,
        [recordTab]: Math.max(0, prev[recordTab] - 1),
        REJECTED: prev.REJECTED + 1,
      }))
      if (expandedEvidenceId === sub.id) setExpandedEvidenceId(null)
      setReasonTarget(null)
      setReasonText('')
      setSuccess(
        action === 'REVOKE'
          ? `Revoked ${sub.userName}'s verified record (${sub.timeFormatted}).`
          : `Rejected ${sub.userName}'s submission (${sub.timeFormatted}).`,
      )
      await Promise.all([refreshPendingCounts(), loadCourses(selectedCourseId)])
    } catch (cause) {
      setReasonValidationError(
        cause instanceof Error ? cause.message : 'Failed to update submission',
      )
    } finally {
      setBusyRecordId(null)
    }
  }

  // Sort verified records fastest-first for rank display
  const displayedRecords = useMemo(() => {
    if (recordTab !== 'APPROVED') return records
    return [...records].sort((a, b) => a.timeMs - b.timeMs)
  }, [records, recordTab])

  const fastestMs = useMemo(() => {
    if (recordTab !== 'APPROVED' || displayedRecords.length === 0) return null
    return displayedRecords[0].timeMs
  }, [recordTab, displayedRecords])

  return (
    <AdminLayout
      title="Racecourses & Records"
      subtitle="Manage time trial racecourses, verify pending submissions, and moderate verified course leaderboards."
      breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Racecourses' }]}
      actions={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Button
            type="button"
            leadingVisual={SyncIcon}
            onClick={() => {
              void loadCourses(selectedCourseId)
              if (selectedCourseId) {
                void loadCourseTabCounts(selectedCourseId)
                void loadRecords()
              }
            }}
            disabled={loadingCourses}
          >
            Refresh
          </Button>
          <Button type="button" variant="primary" leadingVisual={PlusIcon} onClick={openCreateDialog}>
            New Racecourse
          </Button>
        </div>
      }
    >
      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {success && <AlertBanner variant="success">{success}</AlertBanner>}

      {loadingCourses ? (
        <PrimerSkeletonList count={4} />
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: '20px',
            alignItems: 'start',
          }}
        >
          {/* Left Pane: Searchable Racecourse Selector */}
          <section
            className="primer-box"
            style={{ gridColumn: 'span 1', maxWidth: '100%' }}
          >
            <div
              className="primer-box-header"
              style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <StopwatchIcon size={16} />
                  <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Racecourses</h2>
                  <CounterLabel>{filteredCourses.length}</CounterLabel>
                </div>
              </div>

              <TextInput
                size="small"
                block
                leadingVisual={SearchIcon}
                placeholder="Search courses..."
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
              />

              <SegmentedControl
                aria-label="Filter racecourses by status"
                size="small"
                fullWidth
                onChange={(idx) => {
                  const next: CourseStatusFilter[] = ['ALL', 'ACTIVE', 'ARCHIVED']
                  setCourseFilter(next[idx] ?? 'ALL')
                }}
              >
                <SegmentedControl.Button selected={courseFilter === 'ALL'}>All</SegmentedControl.Button>
                <SegmentedControl.Button selected={courseFilter === 'ACTIVE'}>Active</SegmentedControl.Button>
                <SegmentedControl.Button selected={courseFilter === 'ARCHIVED'}>Archived</SegmentedControl.Button>
              </SegmentedControl>
            </div>

            {filteredCourses.length === 0 ? (
              <p style={{ margin: 0, padding: '20px 16px', fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
                {courses.length === 0
                  ? 'No racecourses yet. Click "New Racecourse" to create one.'
                  : 'No racecourses match your current filter.'}
              </p>
            ) : (
              <div style={{ maxHeight: '640px', overflowY: 'auto' }}>
                {filteredCourses.map((c, idx) => {
                  const isSelected = c.id === selectedCourseId
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCourseId(c.id)
                        setRunnerSearchInput('')
                        setDebouncedRunnerSearch('')
                      }}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '12px 14px',
                        border: 'none',
                        borderTop: idx === 0 ? 'none' : '1px solid var(--borderColor-muted, #d8dee4)',
                        borderLeft: isSelected
                          ? '3px solid var(--borderColor-accent-emphasis, #0969da)'
                          : '3px solid transparent',
                        backgroundColor: isSelected
                          ? 'var(--bgColor-accent-muted, #ddf4ff)'
                          : 'transparent',
                        cursor: 'pointer',
                        display: 'flex',
                        gap: '10px',
                        alignItems: 'center',
                        opacity: c.isActive ? 1 : 0.72,
                      }}
                    >
                      {c.thumbnailUrl ? (
                        <img
                          src={c.thumbnailUrl}
                          alt={c.name}
                          style={{
                            width: '48px',
                            height: '36px',
                            objectFit: 'cover',
                            borderRadius: '4px',
                            border: '1px solid var(--borderColor-muted, #d8dee4)',
                            flexShrink: 0,
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: '48px',
                            height: '36px',
                            borderRadius: '4px',
                            backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
                            border: '1px solid var(--borderColor-muted, #d8dee4)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: 'var(--fgColor-muted, #636c76)',
                            flexShrink: 0,
                          }}
                        >
                          <StopwatchIcon size={16} />
                        </div>
                      )}

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontSize: '13px',
                              fontWeight: 600,
                              color: 'var(--fgColor-default, #1f2328)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {c.name}
                          </span>
                          {!c.isActive && (
                            <Label variant="secondary" size="small">Archived</Label>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                          <Label
                            variant={c.trackType.toLowerCase() === 'dirt' ? 'attention' : 'success'}
                            size="small"
                          >
                            {c.trackType} · {c.distanceMeters}m
                          </Label>
                          <span style={{ fontSize: '11px', color: 'var(--fgColor-muted, #636c76)' }}>
                            {c.wrTimeFormatted ? `WR ${c.wrTimeFormatted}` : 'No WR'} · {c.verifiedRunCount} runs
                          </span>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          {/* Right Pane: Selected Racecourse Workspace */}
          <div style={{ gridColumn: 'span 2', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {!selectedCourse ? (
              <section className="primer-box" style={{ padding: '32px 20px', textAlign: 'center' }}>
                <p style={{ margin: 0, fontSize: '14px', color: 'var(--fgColor-muted, #636c76)' }}>
                  Select a racecourse from the list to manage its details and time trial records.
                </p>
              </section>
            ) : (
              <>
                {/* Course Header Card */}
                <section className="primer-box">
                  <div
                    style={{
                      padding: '16px',
                      display: 'flex',
                      gap: '16px',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', flex: '1 1 320px', minWidth: 0 }}>
                      {selectedCourse.thumbnailUrl && (
                        <img
                          src={selectedCourse.thumbnailUrl}
                          alt={selectedCourse.name}
                          style={{
                            width: '104px',
                            height: '70px',
                            objectFit: 'cover',
                            borderRadius: '6px',
                            border: '1px solid var(--borderColor-muted, #d8dee4)',
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>
                            {selectedCourse.name}
                          </h2>
                          <Label
                            variant={selectedCourse.trackType.toLowerCase() === 'dirt' ? 'attention' : 'success'}
                            size="small"
                          >
                            {selectedCourse.trackType} · {selectedCourse.distanceMeters}m
                          </Label>
                          {!selectedCourse.isActive && (
                            <Label variant="secondary" size="small">Archived</Label>
                          )}
                        </div>
                        <div style={{ marginTop: '4px', fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>
                          /{selectedCourse.slug}
                          {selectedCourse.location ? ` · ${selectedCourse.location}` : ''}
                        </div>
                        {selectedCourse.description && (
                          <p style={{ margin: '8px 0 0', fontSize: '13px', color: 'var(--fgColor-muted, #636c76)', lineHeight: 1.5 }}>
                            {selectedCourse.description}
                          </p>
                        )}
                        <div style={{ marginTop: '10px', display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '12px', color: 'var(--fgColor-default, #1f2328)' }}>
                          <span>
                            <strong>Current WR:</strong>{' '}
                            {selectedCourse.wrTimeFormatted ? (
                              <>
                                <code>{selectedCourse.wrTimeFormatted}</code>{' '}
                                <span style={{ color: 'var(--fgColor-muted, #636c76)' }}>
                                  ({selectedCourse.wrUserName})
                                </span>
                              </>
                            ) : (
                              <span style={{ color: 'var(--fgColor-muted, #636c76)' }}>Unclaimed</span>
                            )}
                          </span>
                          <span>
                            <strong>Verified Runners:</strong> {selectedCourse.verifiedRunnerCount}
                          </span>
                          <span>
                            <strong>Verified Runs:</strong> {selectedCourse.verifiedRunCount}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', flexShrink: 0 }}>
                      <Link
                        to="/leaderboard/time-trials/$courseSlug"
                        params={{ courseSlug: selectedCourse.slug }}
                        target="_blank"
                        style={{ textDecoration: 'none' }}
                      >
                        <Button type="button" size="small" trailingVisual={LinkExternalIcon}>
                          Public Board
                        </Button>
                      </Link>
                      <Button
                        type="button"
                        size="small"
                        leadingVisual={PencilIcon}
                        onClick={() => openEditDialog(selectedCourse)}
                      >
                        Edit Course
                      </Button>
                      <Button
                        type="button"
                        size="small"
                        leadingVisual={selectedCourse.isActive ? ArchiveIcon : UndoIcon}
                        disabled={togglingArchiveId === selectedCourse.id}
                        onClick={() => void handleToggleActive(selectedCourse)}
                      >
                        {togglingArchiveId === selectedCourse.id
                          ? 'Updating...'
                          : selectedCourse.isActive
                            ? 'Archive'
                            : 'Restore'}
                      </Button>
                      {isSiteAdmin && (
                        <Button
                          type="button"
                          size="small"
                          variant="danger"
                          leadingVisual={TrashIcon}
                          disabled={selectedCourse.verifiedRunCount > 0}
                          title={
                            selectedCourse.verifiedRunCount > 0
                              ? 'Revoke all verified records before deleting this racecourse'
                              : undefined
                          }
                          onClick={() => setDeleteDialogOpen(true)}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>
                </section>

                {/* Course Records Workspace */}
                <section className="primer-box">
                  <div
                    style={{
                      padding: '8px 16px 0 16px',
                      borderBottom: '1px solid var(--borderColor-default, #d0d7de)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <UnderlineNav aria-label="Course record status tabs">
                      <UnderlineNav.Item
                        aria-current={recordTab === 'APPROVED' ? 'page' : undefined}
                        counter={tabCounts.APPROVED}
                        onSelect={(e) => {
                          e.preventDefault()
                          setRecordTab('APPROVED')
                        }}
                      >
                        Verified
                      </UnderlineNav.Item>
                      <UnderlineNav.Item
                        aria-current={recordTab === 'PENDING' ? 'page' : undefined}
                        counter={tabCounts.PENDING}
                        onSelect={(e) => {
                          e.preventDefault()
                          setRecordTab('PENDING')
                        }}
                      >
                        Pending
                      </UnderlineNav.Item>
                      <UnderlineNav.Item
                        aria-current={recordTab === 'REJECTED' ? 'page' : undefined}
                        counter={tabCounts.REJECTED}
                        onSelect={(e) => {
                          e.preventDefault()
                          setRecordTab('REJECTED')
                        }}
                      >
                        Rejected / Revoked
                      </UnderlineNav.Item>
                    </UnderlineNav>

                    <div style={{ width: '240px', maxWidth: '100%', paddingBottom: '8px' }}>
                      <TextInput
                        size="small"
                        block
                        leadingVisual={SearchIcon}
                        placeholder="Search runner..."
                        value={runnerSearchInput}
                        onChange={(e) => setRunnerSearchInput(e.target.value)}
                      />
                    </div>
                  </div>

                  {loadingRecords ? (
                    <PrimerSkeletonList count={3} />
                  ) : displayedRecords.length === 0 ? (
                    <p style={{ margin: 0, padding: '24px 16px', fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
                      {debouncedRunnerSearch
                        ? `No ${recordTab.toLowerCase()} records matching "${debouncedRunnerSearch}" on ${selectedCourse.name}.`
                        : `No ${recordTab.toLowerCase()} records found for ${selectedCourse.name}.`}
                    </p>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table className="primer-table">
                        <thead>
                          <tr>
                            {recordTab === 'APPROVED' && <th style={{ width: '60px' }}>Rank</th>}
                            <th>Runner</th>
                            <th>Time</th>
                            <th>Evidence</th>
                            <th>Date</th>
                            <th style={{ textAlign: 'right' }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayedRecords.map((sub, idx) => {
                            const isBusy = busyRecordId === sub.id
                            const isExpanded = expandedEvidenceId === sub.id
                            const embedUrl = getVideoEmbedUrl(sub.evidenceUrl)
                            const isSelf = sub.userId === currentUserId
                            const blockedSelfApprove = isSelf && !isSiteAdmin
                            const deltaMs =
                              recordTab === 'APPROVED' && fastestMs !== null && idx > 0
                                ? sub.timeMs - fastestMs
                                : sub.currentWrMs != null
                                  ? sub.timeMs - sub.currentWrMs
                                  : null

                            return (
                              <>
                                <tr key={sub.id} style={{ opacity: isBusy ? 0.6 : 1 }}>
                                  {recordTab === 'APPROVED' && (
                                    <td style={{ fontWeight: 600 }}>
                                      {idx === 0 ? <Label variant="accent">#1 WR</Label> : `#${idx + 1}`}
                                    </td>
                                  )}
                                  <td>
                                    <UserLink
                                      admin
                                      userId={sub.userId}
                                      name={sub.userName || sub.userId}
                                      slug={sub.userSlug}
                                    />
                                    {sub.userSlug && (
                                      <div style={{ fontSize: '11px', color: 'var(--fgColor-muted, #636c76)' }}>
                                        @{sub.userSlug}
                                      </div>
                                    )}
                                    {recordTab === 'REJECTED' && sub.reviewNote && (
                                      <div style={{ fontSize: '11px', color: 'var(--fgColor-danger, #d1242f)', marginTop: '2px' }}>
                                        Reason: {sub.reviewNote}
                                      </div>
                                    )}
                                  </td>
                                  <td>
                                    <code style={{ fontWeight: 600, fontSize: '13px' }}>
                                      {sub.timeFormatted}
                                    </code>
                                    {deltaMs !== null && (
                                      <div
                                        style={{
                                          fontSize: '11px',
                                          color: deltaMs < 0 ? '#cf222e' : 'var(--fgColor-muted, #636c76)',
                                        }}
                                      >
                                        {formatDeltaMs(deltaMs)}
                                      </div>
                                    )}
                                  </td>
                                  <td>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                      {sub.evidenceUrl && (
                                        <a
                                          href={sub.evidenceUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          style={{ fontSize: '12px', color: 'var(--fgColor-accent, #0969da)' }}
                                        >
                                          Video <LinkExternalIcon size={11} />
                                        </a>
                                      )}
                                      {sub.evidenceImageUrl && (
                                        <a
                                          href={sub.evidenceImageUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          style={{ fontSize: '12px', color: 'var(--fgColor-accent, #0969da)' }}
                                        >
                                          Image <LinkExternalIcon size={11} />
                                        </a>
                                      )}
                                      {(embedUrl || sub.evidenceImageUrl) && (
                                        <Button
                                          type="button"
                                          size="small"
                                          onClick={() => setExpandedEvidenceId(isExpanded ? null : sub.id)}
                                        >
                                          {isExpanded ? 'Hide' : 'Preview'}
                                        </Button>
                                      )}
                                    </div>
                                  </td>
                                  <td style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)', whiteSpace: 'nowrap' }}>
                                    {formatLocalDateTime(sub.createdAt)}
                                  </td>
                                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                    {recordTab === 'APPROVED' && (
                                      <Button
                                        type="button"
                                        size="small"
                                        variant="danger"
                                        leadingVisual={XIcon}
                                        disabled={isBusy}
                                        onClick={() => openReasonDialog(sub, 'REVOKE')}
                                      >
                                        Revoke
                                      </Button>
                                    )}
                                    {recordTab === 'PENDING' && (
                                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                                        <Button
                                          type="button"
                                          size="small"
                                          variant="primary"
                                          leadingVisual={CheckIcon}
                                          disabled={isBusy || blockedSelfApprove}
                                          title={
                                            blockedSelfApprove
                                              ? 'Event admins cannot approve their own submissions'
                                              : undefined
                                          }
                                          onClick={() => void handleApproveRecord(sub)}
                                        >
                                          Approve
                                        </Button>
                                        <Button
                                          type="button"
                                          size="small"
                                          variant="danger"
                                          leadingVisual={XIcon}
                                          disabled={isBusy}
                                          onClick={() => openReasonDialog(sub, 'REJECT')}
                                        >
                                          Reject
                                        </Button>
                                      </div>
                                    )}
                                    {recordTab === 'REJECTED' && (
                                      <Label variant="danger" size="small">
                                        {sub.status}
                                      </Label>
                                    )}
                                  </td>
                                </tr>
                                {isExpanded && (
                                  <tr key={`${sub.id}-preview`}>
                                    <td colSpan={recordTab === 'APPROVED' ? 6 : 5} style={{ backgroundColor: 'var(--bgColor-muted, #f6f8fa)' }}>
                                      <div
                                        style={{
                                          display: 'grid',
                                          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                                          gap: '12px',
                                          padding: '8px 0',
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
                                    </td>
                                  </tr>
                                )}
                              </>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Racecourse Dialog */}
      {courseDialogOpen && (
        <Dialog
          title={editingId ? 'Edit Racecourse' : 'New Racecourse'}
          onClose={closeCourseDialog}
          width="large"
        >
          <form onSubmit={(e) => void handleSaveCourse(e)}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {formError && <AlertBanner variant="error">{formError}</AlertBanner>}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                <FormControl required>
                  <FormControl.Label>Racecourse Name</FormControl.Label>
                  <TextInput
                    block
                    autoFocus
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. Tokyo Racecourse 2400m"
                    disabled={savingCourse}
                  />
                </FormControl>

                <FormControl>
                  <FormControl.Label>Slug</FormControl.Label>
                  <TextInput
                    block
                    value={form.slug}
                    onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                    placeholder="auto-generated if blank"
                    disabled={savingCourse}
                  />
                </FormControl>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
                <FormControl required>
                  <FormControl.Label>Distance (meters)</FormControl.Label>
                  <TextInput
                    block
                    type="number"
                    min={100}
                    step={50}
                    value={form.distanceMeters}
                    onChange={(e) => setForm((f) => ({ ...f, distanceMeters: e.target.value }))}
                    disabled={savingCourse}
                  />
                </FormControl>

                <FormControl required>
                  <FormControl.Label>Track Surface</FormControl.Label>
                  <Select
                    block
                    value={form.trackType}
                    onChange={(e) => setForm((f) => ({ ...f, trackType: e.target.value as 'Turf' | 'Dirt' }))}
                    disabled={savingCourse}
                  >
                    <Select.Option value="Turf">Turf</Select.Option>
                    <Select.Option value="Dirt">Dirt</Select.Option>
                  </Select>
                </FormControl>

                <FormControl>
                  <FormControl.Label>Location</FormControl.Label>
                  <TextInput
                    block
                    value={form.location}
                    onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                    placeholder="e.g. Fuchu, Tokyo"
                    disabled={savingCourse}
                  />
                </FormControl>
              </div>

              <FormControl>
                <FormControl.Label>VRChat World URL</FormControl.Label>
                <TextInput
                  block
                  type="url"
                  value={form.vrchatWorldUrl}
                  onChange={(e) => setForm((f) => ({ ...f, vrchatWorldUrl: e.target.value }))}
                  placeholder="https://vrchat.com/home/world/..."
                  disabled={savingCourse}
                />
              </FormControl>

              <FormControl>
                <FormControl.Label>Thumbnail URL</FormControl.Label>
                <TextInput
                  block
                  type="url"
                  value={form.thumbnailUrl}
                  onChange={(e) => setForm((f) => ({ ...f, thumbnailUrl: e.target.value }))}
                  placeholder="https://..."
                  disabled={savingCourse}
                />
                <AdminWebPUploadButton
                  purpose="banner"
                  label="Upload Thumbnail"
                  disabled={savingCourse}
                  onUploaded={(url) => setForm((f) => ({ ...f, thumbnailUrl: url }))}
                  onError={(msg) => setFormError(msg)}
                />
                {form.thumbnailUrl && (
                  <div style={{ marginTop: '8px' }}>
                    <img
                      src={form.thumbnailUrl}
                      alt="Racecourse thumbnail preview"
                      style={{
                        maxHeight: '120px',
                        maxWidth: '100%',
                        borderRadius: '6px',
                        border: '1px solid var(--borderColor-muted, #d8dee4)',
                        objectFit: 'cover',
                      }}
                    />
                  </div>
                )}
              </FormControl>

              <FormControl>
                <FormControl.Label>Description</FormControl.Label>
                <Textarea
                  block
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Course layout notes, rules, or lap configuration..."
                  disabled={savingCourse}
                />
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
                <Button type="button" onClick={closeCourseDialog} disabled={savingCourse}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={savingCourse}>
                  {savingCourse ? 'Saving...' : editingId ? 'Save Changes' : 'Create Racecourse'}
                </Button>
              </div>
            </div>
          </form>
        </Dialog>
      )}

      {/* Reject / Revoke Record Reason Dialog */}
      {reasonTarget && (
        <Dialog
          title={
            reasonTarget.action === 'REVOKE'
              ? `Revoke Verified Record — ${reasonTarget.sub.userName || reasonTarget.sub.userId}`
              : `Reject Time Trial — ${reasonTarget.sub.userName || reasonTarget.sub.userId}`
          }
          onClose={closeReasonDialog}
          width="medium"
        >
          <form onSubmit={(e) => void handleConfirmReasonAction(e)}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
                Course: <strong>{reasonTarget.sub.racecourseName}</strong> · Time:{' '}
                <code>{reasonTarget.sub.timeFormatted}</code>
              </div>

              <FormControl required>
                <FormControl.Label>
                  {reasonTarget.action === 'REVOKE' ? 'Revocation Reason' : 'Rejection Reason'}
                </FormControl.Label>
                <Textarea
                  block
                  rows={3}
                  autoFocus
                  value={reasonText}
                  onChange={(e) => {
                    setReasonText(e.target.value)
                    if (reasonValidationError) setReasonValidationError(null)
                  }}
                  placeholder={
                    reasonTarget.action === 'REVOKE'
                      ? 'Explain why this verified record is being revoked...'
                      : 'Explain why this submission is being rejected...'
                  }
                  disabled={busyRecordId === reasonTarget.sub.id}
                />
                {reasonValidationError && (
                  <FormControl.Validation variant="error">{reasonValidationError}</FormControl.Validation>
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
                  onClick={closeReasonDialog}
                  disabled={busyRecordId === reasonTarget.sub.id}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  disabled={busyRecordId === reasonTarget.sub.id}
                >
                  {busyRecordId === reasonTarget.sub.id
                    ? reasonTarget.action === 'REVOKE'
                      ? 'Revoking...'
                      : 'Rejecting...'
                    : reasonTarget.action === 'REVOKE'
                      ? 'Confirm Revocation'
                      : 'Confirm Rejection'}
                </Button>
              </div>
            </div>
          </form>
        </Dialog>
      )}

      {/* Danger Zone Delete Racecourse Dialog */}
      {selectedCourse && (
        <DangerZoneDeleteDialog
          isOpen={deleteDialogOpen}
          onClose={() => setDeleteDialogOpen(false)}
          entityType="racecourse"
          entityName={selectedCourse.name}
          confirmText={selectedCourse.slug}
          consequences={[
            `Permanently removes the racecourse "${selectedCourse.name}" (/${selectedCourse.slug}).`,
            'Removes any pending or rejected submission history associated with this course.',
            'Public links to this course leaderboard will stop working.',
          ]}
          onConfirmDelete={handleConfirmDeleteCourse}
        />
      )}
    </AdminLayout>
  )
}
