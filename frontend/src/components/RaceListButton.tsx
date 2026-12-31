import { Label } from '@primer/react'
import type { eventmanager } from '../lib/client'

interface RaceListButtonProps {
  race: eventmanager.RaceEventDetail
  isSelected: boolean
  label: string
  showMissingGradeWarning?: boolean
  onSelect: () => void
}

export function RaceListButton({
  race,
  isSelected,
  label,
  showMissingGradeWarning = false,
  onSelect,
}: RaceListButtonProps) {
  const labelVariant =
    label === 'Live' ? 'success' : label === 'Done' ? 'secondary' : 'accent'

  return (
    <button
      type="button"
      onClick={onSelect}
      style={{
        width: '100%',
        textAlign: 'left',
        padding: '8px 12px',
        backgroundColor: isSelected ? 'var(--bgColor-accent-muted, #ddf4ff)' : 'var(--bgColor-default, #ffffff)',
        color: isSelected ? 'var(--fgColor-accent, #0969da)' : 'var(--fgColor-default, #1f2328)',
        fontWeight: isSelected ? 600 : 400,
        border: isSelected
          ? '1px solid var(--borderColor-accent-emphasis, #0969da)'
          : '1px solid var(--borderColor-default, #d0d7de)',
        borderRadius: '6px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        cursor: 'pointer',
        fontSize: '13px',
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, overflow: 'hidden' }}>
        {showMissingGradeWarning && (
          <span
            title="Missing race grade — points will resolve to 0"
            aria-label="Missing race grade"
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '999px',
              backgroundColor: 'var(--bgColor-attention-emphasis, #9a6700)',
              flexShrink: 0,
            }}
          />
        )}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          #{race.sequence}. {race.name}
        </span>
      </span>
      <Label variant={labelVariant} size="small">
        {label}
      </Label>
    </button>
  )
}
