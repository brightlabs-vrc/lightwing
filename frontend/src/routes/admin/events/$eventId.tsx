import { Link, createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import {
  Button,
  Checkbox,
  Dialog,
  Flash,
  FormControl,
  Label,
  Select,
  Textarea,
  TextInput,
  UnderlineNav,
} from '@primer/react'
import {
  ArrowLeftIcon,
  DatabaseIcon,
  InfoIcon,
  LockIcon,
  PencilIcon,
  PeopleIcon,
  SyncIcon,
  TrashIcon,
  TrophyIcon,
  UnlockIcon,
} from '@primer/octicons-react'
import { requireAdminPanel } from '../../../lib/auth-guard'
import { AdminLayout } from '../-AdminLayout'
import { useEventDetail } from '../../../hooks/useEventDetail'
import { AlertBanner } from '../../../components/AlertBanner'
import { PrimerSkeletonDetail } from '../../../components/LoadingSkeleton'
import { EventScoringTablesEditor } from '../../../components/EventScoringTablesEditor'
import { EventSummaryTab } from '../../../components/EventSummaryTab'
import { EventMembersTab } from '../../../components/EventMembersTab'
import { EventRacesTab } from '../../../components/EventRacesTab'
import { DEFAULT_SCORING_TABLES } from '../../../lib/scoringDefaults'
import { formatLocalDateTime, toLocalISOString } from '../../../lib/datetime'
import type { ClassTier, EventStatus, EventTag } from '../../../types'

export const Route = createFileRoute('/admin/events/$eventId')({
  beforeLoad: async ({ location }) => {
    await requireAdminPanel(location)
  },
  component: AdminEventDetailPage,
})

function normalizeTrackType(value: string | undefined): 'Turf' | 'Dirt' {
  return (value || '').toLowerCase() === 'dirt' ? 'Dirt' : 'Turf'
}

function AdminEventDetailPage() {
  const { eventId } = Route.useParams()
  const {
    STATUS_OPTIONS,
    TAG_OPTIONS,
    CLASS_TIER_OPTIONS,
    selectedEvent,
    activeTab,
    setActiveTab,
    races,
    selectedRaceId,
    setSelectedRaceId,
    selectedRace,
    newMemberUserId,
    setNewMemberUserId,
    newRaceMemberUserId,
    setNewRaceMemberUserId,
    newRaceForm,
    setNewRaceForm,
    loadingEventDetail,
    eventStatusSaving,
    signupsLockedSaving,
    globalError,
    globalSuccess,
    derivedStates,
    changeSummary,
    loadingResults,
    savingBatch,
    ongoingRaces,
    concludedRaces,
    notStartedRaces,
    results,
    handleUpdateEventStatus,
    handleSetSignupsLocked,
    handleUpdateEventDetails,
    handleRecomputeEventPoints,
    handleDeleteEvent,
    handleRestoreEvent,
    handleAddMember,
    handleRemoveMember,
    handleUpsertEventTeamRoster,
    handleSubstituteTeamMember,
    handleRemoveEventTeam,
    handleAddRaceMember,
    handleRemoveRaceMember,
    handleCreateRace,
    handleStartRace,
    handleEndRace,
    handleUpdateRace,
    handleDeleteRace,
    handleSelectRace,
    handleResultChange,
    handleBulkResultChange,
    togglePendingDeletion,
    handleUndoRow,
    resetStandingsDraft,
    handleInferFinishTimes,
    handleCancelStandingsEdit,
    handleUnifiedSave,
    handleReorderRaces,
  } = useEventDetail(eventId)

  const [showCreateRaceModal, setShowCreateRaceModal] = useState(false)
  const [showEditEventModal, setShowEditEventModal] = useState(false)
  const [showEditRaceModal, setShowEditRaceModal] = useState(false)

  const [savingEvent, setSavingEvent] = useState(false)
  const [savingRace, setSavingRace] = useState(false)
  const [creatingRace, setCreatingRace] = useState(false)
  const [eventEditError, setEventEditError] = useState<string | null>(null)
  const [createRaceError, setCreateRaceError] = useState<string | null>(null)

  const [deleteConfirmMode, setDeleteConfirmMode] = useState<'soft' | 'permanent' | null>(null)
  const [deletingEvent, setDeletingEvent] = useState(false)
  const [pendingStatusTransition, setPendingStatusTransition] = useState<EventStatus | null>(null)

  const hasStartedOrConcludedRaces = races.some((r) => r.startsAt !== null || r.endsAt !== null)

  // Race Edit Form States
  const [raceEditName, setRaceEditName] = useState('')
  const [raceEditLocation, setRaceEditLocation] = useState('')
  const [raceEditDistance, setRaceEditDistance] = useState(1200)
  const [raceEditTrackType, setRaceEditTrackType] = useState<'Turf' | 'Dirt'>('Turf')
  const [raceEditClassRestriction, setRaceEditClassRestriction] = useState<ClassTier | null>(null)
  const [raceEditGrade, setRaceEditGrade] = useState<string | null>(null)
  const [raceEditParticipantLimit, setRaceEditParticipantLimit] = useState<string>('')
  const [raceEditMaxMembersPerTeam, setRaceEditMaxMembersPerTeam] = useState<string>('')
  const [showRaceGradeConfirm, setShowRaceGradeConfirm] = useState(false)
  const [raceEditError, setRaceEditError] = useState<string | null>(null)

  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editClassRestriction, setEditClassRestriction] = useState<ClassTier | null>(null)
  const [editMinRating, setEditMinRating] = useState<string>('')
  const [editGranularParticipation, setEditGranularParticipation] = useState(false)
  const [editSignupsLocked, setEditSignupsLocked] = useState(false)
  const [editScheduledAt, setEditScheduledAt] = useState<string>('')
  const [editParticipantLimit, setEditParticipantLimit] = useState<string>('')
  const [editMaxConcurrentRaceParticipations, setEditMaxConcurrentRaceParticipations] = useState<string>('')
  const [editMaxPrimaryRosterSize, setEditMaxPrimaryRosterSize] = useState<string>('')
  const [editMaxBackupRosterSize, setEditMaxBackupRosterSize] = useState<string>('')
  const [editScoringRulesMode, setEditScoringRulesMode] = useState<'STANDARD' | 'CUSTOM'>('STANDARD')
  const [editCustomScoringTables, setEditCustomScoringTables] = useState<Record<string, Record<number, number>>>(DEFAULT_SCORING_TABLES)
  const [showConfirmModal, setShowConfirmModal] = useState(false)

  useEffect(() => {
    if (selectedRace) {
      setRaceEditName(selectedRace.name)
      setRaceEditLocation(selectedRace.location)
      setRaceEditDistance(selectedRace.distanceMeters)
      setRaceEditTrackType(normalizeTrackType(selectedRace.trackType))
      setRaceEditClassRestriction(selectedRace.classRestriction as ClassTier | null)
      setRaceEditGrade(selectedRace.grade)
      setRaceEditParticipantLimit(selectedRace.participantLimit !== null ? String(selectedRace.participantLimit) : '')
      setRaceEditMaxMembersPerTeam(selectedRace.maxMembersPerTeam !== null ? String(selectedRace.maxMembersPerTeam) : '')
      setRaceEditError(null)
    }
  }, [showEditRaceModal, selectedRace])

  useEffect(() => {
    if (selectedEvent) {
      setEditName(selectedEvent.name)
      setEditDescription(selectedEvent.description ?? '')
      setEditClassRestriction(selectedEvent.classRestriction as ClassTier | null)
      setEditMinRating(selectedEvent.minRating != null ? String(selectedEvent.minRating) : '')
      setEditGranularParticipation(selectedEvent.granularParticipation)
      setEditSignupsLocked(selectedEvent.signupsLocked)
      setEditScheduledAt(selectedEvent.scheduledAt ? toLocalISOString(selectedEvent.scheduledAt) : '')
      setEditParticipantLimit(selectedEvent.participantLimit !== null ? String(selectedEvent.participantLimit) : '')
      setEditMaxConcurrentRaceParticipations(
        selectedEvent.maxConcurrentRaceParticipations !== null ? String(selectedEvent.maxConcurrentRaceParticipations) : '',
      )
      setEditMaxPrimaryRosterSize(selectedEvent.maxPrimaryRosterSize !== null ? String(selectedEvent.maxPrimaryRosterSize) : '')
      setEditMaxBackupRosterSize(selectedEvent.maxBackupRosterSize !== null ? String(selectedEvent.maxBackupRosterSize) : '')
      setEditScoringRulesMode((selectedEvent.scoringRulesMode as 'STANDARD' | 'CUSTOM') || 'STANDARD')
      if (selectedEvent.customScoringTables) {
        setEditCustomScoringTables({
          ...DEFAULT_SCORING_TABLES,
          ...(selectedEvent.customScoringTables as Record<string, any>),
        })
      } else {
        setEditCustomScoringTables(DEFAULT_SCORING_TABLES)
      }
      setEventEditError(null)
    }
  }, [showEditEventModal, selectedEvent])

  const performSaveEventDetails = async () => {
    setEventEditError(null)
    const minRatingNum = editMinRating.trim() ? Number(editMinRating) : null
    const limitNum = editParticipantLimit.trim() ? Number(editParticipantLimit) : null
    const maxConcurrentNum = editMaxConcurrentRaceParticipations.trim() ? Number(editMaxConcurrentRaceParticipations) : null
    const maxPrimaryNum = editMaxPrimaryRosterSize.trim() ? Number(editMaxPrimaryRosterSize) : null
    const maxBackupNum = editMaxBackupRosterSize.trim() ? Number(editMaxBackupRosterSize) : null

    if (minRatingNum !== null && (isNaN(minRatingNum) || !Number.isSafeInteger(minRatingNum) || minRatingNum <= 0)) {
      setEventEditError('Minimum rating must be a positive whole number.')
      return
    }
    if ((!editGranularParticipation || selectedEvent?.isTeamEvent) && limitNum !== null && (isNaN(limitNum) || !Number.isSafeInteger(limitNum) || limitNum <= 0)) {
      setEventEditError(selectedEvent?.isTeamEvent ? 'Team limit must be a positive whole number.' : 'Participant limit must be a positive whole number.')
      return
    }
    if (editGranularParticipation && maxConcurrentNum !== null && (isNaN(maxConcurrentNum) || !Number.isSafeInteger(maxConcurrentNum) || maxConcurrentNum <= 0)) {
      setEventEditError('Max races per participant must be a positive whole number.')
      return
    }
    if (selectedEvent?.isTeamEvent && maxPrimaryNum !== null && (isNaN(maxPrimaryNum) || !Number.isSafeInteger(maxPrimaryNum) || maxPrimaryNum <= 0)) {
      setEventEditError('Max primary roster size must be a positive whole number.')
      return
    }
    if (selectedEvent?.isTeamEvent && maxBackupNum !== null && (isNaN(maxBackupNum) || !Number.isSafeInteger(maxBackupNum) || maxBackupNum < 0)) {
      setEventEditError('Max backup roster size must be 0 or a positive whole number.')
      return
    }

    setSavingEvent(true)
    try {
      await handleUpdateEventDetails({
        name: editName,
        description: editDescription || null,
        classRestriction: editClassRestriction || null,
        minRating: minRatingNum,
        scheduledAt: editScheduledAt ? new Date(editScheduledAt).toISOString() : null,
        participantLimit: !editGranularParticipation || selectedEvent?.isTeamEvent ? limitNum : null,
        maxConcurrentRaceParticipations: editGranularParticipation ? maxConcurrentNum : null,
        maxPrimaryRosterSize: selectedEvent?.isTeamEvent ? maxPrimaryNum : null,
        maxBackupRosterSize: selectedEvent?.isTeamEvent ? maxBackupNum : null,
        scoringRulesMode: editScoringRulesMode,
        customScoringTables:
          editScoringRulesMode === 'CUSTOM'
            ? editCustomScoringTables
            : (editCustomScoringTables as any)?.autoDeferEnabled === false
              ? { ...DEFAULT_SCORING_TABLES, autoDeferEnabled: false }
              : null,
      })
      if (selectedEvent && editSignupsLocked !== selectedEvent.signupsLocked) {
        await handleSetSignupsLocked(editSignupsLocked)
      }
      setShowEditEventModal(false)
    } catch (cause) {
      setEventEditError(cause instanceof Error ? cause.message : 'Failed to update event details.')
    } finally {
      setSavingEvent(false)
    }
  }

  const onEditEventSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setEventEditError(null)

    if (selectedEvent && selectedEvent.scoringType === 1 && editScoringRulesMode === 'CUSTOM') {
      const grades = ['OP', 'GIII', 'GII', 'GI']
      for (const grade of grades) {
        const table = editCustomScoringTables[grade]
        if (!table) {
          setEventEditError(`Custom table for grade ${grade} is missing.`)
          return
        }
        for (let pos = 1; pos <= 10; pos++) {
          const val = table[pos]
          if (val === undefined || val === null || String(val).trim() === '') {
            setEventEditError(`Custom table for grade ${grade} is missing value for position #${pos}.`)
            return
          }
          const num = Number(val)
          if (!Number.isInteger(num) || num < 0) {
            setEventEditError(`Custom table for grade ${grade}, position #${pos} must be a valid non-negative integer.`)
            return
          }
        }
      }
    }

    const prevAutoDeferEnabled = (selectedEvent?.customScoringTables as any)?.autoDeferEnabled !== false
    const nextAutoDeferEnabled = (editCustomScoringTables as any)?.autoDeferEnabled !== false
    const scoringRulesChanged =
      selectedEvent &&
      selectedEvent.scoringType === 1 &&
      (selectedEvent.scoringRulesMode !== editScoringRulesMode ||
        prevAutoDeferEnabled !== nextAutoDeferEnabled ||
        (editScoringRulesMode === 'CUSTOM' &&
          JSON.stringify(selectedEvent.customScoringTables) !== JSON.stringify(editCustomScoringTables)))

    if (scoringRulesChanged) {
      setShowConfirmModal(true)
    } else {
      await performSaveEventDetails()
    }
  }

  const performSaveRaceDetails = async () => {
    if (!selectedRace) return
    setRaceEditError(null)
    const limitNum = raceEditParticipantLimit.trim() ? Number(raceEditParticipantLimit) : null
    if (limitNum !== null && (isNaN(limitNum) || !Number.isSafeInteger(limitNum) || limitNum <= 0)) {
      setRaceEditError('Race participant limit must be a positive whole number.')
      return
    }
    const maxPerTeamNum = raceEditMaxMembersPerTeam.trim() ? Number(raceEditMaxMembersPerTeam) : null
    if (maxPerTeamNum !== null && (isNaN(maxPerTeamNum) || !Number.isSafeInteger(maxPerTeamNum) || maxPerTeamNum <= 0)) {
      setRaceEditError('Max racers per team must be a positive whole number.')
      return
    }

    setSavingRace(true)
    try {
      await handleUpdateRace(selectedRace.id, {
        name: raceEditName.trim(),
        location: raceEditLocation.trim(),
        distanceMeters: raceEditDistance,
        trackType: raceEditTrackType,
        classRestriction: raceEditClassRestriction,
        grade: raceEditGrade,
        participantLimit: limitNum,
        maxMembersPerTeam: selectedEvent?.isTeamEvent ? maxPerTeamNum : null,
      })
      setShowEditRaceModal(false)
    } catch (cause) {
      setRaceEditError(cause instanceof Error ? cause.message : 'Failed to save race details.')
    } finally {
      setSavingRace(false)
    }
  }

  const onEditRaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setRaceEditError(null)

    if (!raceEditName.trim()) {
      setRaceEditError('Race name is required and cannot be empty.')
      return
    }
    if (!raceEditLocation.trim()) {
      setRaceEditError('Location is required and cannot be empty.')
      return
    }
    if (!Number.isInteger(raceEditDistance) || raceEditDistance <= 0) {
      setRaceEditError('Distance must be a valid integer greater than 0.')
      return
    }

    const hasResults = results && results.length > 0
    const gradeChanged = selectedRace && selectedRace.grade !== raceEditGrade
    const isPointsBased = selectedEvent && selectedEvent.scoringType === 1

    if (isPointsBased && hasResults && gradeChanged) {
      setShowRaceGradeConfirm(true)
    } else {
      await performSaveRaceDetails()
    }
  }

  const onCreateRaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreateRaceError(null)
    setCreatingRace(true)
    try {
      await handleCreateRace(e)
      setShowCreateRaceModal(false)
    } catch (cause) {
      setCreateRaceError(cause instanceof Error ? cause.message : 'Failed to create race.')
    } finally {
      setCreatingRace(false)
    }
  }

  const handleStatusSelectChange = (nextStatus: EventStatus) => {
    if (
      selectedEvent?.status === 'ONGOING' &&
      (nextStatus === 'CONCLUDED' || nextStatus === 'DRAFT')
    ) {
      setPendingStatusTransition(nextStatus)
      return
    }
    void handleUpdateEventStatus({ status: nextStatus })
  }

  const handleConfirmDeleteAction = async () => {
    if (!deleteConfirmMode) return
    setDeletingEvent(true)
    try {
      await handleDeleteEvent(deleteConfirmMode === 'permanent')
      setDeleteConfirmMode(null)
    } finally {
      setDeletingEvent(false)
    }
  }

  const eventSubtitle = selectedEvent
    ? [
        selectedEvent.ownerName ? `Hosted by ${selectedEvent.ownerName}` : null,
        selectedEvent.scheduledAt ? `Scheduled ${formatLocalDateTime(selectedEvent.scheduledAt)}` : 'Unscheduled',
        selectedEvent.scoringTypeLabel || null,
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Manage event lifecycle, competitors, race tracks, and standings.'

  return (
    <AdminLayout
      title={selectedEvent ? selectedEvent.name : 'Event & Race Operations'}
      subtitle={eventSubtitle}
      breadcrumbs={[
        { label: 'Admin', to: '/admin' },
        { label: 'Events', to: '/admin/events' },
        { label: selectedEvent ? selectedEvent.name : eventId },
      ]}
      actions={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link to="/admin/events" style={{ textDecoration: 'none' }}>
            <Button leadingVisual={ArrowLeftIcon}>Back to Events</Button>
          </Link>
          {selectedEvent && (
            <>
              <Button type="button" leadingVisual={PencilIcon} onClick={() => setShowEditEventModal(true)}>
                Edit Details
              </Button>
              {selectedEvent.scoringType === 1 && (
                <Button type="button" leadingVisual={SyncIcon} onClick={() => void handleRecomputeEventPoints()}>
                  Recompute Points
                </Button>
              )}
              {selectedEvent.status !== 'PENDING_DELETION' && (
                <Button
                  type="button"
                  variant="danger"
                  leadingVisual={TrashIcon}
                  onClick={() => setDeleteConfirmMode('soft')}
                >
                  Delete Event
                </Button>
              )}
            </>
          )}
        </div>
      }
    >
      {globalError && <AlertBanner variant="error">{globalError}</AlertBanner>}
      {globalSuccess && <AlertBanner variant="success">{globalSuccess}</AlertBanner>}

      {/* Event Status Guidance Banners */}
      {!loadingEventDetail && selectedEvent && (
        <>
          {selectedEvent.status === 'DRAFT' && (
            <AlertBanner variant="warning">
              <strong>DRAFT (Setup Mode):</strong> Register participants, configure race tracks, and set Lifecycle Status to <strong>PENDING</strong> to publish.
            </AlertBanner>
          )}
          {selectedEvent.status === 'PENDING' && (
            <AlertBanner variant="info">
              <strong>PENDING (Published / Scheduled):</strong> Open for signups. Set status to <strong>ONGOING</strong> when races begin, or <strong>CONCLUDED</strong> when finished.
            </AlertBanner>
          )}
          {selectedEvent.status === 'ONGOING' && (
            <AlertBanner variant="success">
              <strong>ONGOING (Live Competition):</strong> Record standings under &quot;Races &amp; Tracks&quot; and set status to <strong>CONCLUDED</strong> when finished.
            </AlertBanner>
          )}
          {selectedEvent.status === 'CONCLUDED' && (
            <AlertBanner variant="warning">
              <strong>CONCLUDED (Locked):</strong> Competition finished. Historical standings are finalized.
            </AlertBanner>
          )}
          {selectedEvent.status === 'PENDING_DELETION' && (
            <AlertBanner
              variant="error"
              action={
                <div style={{ display: 'flex', gap: '8px' }}>
                  <Button size="small" variant="primary" onClick={() => void handleRestoreEvent()}>
                    Restore Event
                  </Button>
                  <Button
                    size="small"
                    variant="danger"
                    onClick={() => setDeleteConfirmMode('permanent')}
                  >
                    Delete Permanently
                  </Button>
                </div>
              }
            >
              <strong>PENDING DELETION:</strong> This event is soft-deleted and queued for permanent purge in 7 days.
            </AlertBanner>
          )}
        </>
      )}

      {loadingEventDetail ? (
        <PrimerSkeletonDetail />
      ) : selectedEvent ? (
        <div className="primer-box" style={{ padding: '16px 20px' }}>
          {/* Inline Controls Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              paddingBottom: '14px',
              marginBottom: '8px',
              borderBottom: '1px solid var(--borderColor-muted, #d8dee4)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <Label variant={selectedEvent.tag === 'OFFICIAL' ? 'sponsors' : 'secondary'}>
                {selectedEvent.tag || 'OFFICIAL'}
              </Label>
              {selectedEvent.isTeamEvent && <Label variant="accent">Team Event</Label>}
              <Label variant={selectedEvent.signupsLocked ? 'danger' : 'success'}>
                {selectedEvent.signupsLocked ? 'Signups Locked' : 'Signups Open'}
              </Label>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <Button
                type="button"
                size="small"
                variant={selectedEvent.signupsLocked ? 'danger' : 'default'}
                leadingVisual={selectedEvent.signupsLocked ? LockIcon : UnlockIcon}
                disabled={signupsLockedSaving}
                onClick={() => void handleSetSignupsLocked(!selectedEvent.signupsLocked)}
              >
                {selectedEvent.signupsLocked ? 'Unlock Signups' : 'Lock Signups'}
              </Button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--fgColor-muted, #636c76)' }}>Tag:</label>
                <Select
                  size="small"
                  disabled={eventStatusSaving}
                  value={selectedEvent.tag || 'OFFICIAL'}
                  onChange={(e) => void handleUpdateEventStatus({ tag: e.target.value as EventTag })}
                >
                  {TAG_OPTIONS.map((tag) => (
                    <Select.Option key={tag} value={tag}>
                      {tag}
                    </Select.Option>
                  ))}
                </Select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--fgColor-muted, #636c76)' }}>Status:</label>
                <Select
                  size="small"
                  disabled={eventStatusSaving}
                  value={selectedEvent.status}
                  onChange={(e) => handleStatusSelectChange(e.target.value as EventStatus)}
                >
                  {STATUS_OPTIONS.map((status) => (
                    <Select.Option key={status} value={status}>
                      {status}
                    </Select.Option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          {/* Primer UnderlineNav Tabs */}
          <UnderlineNav aria-label="Event Management Sections">
            <UnderlineNav.Item
              icon={InfoIcon}
              aria-current={activeTab === 'details' ? 'page' : undefined}
              onSelect={(e) => {
                e.preventDefault()
                setActiveTab('details')
              }}
            >
              Event Summary
            </UnderlineNav.Item>
            <UnderlineNav.Item
              icon={PeopleIcon}
              counter={selectedEvent.isTeamEvent ? (selectedEvent.teams?.length ?? 0) : selectedEvent.members.length}
              aria-current={activeTab === 'members' ? 'page' : undefined}
              onSelect={(e) => {
                e.preventDefault()
                setActiveTab('members')
              }}
            >
              {selectedEvent.isTeamEvent ? 'Teams & Rosters' : 'Event Members'}
            </UnderlineNav.Item>
            <UnderlineNav.Item
              icon={TrophyIcon}
              counter={races.length}
              aria-current={activeTab === 'races' ? 'page' : undefined}
              onSelect={(e) => {
                e.preventDefault()
                setActiveTab('races')
              }}
            >
              Races &amp; Tracks
            </UnderlineNav.Item>
            <UnderlineNav.Item
              icon={DatabaseIcon}
              aria-current={activeTab === 'datasets' ? 'page' : undefined}
              onSelect={(e) => {
                e.preventDefault()
                setActiveTab('datasets')
              }}
            >
              Datasets
            </UnderlineNav.Item>
          </UnderlineNav>

          {activeTab === 'details' && <EventSummaryTab selectedEvent={selectedEvent} />}

          {activeTab === 'members' && (
            <EventMembersTab
              selectedEvent={selectedEvent}
              newMemberUserId={newMemberUserId}
              setNewMemberUserId={setNewMemberUserId}
              handleAddMember={handleAddMember}
              handleRemoveMember={handleRemoveMember}
              handleUpsertEventTeamRoster={handleUpsertEventTeamRoster}
              handleSubstituteTeamMember={handleSubstituteTeamMember}
              handleRemoveEventTeam={handleRemoveEventTeam}
            />
          )}

          {activeTab === 'races' && (
            <EventRacesTab
              races={races}
              selectedRaceId={selectedRaceId}
              setSelectedRaceId={setSelectedRaceId}
              selectedRace={selectedRace}
              ongoingRaces={ongoingRaces}
              concludedRaces={concludedRaces}
              notStartedRaces={notStartedRaces}
              handleSelectRace={handleSelectRace}
              handleReorderRaces={handleReorderRaces}
              hasStartedOrConcludedRaces={hasStartedOrConcludedRaces}
              setShowCreateRaceModal={setShowCreateRaceModal}
              selectedEvent={selectedEvent}
              newRaceMemberUserId={newRaceMemberUserId}
              setNewRaceMemberUserId={setNewRaceMemberUserId}
              CLASS_TIER_OPTIONS={CLASS_TIER_OPTIONS}
              handleUpdateRace={handleUpdateRace}
              handleStartRace={handleStartRace}
              handleEndRace={handleEndRace}
              handleDeleteRace={handleDeleteRace}
              handleAddRaceMember={handleAddRaceMember}
              handleRemoveRaceMember={handleRemoveRaceMember}
              setShowEditRaceModal={setShowEditRaceModal}
              loadingResults={loadingResults}
              derivedStates={derivedStates}
              changeSummary={changeSummary}
              savingBatch={savingBatch}
              handleInferFinishTimes={handleInferFinishTimes}
              handleCancelStandingsEdit={handleCancelStandingsEdit}
              handleUnifiedSave={handleUnifiedSave}
              resetStandingsDraft={resetStandingsDraft}
              handleResultChange={handleResultChange}
              handleBulkResultChange={handleBulkResultChange}
              togglePendingDeletion={togglePendingDeletion}
              handleUndoRow={handleUndoRow}
            />
          )}

          {activeTab === 'datasets' && (
            <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--fgColor-muted, #636c76)' }}>
              <p style={{ margin: 0, fontWeight: 600, fontSize: '15px', color: 'var(--fgColor-default, #1f2328)' }}>
                Importing records is coming soon
              </p>
              <p style={{ margin: '6px 0 0 0', fontSize: '13px' }}>
                Dataset import formats are still being finalized.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="primer-box" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <p style={{ margin: 0, fontWeight: 600, fontSize: '16px' }}>Event Not Found</p>
          <p style={{ margin: '6px 0 16px 0', fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
            The requested event could not be loaded. It may have been deleted.
          </p>
          <Link to="/admin/events" style={{ textDecoration: 'none' }}>
            <Button variant="primary" leadingVisual={ArrowLeftIcon}>Back to Events</Button>
          </Link>
        </div>
      )}

      {/* CREATE RACE DIALOG */}
      {showCreateRaceModal && (
        <Dialog
          title="Configure New Race Track"
          onClose={() => {
            if (!creatingRace) setShowCreateRaceModal(false)
          }}
          width="large"
        >
          <form onSubmit={onCreateRaceSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {createRaceError && <AlertBanner variant="error">{createRaceError}</AlertBanner>}
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>
              New races are added to the end of the event schedule. You can reorder them later from the race list.
            </p>

            <FormControl required>
              <FormControl.Label>Race Name</FormControl.Label>
              <TextInput
                block
                required
                placeholder="e.g. Kyoto Derby"
                value={newRaceForm.name}
                onChange={(e) => setNewRaceForm((c) => ({ ...c, name: e.target.value }))}
                disabled={creatingRace}
              />
            </FormControl>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
              <FormControl>
                <FormControl.Label>Distance (Meters)</FormControl.Label>
                <TextInput
                  block
                  type="number"
                  value={String(newRaceForm.distanceMeters)}
                  onChange={(e) => setNewRaceForm((c) => ({ ...c, distanceMeters: Number(e.target.value) || 1200 }))}
                  disabled={creatingRace}
                />
              </FormControl>

              <FormControl>
                <FormControl.Label>Track Type</FormControl.Label>
                <Select
                  block
                  value={normalizeTrackType(newRaceForm.trackType)}
                  onChange={(e) => setNewRaceForm((c) => ({ ...c, trackType: e.target.value }))}
                  disabled={creatingRace}
                >
                  <Select.Option value="Turf">Turf</Select.Option>
                  <Select.Option value="Dirt">Dirt</Select.Option>
                </Select>
              </FormControl>

              <FormControl required>
                <FormControl.Label>Location</FormControl.Label>
                <TextInput
                  block
                  required
                  placeholder="e.g. Kyoto Racecourse"
                  value={newRaceForm.location}
                  onChange={(e) => setNewRaceForm((c) => ({ ...c, location: e.target.value }))}
                  disabled={creatingRace}
                />
              </FormControl>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
              <FormControl>
                <FormControl.Label>Class Restriction</FormControl.Label>
                <Select
                  block
                  value={newRaceForm.classRestriction || ''}
                  onChange={(e) =>
                    setNewRaceForm((c) => ({
                      ...c,
                      classRestriction: e.target.value ? (e.target.value as ClassTier) : null,
                    }))
                  }
                  disabled={creatingRace}
                >
                  <Select.Option value="">Any Tier Eligibility (None)</Select.Option>
                  {CLASS_TIER_OPTIONS.map((tier) => (
                    <Select.Option key={tier} value={tier}>
                      {tier}
                    </Select.Option>
                  ))}
                </Select>
              </FormControl>

              {selectedEvent && selectedEvent.scoringType === 1 && (
                <FormControl>
                  <FormControl.Label>Race Grade</FormControl.Label>
                  <Select
                    block
                    value={newRaceForm.grade || ''}
                    onChange={(e) => setNewRaceForm((c) => ({ ...c, grade: e.target.value }))}
                    disabled={creatingRace}
                  >
                    <Select.Option value="">-- Choose Grade --</Select.Option>
                    <Select.Option value="OP">OP</Select.Option>
                    <Select.Option value="GIII">GIII</Select.Option>
                    <Select.Option value="GII">GII</Select.Option>
                    <Select.Option value="GI">GI</Select.Option>
                  </Select>
                </FormControl>
              )}
            </div>

            {selectedEvent && selectedEvent.granularParticipation && (
              <FormControl>
                <FormControl.Label>Race Participant Limit</FormControl.Label>
                <TextInput
                  block
                  type="number"
                  min={1}
                  placeholder="Leave blank for unlimited"
                  value={newRaceForm.participantLimit !== null && newRaceForm.participantLimit !== undefined ? String(newRaceForm.participantLimit) : ''}
                  onChange={(e) => {
                    const val = e.target.value
                    setNewRaceForm((c) => ({ ...c, participantLimit: val ? Number(val) : null }))
                  }}
                  disabled={creatingRace}
                />
              </FormControl>
            )}

            {selectedEvent && selectedEvent.isTeamEvent && (
              <FormControl>
                <FormControl.Label>Max Racers Per Team (This Race)</FormControl.Label>
                <TextInput
                  block
                  type="number"
                  min={1}
                  placeholder="e.g. 2 (leave blank for unlimited)"
                  value={newRaceForm.maxMembersPerTeam !== null && newRaceForm.maxMembersPerTeam !== undefined ? String(newRaceForm.maxMembersPerTeam) : ''}
                  onChange={(e) => {
                    const val = e.target.value
                    setNewRaceForm((c) => ({ ...c, maxMembersPerTeam: val ? Number(val) : null }))
                  }}
                  disabled={creatingRace}
                />
              </FormControl>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--borderColor-muted, #d8dee4)' }}>
              <Button type="button" onClick={() => setShowCreateRaceModal(false)} disabled={creatingRace}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={creatingRace}>
                {creatingRace ? 'Creating...' : 'Create Race Track'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {/* EDIT EVENT DETAILS DIALOG */}
      {showEditEventModal && (
        <Dialog
          title="Edit Event Details"
          onClose={() => {
            if (!savingEvent) setShowEditEventModal(false)
          }}
          width="large"
        >
          <form onSubmit={onEditEventSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {eventEditError && <AlertBanner variant="error">{eventEditError}</AlertBanner>}

            <FormControl required>
              <FormControl.Label>Event Name</FormControl.Label>
              <TextInput block required value={editName} onChange={(e) => setEditName(e.target.value)} disabled={savingEvent} />
            </FormControl>

            <FormControl>
              <FormControl.Label>Description</FormControl.Label>
              <Textarea block rows={3} value={editDescription} onChange={(e) => setEditDescription(e.target.value)} disabled={savingEvent} />
            </FormControl>

            {selectedEvent && selectedEvent.scoringType === 1 && (
              <div style={{ borderTop: '1px solid var(--borderColor-muted, #d8dee4)', paddingTop: '12px' }}>
                <FormControl>
                  <FormControl.Label>Points Scoring Rules Source</FormControl.Label>
                  <Select
                    block
                    value={editScoringRulesMode}
                    onChange={(e) => setEditScoringRulesMode(e.target.value as 'STANDARD' | 'CUSTOM')}
                    disabled={savingEvent}
                  >
                    <Select.Option value="STANDARD">Standard Default Tables</Select.Option>
                    <Select.Option value="CUSTOM">Custom Event Tables</Select.Option>
                  </Select>
                </FormControl>

                <EventScoringTablesEditor
                  mode={editScoringRulesMode}
                  value={editCustomScoringTables}
                  onChange={setEditCustomScoringTables}
                />
              </div>
            )}

            <FormControl>
              <FormControl.Label>
                Scheduled Date / Time ({Intl.DateTimeFormat().resolvedOptions().timeZone})
              </FormControl.Label>
              <TextInput block type="datetime-local" value={editScheduledAt} onChange={(e) => setEditScheduledAt(e.target.value)} disabled={savingEvent} />
            </FormControl>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', alignItems: 'center' }}>
              <FormControl>
                <FormControl.Label>Class Tier Eligibility</FormControl.Label>
                <Select
                  block
                  value={editClassRestriction || ''}
                  onChange={(e) => setEditClassRestriction(e.target.value ? (e.target.value as ClassTier) : null)}
                  disabled={savingEvent}
                >
                  <Select.Option value="">Any Tier Eligibility (None)</Select.Option>
                  <Select.Option value="G3">G3</Select.Option>
                  <Select.Option value="G2">G2</Select.Option>
                  <Select.Option value="G1">G1</Select.Option>
                </Select>
              </FormControl>

              <FormControl>
                <Checkbox
                  checked={editSignupsLocked}
                  onChange={(e) => setEditSignupsLocked(e.target.checked)}
                  disabled={savingEvent}
                />
                <FormControl.Label>Lock Event Signups</FormControl.Label>
              </FormControl>
            </div>

            <FormControl>
              <FormControl.Label>Minimum Rating (Elo)</FormControl.Label>
              <TextInput
                block
                type="number"
                min={1}
                placeholder="e.g. 1600 (leave blank for no minimum)"
                value={editMinRating}
                onChange={(e) => setEditMinRating(e.target.value)}
                disabled={savingEvent}
              />
              <FormControl.Caption>
                Requires calibrated competitors (5+ rated races) at or above this rating for self-service signup. Event/Org Admins can still add participants manually.
              </FormControl.Caption>
            </FormControl>

            {(!editGranularParticipation || selectedEvent?.isTeamEvent) && (
              <FormControl>
                <FormControl.Label>{selectedEvent?.isTeamEvent ? 'Team Limit' : 'Participant Limit'}</FormControl.Label>
                <TextInput
                  block
                  type="number"
                  min={1}
                  placeholder={selectedEvent?.isTeamEvent ? 'Leave blank for unlimited teams' : 'Leave blank for unlimited'}
                  value={editParticipantLimit}
                  onChange={(e) => setEditParticipantLimit(e.target.value)}
                  disabled={savingEvent}
                />
              </FormControl>
            )}

            {editGranularParticipation && (
              <FormControl>
                <FormControl.Label>Max Races Per Participant</FormControl.Label>
                <TextInput
                  block
                  type="number"
                  min={1}
                  placeholder="Leave blank for unlimited"
                  value={editMaxConcurrentRaceParticipations}
                  onChange={(e) => setEditMaxConcurrentRaceParticipations(e.target.value)}
                  disabled={savingEvent}
                />
              </FormControl>
            )}

            {selectedEvent?.isTeamEvent && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <FormControl>
                  <FormControl.Label>Max Primary Roster Size (Per Team)</FormControl.Label>
                  <TextInput
                    block
                    type="number"
                    min={1}
                    placeholder="Leave blank for unlimited"
                    value={editMaxPrimaryRosterSize}
                    onChange={(e) => setEditMaxPrimaryRosterSize(e.target.value)}
                    disabled={savingEvent}
                  />
                </FormControl>
                <FormControl>
                  <FormControl.Label>Max Backup Roster Size (Per Team)</FormControl.Label>
                  <TextInput
                    block
                    type="number"
                    min={0}
                    placeholder="Leave blank for unlimited"
                    value={editMaxBackupRosterSize}
                    onChange={(e) => setEditMaxBackupRosterSize(e.target.value)}
                    disabled={savingEvent}
                  />
                </FormControl>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--borderColor-muted, #d8dee4)' }}>
              <Button type="button" onClick={() => setShowEditEventModal(false)} disabled={savingEvent}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={savingEvent}>
                {savingEvent ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {/* CONFIRM RECOMPUTE WARNING DIALOG */}
      {showConfirmModal && (
        <Dialog title="Recalculate Points Warning" onClose={() => setShowConfirmModal(false)} width="medium">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <Flash variant="warning" style={{ fontSize: '13px' }}>
              Changing the event&apos;s scoring tables will trigger an automatic recomputation of points for all existing race results.
            </Flash>
            <p style={{ margin: 0, fontSize: '13px' }}>Are you sure you want to proceed and save these changes?</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--borderColor-muted, #d8dee4)' }}>
              <Button type="button" onClick={() => setShowConfirmModal(false)} disabled={savingEvent}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={savingEvent}
                onClick={async () => {
                  setShowConfirmModal(false)
                  await performSaveEventDetails()
                }}
              >
                {savingEvent ? 'Saving...' : 'Confirm & Save'}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* EDIT RACE DIALOG */}
      {showEditRaceModal && selectedRace && (
        <Dialog
          title="Edit Race Details"
          onClose={() => {
            if (!savingRace) setShowEditRaceModal(false)
          }}
          width="large"
        >
          <form onSubmit={onEditRaceSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {raceEditError && <AlertBanner variant="error">{raceEditError}</AlertBanner>}

            <FormControl required>
              <FormControl.Label>Race Name</FormControl.Label>
              <TextInput block required value={raceEditName} onChange={(e) => setRaceEditName(e.target.value)} disabled={savingRace} />
            </FormControl>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
              <FormControl required>
                <FormControl.Label>Distance (Meters)</FormControl.Label>
                <TextInput
                  block
                  required
                  type="number"
                  value={String(raceEditDistance)}
                  onChange={(e) => setRaceEditDistance(Number(e.target.value) || 0)}
                  disabled={savingRace}
                />
              </FormControl>

              <FormControl required>
                <FormControl.Label>Track Type</FormControl.Label>
                <Select
                  block
                  value={raceEditTrackType}
                  onChange={(e) => setRaceEditTrackType(e.target.value as 'Turf' | 'Dirt')}
                  disabled={savingRace}
                >
                  <Select.Option value="Turf">Turf</Select.Option>
                  <Select.Option value="Dirt">Dirt</Select.Option>
                </Select>
              </FormControl>

              <FormControl required>
                <FormControl.Label>Location</FormControl.Label>
                <TextInput block required value={raceEditLocation} onChange={(e) => setRaceEditLocation(e.target.value)} disabled={savingRace} />
              </FormControl>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
              <FormControl>
                <FormControl.Label>Class Restriction</FormControl.Label>
                <Select
                  block
                  value={raceEditClassRestriction || ''}
                  onChange={(e) => setRaceEditClassRestriction(e.target.value ? (e.target.value as ClassTier) : null)}
                  disabled={savingRace}
                >
                  <Select.Option value="">Any Tier Eligibility (None)</Select.Option>
                  {CLASS_TIER_OPTIONS.map((tier) => (
                    <Select.Option key={tier} value={tier}>
                      {tier}
                    </Select.Option>
                  ))}
                </Select>
              </FormControl>

              {selectedEvent && selectedEvent.scoringType === 1 && (
                <FormControl>
                  <FormControl.Label>Race Grade</FormControl.Label>
                  <Select block value={raceEditGrade || ''} onChange={(e) => setRaceEditGrade(e.target.value || null)} disabled={savingRace}>
                    <Select.Option value="">-- Choose Grade --</Select.Option>
                    <Select.Option value="OP">OP</Select.Option>
                    <Select.Option value="GIII">GIII</Select.Option>
                    <Select.Option value="GII">GII</Select.Option>
                    <Select.Option value="GI">GI</Select.Option>
                  </Select>
                </FormControl>
              )}
            </div>

            {selectedEvent && selectedEvent.granularParticipation && (
              <FormControl>
                <FormControl.Label>Race Participant Limit</FormControl.Label>
                <TextInput
                  block
                  type="number"
                  min={1}
                  placeholder="Leave blank for unlimited"
                  value={raceEditParticipantLimit}
                  onChange={(e) => setRaceEditParticipantLimit(e.target.value)}
                  disabled={savingRace}
                />
              </FormControl>
            )}

            {selectedEvent && selectedEvent.isTeamEvent && (
              <FormControl>
                <FormControl.Label>Max Racers Per Team (This Race)</FormControl.Label>
                <TextInput
                  block
                  type="number"
                  min={1}
                  placeholder="e.g. 2 (leave blank for unlimited)"
                  value={raceEditMaxMembersPerTeam}
                  onChange={(e) => setRaceEditMaxMembersPerTeam(e.target.value)}
                  disabled={savingRace}
                />
              </FormControl>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--borderColor-muted, #d8dee4)' }}>
              <Button type="button" onClick={() => setShowEditRaceModal(false)} disabled={savingRace}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={savingRace}>
                {savingRace ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {/* CONFIRM RACE GRADE CHANGE DIALOG */}
      {showRaceGradeConfirm && (
        <Dialog title="Recalculate Race Points Warning" onClose={() => setShowRaceGradeConfirm(false)} width="medium">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <Flash variant="warning" style={{ fontSize: '13px' }}>
              Changing this race&apos;s grade will immediately recalculate points for all recorded results in this race.
            </Flash>
            <p style={{ margin: 0, fontSize: '13px' }}>Are you sure you want to update the race grade?</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--borderColor-muted, #d8dee4)' }}>
              <Button type="button" onClick={() => setShowRaceGradeConfirm(false)} disabled={savingRace}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={savingRace}
                onClick={async () => {
                  setShowRaceGradeConfirm(false)
                  await performSaveRaceDetails()
                }}
              >
                {savingRace ? 'Saving...' : 'Confirm & Save'}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* CONFIRM STATUS TRANSITION FROM ONGOING */}
      {pendingStatusTransition && (
        <Dialog
          title={`Change Event Status to ${pendingStatusTransition}?`}
          onClose={() => setPendingStatusTransition(null)}
          width="medium"
          footerButtons={[
            {
              buttonType: 'default',
              content: 'Cancel',
              onClick: () => setPendingStatusTransition(null),
              disabled: eventStatusSaving,
            },
            {
              buttonType: 'danger',
              content: `Set to ${pendingStatusTransition}`,
              onClick: () => {
                const next = pendingStatusTransition
                setPendingStatusTransition(null)
                void handleUpdateEventStatus({ status: next })
              },
              disabled: eventStatusSaving,
            },
          ]}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <Flash variant="warning" style={{ fontSize: '13px' }}>
              This event is currently <strong>ONGOING</strong>. Transitioning to{' '}
              <strong>{pendingStatusTransition}</strong>{' '}
              {pendingStatusTransition === 'CONCLUDED'
                ? 'will finalize and lock competition standings.'
                : 'will revert the live event back into setup mode.'}
            </Flash>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
              Are you sure you want to proceed?
            </p>
          </div>
        </Dialog>
      )}

      {/* CONFIRM SOFT / PERMANENT DELETE EVENT DIALOG */}
      {deleteConfirmMode && selectedEvent && (
        <Dialog
          title={deleteConfirmMode === 'permanent' ? 'Permanently Delete Event?' : 'Move Event to Pending Deletion?'}
          onClose={() => {
            if (!deletingEvent) setDeleteConfirmMode(null)
          }}
          width="medium"
          footerButtons={[
            {
              buttonType: 'default',
              content: 'Cancel',
              onClick: () => setDeleteConfirmMode(null),
              disabled: deletingEvent,
            },
            {
              buttonType: 'danger',
              content: deletingEvent
                ? 'Deleting...'
                : deleteConfirmMode === 'permanent'
                  ? 'Delete Permanently'
                  : 'Move to Pending Deletion',
              onClick: () => void handleConfirmDeleteAction(),
              disabled: deletingEvent,
            },
          ]}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <Flash variant="danger" style={{ fontSize: '13px' }}>
              {deleteConfirmMode === 'permanent'
                ? `This will permanently purge "${selectedEvent.name}" along with all races, entries, and standings. This action cannot be undone.`
                : `"${selectedEvent.name}" will be soft-deleted and scheduled for permanent removal in 7 days. You can restore it anytime before then.`}
            </Flash>
          </div>
        </Dialog>
      )}
    </AdminLayout>
  )
}
