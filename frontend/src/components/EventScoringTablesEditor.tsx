import React from 'react'

interface EventScoringTablesEditorProps {
  value: any
  onChange: (value: any) => void
  mode?: 'STANDARD' | 'CUSTOM'
  variant?: 'primer' | 'pixel'
}

export const EventScoringTablesEditor: React.FC<EventScoringTablesEditorProps> = ({
  value,
  onChange,
  mode = 'CUSTOM',
  variant = 'primer',
}) => {
  const grades = ['OP', 'GIII', 'GII', 'GI']
  const safeValue = value && typeof value === 'object' ? value : {}
  const masterAutoDeferEnabled = safeValue.autoDeferEnabled !== false
  const isPixel = variant === 'pixel'

  const handleMasterAutoDeferToggle = (enabled: boolean) => {
    const updated = {
      ...safeValue,
      autoDeferEnabled: enabled,
    }
    onChange(updated)
  }

  const handleCellChange = (grade: string, pos: number, valStr: string) => {
    const intVal = valStr === '' ? 0 : parseInt(valStr, 10) || 0
    const updated = {
      ...safeValue,
      [grade]: {
        ...(safeValue[grade] || {}),
        [pos]: intVal,
      },
    }
    onChange(updated)
  }

  const handleAutoDeferChange = (grade: string, autoDefer: boolean) => {
    const updated = {
      ...safeValue,
      [grade]: {
        ...(safeValue[grade] || {}),
        autoDefer,
      },
    }
    onChange(updated)
  }

  const autoDeferDescription =
    mode === 'STANDARD'
      ? 'When enabled under Standard Default Tables, ungraded competitors placing 1st in an OP race will be marked as Deferred in subsequent races for this event. Uncheck to disable auto-deferral while keeping default points.'
      : 'When enabled, ungraded competitors placing 1st in an auto-deferral race will be marked as Deferred in other races for this event.'

  return (
    <div style={{ marginTop: '12px' }}>
      <div
        className={isPixel ? 'bg-retro-bg border-2 border-retro-border rounded p-3 mb-3' : undefined}
        style={
          isPixel
            ? undefined
            : {
                backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
                border: '1px solid var(--borderColor-default, #d0d7de)',
                padding: '12px',
                borderRadius: '6px',
                marginBottom: mode === 'CUSTOM' ? '12px' : '0',
              }
        }
      >
        <label
          className={isPixel ? 'flex items-center gap-2 font-pixel text-xs text-retro-text cursor-pointer' : undefined}
          style={
            isPixel
              ? undefined
              : {
                  fontSize: '13px',
                  fontWeight: 600,
                  color: 'var(--fgColor-default, #1f2328)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                }
          }
        >
          <input
            type="checkbox"
            checked={masterAutoDeferEnabled}
            onChange={(e) => handleMasterAutoDeferToggle(e.target.checked)}
            className={isPixel ? 'w-4 h-4 accent-retro-primary cursor-pointer' : undefined}
          />
          Enable Auto-Deferral Rules for Ungraded Winners
        </label>
        <p
          className={isPixel ? 'font-sans text-xs text-retro-muted mt-1 ml-6' : undefined}
          style={isPixel ? undefined : { fontSize: '12px', color: 'var(--fgColor-muted, #636c76)', margin: '4px 0 0 22px' }}
        >
          {autoDeferDescription}
        </p>
      </div>

      {mode === 'CUSTOM' && (
        <>
          <p
            className={isPixel ? 'font-sans text-xs text-retro-muted my-2' : undefined}
            style={isPixel ? undefined : { fontSize: '12px', color: 'var(--fgColor-muted, #636c76)', margin: '4px 0 12px 0' }}
          >
            Configure the points allocated to positions 1-10 for each race grade in custom scoring mode.
          </p>
          {grades.map((grade) => {
            const table = safeValue[grade] || {}
            return (
              <div
                key={grade}
                className={isPixel ? 'bg-retro-bg border-2 border-retro-border rounded p-3 mb-2.5' : undefined}
                style={
                  isPixel
                    ? undefined
                    : {
                        backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
                        padding: '12px',
                        borderRadius: '6px',
                        border: '1px solid var(--borderColor-default, #d0d7de)',
                        marginBottom: '10px',
                      }
                }
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                  <h4
                    className={isPixel ? 'font-pixel text-xs uppercase text-retro-muted m-0' : undefined}
                    style={
                      isPixel
                        ? undefined
                        : {
                            fontSize: '11px',
                            textTransform: 'uppercase',
                            fontWeight: 600,
                            color: 'var(--fgColor-muted, #636c76)',
                            margin: 0,
                            letterSpacing: '0.04em',
                          }
                    }
                  >
                    Grade {grade}
                  </h4>
                  <label
                    className={
                      isPixel
                        ? `flex items-center gap-1.5 font-sans text-xs ${masterAutoDeferEnabled ? 'text-retro-text cursor-pointer' : 'text-retro-muted opacity-60 cursor-not-allowed'}`
                        : undefined
                    }
                    style={
                      isPixel
                        ? undefined
                        : {
                            fontSize: '12px',
                            color: masterAutoDeferEnabled ? 'var(--fgColor-default, #1f2328)' : 'var(--fgColor-disabled, #8c959f)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            cursor: masterAutoDeferEnabled ? 'pointer' : 'not-allowed',
                          }
                    }
                  >
                    <input
                      type="checkbox"
                      disabled={!masterAutoDeferEnabled}
                      checked={masterAutoDeferEnabled && (table.autoDefer ?? grade === 'OP')}
                      onChange={(e) => handleAutoDeferChange(grade, e.target.checked)}
                      className={isPixel ? 'accent-retro-primary' : undefined}
                    />
                    Auto-defer 1st place if ungraded
                  </label>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '10px' }}>
                  {Array.from({ length: 10 }).map((_, i) => {
                    const pos = i + 1
                    const pts = table[pos] !== undefined ? table[pos] : ''
                    return (
                      <div key={pos} style={{ margin: 0 }}>
                        <label
                          className={isPixel ? 'block font-sans text-[11px] text-retro-muted mb-0.5' : undefined}
                          style={
                            isPixel
                              ? undefined
                              : {
                                  fontSize: '11px',
                                  color: 'var(--fgColor-muted, #636c76)',
                                  display: 'block',
                                  marginBottom: '2px',
                                }
                          }
                        >
                          Position #{pos}
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={pts}
                          onChange={(e) => handleCellChange(grade, pos, e.target.value)}
                          className={
                            isPixel
                              ? 'w-full h-[30px] px-2 py-1 text-center font-sans text-xs bg-retro-surface text-retro-text border border-retro-border rounded'
                              : undefined
                          }
                          style={
                            isPixel
                              ? undefined
                              : {
                                  padding: '4px 8px',
                                  border: '1px solid var(--borderColor-default, #d0d7de)',
                                  borderRadius: '6px',
                                  textAlign: 'center',
                                  height: '30px',
                                  backgroundColor: 'var(--bgColor-default, #ffffff)',
                                  color: 'var(--fgColor-default, #1f2328)',
                                  fontSize: '12px',
                                  width: '100%',
                                }
                          }
                        />
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
