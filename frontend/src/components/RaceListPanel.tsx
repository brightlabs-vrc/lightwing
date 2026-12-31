import { useMemo, useState } from 'react'
import type { eventmanager } from '../lib/client'
import { SortableRaceItem } from './SortableRaceItem'
import { RaceListButton } from './RaceListButton'
import { getRaceStatusLabel } from '../lib/raceStatus'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'

interface RaceListPanelProps {
  races: eventmanager.RaceEventDetail[]
  selectedRaceId: string | null
  ongoingRaces: eventmanager.RaceEventDetail[]
  concludedRaces: eventmanager.RaceEventDetail[]
  notStartedRaces: eventmanager.RaceEventDetail[]
  handleSelectRace: (race: eventmanager.RaceEventDetail, switchTab?: boolean) => void
  handleReorderRaces: (orderedRaceIds: string[]) => Promise<void>
  hasStartedOrConcludedRaces: boolean
  setShowCreateRaceModal: (show: boolean) => void
  isPointsEvent?: boolean
}

export function RaceListPanel({
  races,
  selectedRaceId,
  ongoingRaces,
  concludedRaces,
  notStartedRaces,
  handleSelectRace,
  handleReorderRaces,
  hasStartedOrConcludedRaces,
  setShowCreateRaceModal,
  isPointsEvent = false,
}: RaceListPanelProps) {
  const [isReordering, setIsReordering] = useState(false)
  const [draftRaceIds, setDraftRaceIds] = useState<string[]>([])
  const [savingOrder, setSavingOrder] = useState(false)

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const raceById = useMemo(() => new Map(races.map((r) => [r.id, r])), [races])

  const draftRaces = useMemo(() => {
    const resolved: eventmanager.RaceEventDetail[] = []
    const seen = new Set<string>()
    for (const id of draftRaceIds) {
      const r = raceById.get(id)
      if (r) {
        resolved.push(r)
        seen.add(id)
      }
    }
    for (const r of races) {
      if (!seen.has(r.id)) {
        resolved.push(r)
      }
    }
    return resolved
  }, [draftRaceIds, raceById, races])

  const hasOrderChanged = useMemo(() => {
    if (!isReordering || draftRaces.length !== races.length) return false
    return draftRaces.some((r, idx) => r.id !== races[idx]?.id)
  }, [isReordering, draftRaces, races])

  const enterReorderMode = () => {
    setDraftRaceIds(races.map((r) => r.id))
    setIsReordering(true)
  }

  const cancelReorderMode = () => {
    setIsReordering(false)
    setDraftRaceIds([])
  }

  const saveReorderMode = async () => {
    if (!hasOrderChanged) {
      cancelReorderMode()
      return
    }
    setSavingOrder(true)
    try {
      await handleReorderRaces(draftRaces.map((r) => r.id))
      setIsReordering(false)
      setDraftRaceIds([])
    } finally {
      setSavingOrder(false)
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const currentIds = draftRaces.map((r) => r.id)
    const oldIndex = currentIds.indexOf(String(active.id))
    const newIndex = currentIds.indexOf(String(over.id))
    if (oldIndex === -1 || newIndex === -1) return
    setDraftRaceIds(arrayMove(currentIds, oldIndex, newIndex))
  }

  const handleMoveUp = (index: number) => {
    if (index <= 0) return
    const currentIds = draftRaces.map((r) => r.id)
    setDraftRaceIds(arrayMove(currentIds, index, index - 1))
  }

  const handleMoveDown = (index: number) => {
    if (index >= draftRaces.length - 1) return
    const currentIds = draftRaces.map((r) => r.id)
    setDraftRaceIds(arrayMove(currentIds, index, index + 1))
  }

  return (
    <div
      className="primer-box"
      style={{
        width: '100%',
        padding: '14px',
        backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
        <h3 style={{ fontWeight: 600, fontSize: '14px', margin: 0, color: 'var(--fgColor-default, #1f2328)' }}>
          Race Tracks ({races.length})
        </h3>
        <div style={{ display: 'flex', gap: '6px' }}>
          {isReordering ? (
            <>
              <button
                type="button"
                disabled={savingOrder}
                onClick={cancelReorderMode}
                style={{
                  padding: '3px 10px',
                  fontSize: '12px',
                  fontWeight: 500,
                  borderRadius: '6px',
                  cursor: savingOrder ? 'not-allowed' : 'pointer',
                  border: '1px solid var(--borderColor-default, #d0d7de)',
                  backgroundColor: 'var(--bgColor-default, #ffffff)',
                  color: 'var(--fgColor-default, #1f2328)',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingOrder || !hasOrderChanged}
                onClick={() => void saveReorderMode()}
                style={{
                  padding: '3px 10px',
                  fontSize: '12px',
                  fontWeight: 600,
                  borderRadius: '6px',
                  cursor: savingOrder || !hasOrderChanged ? 'not-allowed' : 'pointer',
                  border: '1px solid rgba(31, 35, 40, 0.15)',
                  backgroundColor:
                    hasOrderChanged && !savingOrder
                      ? 'var(--bgColor-success-emphasis, #1f883d)'
                      : 'var(--bgColor-muted, #f6f8fa)',
                  color:
                    hasOrderChanged && !savingOrder
                      ? '#ffffff'
                      : 'var(--fgColor-disabled, #8c959f)',
                }}
              >
                {savingOrder ? 'Saving...' : 'Save Order'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={enterReorderMode}
                style={{
                  padding: '3px 10px',
                  fontSize: '12px',
                  fontWeight: 500,
                  borderRadius: '6px',
                  cursor: 'pointer',
                  border: '1px solid var(--borderColor-default, #d0d7de)',
                  backgroundColor: 'var(--bgColor-default, #ffffff)',
                  color: 'var(--fgColor-default, #1f2328)',
                }}
              >
                Reorder
              </button>
              <button
                type="button"
                onClick={() => setShowCreateRaceModal(true)}
                style={{
                  padding: '3px 10px',
                  fontSize: '12px',
                  fontWeight: 500,
                  borderRadius: '6px',
                  cursor: 'pointer',
                  border: '1px solid var(--borderColor-default, #d0d7de)',
                  backgroundColor: 'var(--bgColor-default, #ffffff)',
                  color: 'var(--fgColor-default, #1f2328)',
                }}
              >
                + Add
              </button>
            </>
          )}
        </div>
      </div>

      {isReordering ? (
        <div>
          <p style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)', margin: '0 0 10px 0', lineHeight: 1.4 }}>
            Drag items or use arrows, then click <strong>Save Order</strong> to apply.
            {hasStartedOrConcludedRaces && (
              <span style={{ display: 'block', marginTop: '4px', color: 'var(--fgColor-attention, #9a6700)' }}>
                Note: Reordering after races have started will update the published event schedule.
              </span>
            )}
          </p>
          {(() => {
            const DndContextAny = DndContext as any
            const SortableContextAny = SortableContext as any
            return (
              <DndContextAny
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContextAny
                  items={draftRaces.map((r) => r.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {draftRaces.map((race, index) => (
                    <SortableRaceItem
                      key={race.id}
                      race={race}
                      isFirst={index === 0}
                      isLast={index === draftRaces.length - 1}
                      isSelected={selectedRaceId === race.id}
                      onSelect={() => void handleSelectRace(race, false)}
                      onMoveUp={() => handleMoveUp(index)}
                      onMoveDown={() => handleMoveDown(index)}
                    />
                  ))}
                </SortableContextAny>
              </DndContextAny>
            )
          })()}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {ongoingRaces.length > 0 && (
            <div>
              <h4 style={{ fontSize: '11px', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.04em', color: 'var(--fgColor-muted, #636c76)', margin: '0 0 6px 0' }}>
                Ongoing ({ongoingRaces.length})
              </h4>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {ongoingRaces.map((race) => (
                  <li key={race.id}>
                    <RaceListButton
                      race={race}
                      isSelected={selectedRaceId === race.id}
                      label={getRaceStatusLabel(race)}
                      showMissingGradeWarning={isPointsEvent && !race.grade}
                      onSelect={() => void handleSelectRace(race, false)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {notStartedRaces.length > 0 && (
            <div>
              <h4 style={{ fontSize: '11px', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.04em', color: 'var(--fgColor-muted, #636c76)', margin: '0 0 6px 0' }}>
                Not Started ({notStartedRaces.length})
              </h4>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {notStartedRaces.map((race) => (
                  <li key={race.id}>
                    <RaceListButton
                      race={race}
                      isSelected={selectedRaceId === race.id}
                      label={getRaceStatusLabel(race)}
                      showMissingGradeWarning={isPointsEvent && !race.grade}
                      onSelect={() => void handleSelectRace(race, false)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {concludedRaces.length > 0 && (
            <div>
              <h4 style={{ fontSize: '11px', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.04em', color: 'var(--fgColor-muted, #636c76)', margin: '0 0 6px 0' }}>
                Concluded ({concludedRaces.length})
              </h4>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {concludedRaces.map((race) => (
                  <li key={race.id}>
                    <RaceListButton
                      race={race}
                      isSelected={selectedRaceId === race.id}
                      label={getRaceStatusLabel(race)}
                      showMissingGradeWarning={isPointsEvent && !race.grade}
                      onSelect={() => void handleSelectRace(race, false)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
