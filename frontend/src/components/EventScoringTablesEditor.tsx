import React from 'react'
import { DEFAULT_SCORING_TABLES } from '../lib/scoringDefaults'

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

  const handleLoadStandardDefaults = () => {
    const updated: Record<string, any> = {
      ...safeValue,
      autoDeferEnabled: masterAutoDeferEnabled,
    }
    for (const grade of grades) {
      updated[grade] = {
        ...DEFAULT_SCORING_TABLES[grade],
        autoDefer: grade === 'OP',
      }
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
                marginBottom: '12px',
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

      {mode === 'STANDARD' && (
        <div
          className={isPixel ? 'bg-retro-bg border-2 border-retro-border rounded p-3' : undefined}
          style={
            isPixel
              ? undefined
              : {
                  backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
                  border: '1px solid var(--borderColor-default, #d0d7de)',
                  padding: '12px',
                  borderRadius: '6px',
                }
          }
        >
          <div
            className={isPixel ? 'font-pixel text-[11px] uppercase text-retro-muted mb-2' : undefined}
            style={
              isPixel
                ? undefined
                : {
                    fontSize: '11px',
                    textTransform: 'uppercase',
                    fontWeight: 600,
                    color: 'var(--fgColor-muted, #636c76)',
                    marginBottom: '8px',
                    letterSpacing: '0.04em',
                  }
            }
          >
            Standard Default Payouts (Positions #1–#10)
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {grades.map((grade) => {
              const stdTable = DEFAULT_SCORING_TABLES[grade]
              return (
                <div
                  key={grade}
                  className={isPixel ? 'flex items-center justify-between gap-2 flex-wrap p-2 rounded bg-retro-surface border border-retro-border text-xs' : undefined}
                  style={
                    isPixel
                      ? undefined
                      : {
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          flexWrap: 'wrap',
                          padding: '6px 10px',
                          borderRadius: '6px',
                          backgroundColor: 'var(--bgColor-default, #ffffff)',
                          border: '1px solid var(--borderColor-muted, #d8dee4)',
                          fontSize: '12px',
                        }
                  }
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <strong className={isPixel ? 'font-pixel text-[11px] text-retro-text' : undefined}>
                      Grade {grade}
                    </strong>
                    {masterAutoDeferEnabled && grade === 'OP' && (
                      <span
                        className={isPixel ? 'font-pixel text-[9px] px-1.5 py-0.5 rounded bg-retro-bg border border-retro-border text-retro-secondary' : undefined}
                        style={
                          isPixel
                            ? undefined
                            : {
                                fontSize: '10px',
                                fontWeight: 600,
                                padding: '1px 6px',
                                borderRadius: '999px',
                                backgroundColor: 'var(--bgColor-accent-muted, #ddf4ff)',
                                color: 'var(--fgColor-accent, #0969da)',
                              }
                        }
                      >
                        Auto-Defer
                      </span>
                    )}
                  </div>
                  <div
                    className={isPixel ? 'font-sans text-[11px] text-retro-muted' : undefined}
                    style={
                      isPixel
                        ? undefined
                        : {
                            fontSize: '11px',
                            color: 'var(--fgColor-muted, #636c76)',
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                          }
                    }
                  >
                    {Array.from({ length: 10 })
                      .map((_, i) => `#${i + 1}: ${stdTable[i + 1] ?? 0}`)
                      .join(' · ')}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {mode === 'CUSTOM' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', margin: '4px 0 12px 0' }}>
            <p
              className={isPixel ? 'font-sans text-xs text-retro-muted m-0' : undefined}
              style={isPixel ? undefined : { fontSize: '12px', color: 'var(--fgColor-muted, #636c76)', margin: 0 }}
            >
              Configure the points allocated to positions 1-10 for each race grade in custom scoring mode.
            </p>
            <button
              type="button"
              onClick={handleLoadStandardDefaults}
              className={
                isPixel
                  ? 'px-2.5 py-1 rounded border border-retro-border bg-retro-surface hover:border-retro-primary font-pixel text-[10px] text-retro-text cursor-pointer'
                  : undefined
              }
              style={
                isPixel
                  ? undefined
                  : {
                      padding: '4px 10px',
                      fontSize: '12px',
                      fontWeight: 500,
                      borderRadius: '6px',
                      border: '1px solid var(--borderColor-default, #d0d7de)',
                      backgroundColor: 'var(--bgColor-default, #ffffff)',
                      color: 'var(--fgColor-default, #1f2328)',
                      cursor: 'pointer',
                    }
              }
            >
              Load Standard Defaults
            </button>
          </div>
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
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(76px, 1fr))', gap: '10px' }}>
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
