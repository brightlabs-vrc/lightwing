import type { eventmanager } from './client'
import { DEFAULT_SCORING_TABLES } from './scoringDefaults'

export type EditedResult = {
  position: string
  points: string
  gateNumber: string
  finishTime: string
  margin: string
  passingOrder: string
  final3F: string
  resultStatus: string
}

export const EMPTY_EDIT: EditedResult = {
  position: '',
  points: '0',
  gateNumber: '',
  finishTime: '',
  margin: '',
  passingOrder: '',
  final3F: '',
  resultStatus: '',
}

export type RowState = 'unchanged' | 'new' | 'modified' | 'pending_delete'

export interface DerivedRow {
  member: eventmanager.EventMemberView
  savedResult: eventmanager.RaceResultView | undefined
  edit: EditedResult
  rowState: RowState
}

export interface ChangeSummary {
  newCount: number
  modifiedCount: number
  deletedCount: number
  totalCount: number
}

// Build the initial edit buffer from saved results.
export function editsFromResults(results: eventmanager.RaceResultView[]): Record<string, EditedResult> {
  const nextEdits: Record<string, EditedResult> = {}
  for (const res of results) {
    nextEdits[res.userId] = {
      position: res.position !== null ? String(res.position) : '',
      points: String(res.points),
      gateNumber: res.gateNumber !== null ? String(res.gateNumber) : '',
      finishTime: res.finishTime ?? '',
      margin: res.margin ?? '',
      passingOrder: res.passingOrder ?? '',
      final3F: res.final3F ?? '',
      resultStatus: res.resultStatus ?? '',
    }
  }
  return nextEdits
}

// Derive per-member row state for the standings editor.
export function deriveRows(
  members: eventmanager.EventMemberView[],
  results: eventmanager.RaceResultView[],
  editedResults: Record<string, EditedResult>,
  pendingDeletions: Set<string>,
): DerivedRow[] {
  return members.map((member) => {
    const savedResult = results.find((r) => r.userId === member.userId)
    const edit = editedResults[member.userId] ?? EMPTY_EDIT
    const isPendingDelete = pendingDeletions.has(member.userId)

    let rowState: RowState = 'unchanged'

    if (isPendingDelete) {
      rowState = 'pending_delete'
    } else if (savedResult) {
      const savedPos = savedResult.position !== null ? String(savedResult.position) : ''
      const savedPoints = String(savedResult.points)
      const savedGate = savedResult.gateNumber !== null ? String(savedResult.gateNumber) : ''
      const savedFinish = savedResult.finishTime ?? ''
      const savedMargin = savedResult.margin ?? ''
      const savedPassing = savedResult.passingOrder ?? ''
      const savedFinal3F = savedResult.final3F ?? ''
      const savedStatus = savedResult.resultStatus ?? ''

      if (
        edit.position !== savedPos ||
        edit.points !== savedPoints ||
        edit.gateNumber !== savedGate ||
        edit.finishTime !== savedFinish ||
        edit.margin !== savedMargin ||
        edit.passingOrder !== savedPassing ||
        edit.final3F !== savedFinal3F ||
        edit.resultStatus !== savedStatus
      ) {
        rowState = 'modified'
      }
    } else {
      const isDefault =
        edit.position === '' &&
        (edit.points === '' || edit.points === '0') &&
        edit.gateNumber === '' &&
        edit.finishTime === '' &&
        edit.margin === '' &&
        edit.passingOrder === '' &&
        edit.final3F === '' &&
        edit.resultStatus === ''

      if (!isDefault) {
        rowState = 'new'
      }
    }

    return { member, savedResult, edit, rowState }
  })
}

export function summarizeChanges(rows: DerivedRow[]): ChangeSummary {
  let newCount = 0
  let modifiedCount = 0
  let deletedCount = 0

  for (const d of rows) {
    if (d.rowState === 'new') newCount++
    if (d.rowState === 'modified') modifiedCount++
    if (d.rowState === 'pending_delete') deletedCount++
  }

  return { newCount, modifiedCount, deletedCount, totalCount: newCount + modifiedCount + deletedCount }
}

// Parse a finish time string (m:ss.t / mm:ss.t / ss.t) into seconds.
export function parseFinishTimeToSeconds(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const match = trimmed.match(/^(?:(\d+):)?(\d+)(?:\.(\d+))?$/)
  if (!match) return null
  const minutes = match[1] ? Number(match[1]) : 0
  const seconds = Number(match[2])
  if (Number.isNaN(minutes) || Number.isNaN(seconds)) return null
  return minutes * 60 + seconds + (match[3] ? Number(`0.${match[3]}`) : 0)
}

// Format seconds back into m:ss.t (one decimal) finish time notation.
export function formatSecondsToFinishTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds - minutes * 60
  return `${minutes}:${seconds.toFixed(1).padStart(4, '0')}`
}

// Official netkeiba/JRA margin-to-time-difference table (seconds). Anchors are
// the published values (ranges use their midpoint): dead-heat/nose/head 0,
// neck 0-0.1, 1/2: 0.1, 3/4: 0.1-0.2, 1: 0.2, 1 1/4: 0.2, 1 1/2: 0.2-0.3,
// 1 3/4: 0.3, 2: 0.3, 2 1/2: 0.4, 3: 0.5, 3 1/2: 0.6, 4: 0.7, 5: 0.8-0.9,
// 6: 1.0, 7: 1.1-1.2, 8: 1.3, 9: 1.4-1.5, 10: 1.6, over-10 ("large margin")
// 1.7+. Values between anchors interpolate linearly; beyond 10 lengths it
// extrapolates at ~6 lengths per second.
const MARGIN_LENGTH_TO_SECONDS: Array<[lengths: number, seconds: number]> = [
  [0, 0], [0.5, 0.1], [0.75, 0.15], [1, 0.2], [1.25, 0.2],
  [1.5, 0.25], [1.75, 0.3], [2, 0.3], [2.5, 0.4], [3, 0.5],
  [3.5, 0.6], [4, 0.7], [5, 0.85], [6, 1.0], [7, 1.15],
  [8, 1.3], [9, 1.45], [10, 1.6],
]

function lengthsToSeconds(lengths: number): number {
  if (lengths <= 0) return 0
  const table = MARGIN_LENGTH_TO_SECONDS
  if (lengths >= 10) return 1.6 + (lengths - 10) / 6
  for (let i = 1; i < table.length; i++) {
    if (lengths <= table[i][0]) {
      const [l0, t0] = table[i - 1]
      const [l1, t1] = table[i]
      if (l1 === l0) return t1
      return t0 + ((lengths - l0) / (l1 - l0)) * (t1 - t0)
    }
  }
  return 1.6
}

// Parse the numeric portion of a margin string into lengths. Returns null
// when the string carries no recognizable length value.
function parseMarginLengths(trimmed: string): number | null {
  const match = trimmed.match(/^(?:(\d+)\s*[- ]\s*)?(\d+)\/(\d+)|^(\d+)/)
  if (!match) {
    // Bare "length" with no number means one length.
    if (trimmed.includes('length') || trimmed.includes('馬身')) return 1
    return null
  }
  let whole = 0
  let fraction = 0
  if (match[4]) {
    whole = Number(match[4])
  } else {
    if (match[1]) {
      whole = Number(match[1])
    }
    const num = Number(match[2])
    const den = Number(match[3])
    if (den !== 0) {
      fraction = num / den
    }
  }
  const lengths = whole + fraction
  if (lengths === 0) {
    if (trimmed.includes('length') || trimmed.includes('馬身')) return 1
    return null
  }
  return lengths
}

// isZeroDiffMargin reports whether a margin is a recognized "same time"
// margin (dead-heat/nose/head) as opposed to an empty or unparseable value.
function isZeroDiffMargin(trimmed: string): boolean {
  return (
    trimmed.includes('dead heat') ||
    trimmed.includes('dead-heat') ||
    trimmed === 'dh' ||
    trimmed.includes('同着') ||
    trimmed.includes('nose') ||
    trimmed.includes('ハナ') ||
    trimmed.includes('head') ||
    trimmed.includes('アタマ')
  )
}

// isParsableMargin reports whether a margin string is a recognized netkeiba
// margin — including genuine zero-difference margins (nose/head/dead-heat),
// which are valid and infer the same time as the horse ahead.
export function isParsableMargin(value: string): boolean {
  const trimmed = value.trim().toLowerCase()
  if (!trimmed || trimmed === '—' || trimmed === '-' || trimmed === '0') return false
  if (isZeroDiffMargin(trimmed)) return true
  if (trimmed.includes('neck') || trimmed.includes('クビ')) return true
  if (trimmed.includes('大差') || trimmed.includes('large margin')) return true
  return parseMarginLengths(trimmed) !== null
}

// Neck (クビ) is officially 0-0.1s; use the midpoint for deterministic inference.
const NECK_SECONDS = 0.05
// "Large margin" (大差, 11+ lengths) is officially 1.7s+.
const LARGE_MARGIN_SECONDS = 1.7

// Parse a margin string into a gap in seconds using netkeiba margins.
// Supports lengths, nose/head/neck (plus ハナ/アタマ/クビ/同着/大差/馬身)
// and shorthand like "2 1/2", "1/2", "3/4". Falls back to 0 for "—"/"".
export function parseMarginToSeconds(value: string): number {
  const trimmed = value.trim().toLowerCase()
  if (!trimmed || trimmed === '—' || trimmed === '-' || trimmed === '0') return 0

  if (isZeroDiffMargin(trimmed)) return 0
  if (trimmed.includes('neck') || trimmed.includes('クビ')) return NECK_SECONDS
  if (trimmed.includes('大差') || trimmed.includes('large margin')) return LARGE_MARGIN_SECONDS

  const lengths = parseMarginLengths(trimmed)
  if (lengths === null) return 0
  // Default unit is lengths (bare numbers and fractions like "1/2" included).
  return lengthsToSeconds(lengths)
}

export type PenaltyType = 'NONE' | 'DSQ' | 'DNF' | 'DNS' | 'DEFERRED' | 'POS' | 'PTS'

export interface PenaltyInfo {
  type: PenaltyType
  amount?: number
}

export function parsePenaltyStatus(statusStr: string): PenaltyInfo {
  const upper = (statusStr || '').trim().toUpperCase()
  if (!upper) return { type: 'NONE' }
  if (upper === 'DSQ') return { type: 'DSQ' }
  if (upper === 'DNF') return { type: 'DNF' }
  if (upper === 'DNS') return { type: 'DNS' }
  if (upper === 'DEFERRED') return { type: 'DEFERRED' }

  if (upper.startsWith('PEN (POS-') && upper.endsWith(')')) {
    const amtStr = upper.slice('PEN (POS-'.length, -1).trim()
    const amount = parseInt(amtStr, 10)
    return { type: 'POS', amount: !isNaN(amount) && amount > 0 ? amount : 1 }
  }

  if (upper.startsWith('PEN (PTS-') && upper.endsWith(')')) {
    const amtStr = upper.slice('PEN (PTS-'.length, -1).trim()
    const amount = parseInt(amtStr, 10)
    return { type: 'PTS', amount: !isNaN(amount) && amount > 0 ? amount : 1 }
  }

  return { type: 'NONE' }
}

export function formatPenaltyStatus(type: PenaltyType, amount?: number): string {
  if (type === 'DSQ') return 'DSQ'
  if (type === 'DNF') return 'DNF'
  if (type === 'DNS') return 'DNS'
  if (type === 'DEFERRED') return 'DEFERRED'
  if (type === 'POS') {
    const amt = amount && amount > 0 ? amount : 1
    return `PEN (POS-${amt})`
  }
  if (type === 'PTS') {
    const amt = amount && amount > 0 ? amount : 1
    return `PEN (PTS-${amt})`
  }
  return ''
}

export interface PenaltyResultDetails {
  physicalPosition: number | null
  effectivePosition: number | null
  basePoints: number
  awardedPoints: number
  penaltyType: PenaltyType
  penaltyAmount?: number
  hasPenalty: boolean
}

export function computeRaceEffectiveResults<T extends { position?: number | string | null; resultStatus?: string | null }>(
  items: T[],
  raceGrade?: string | null,
  scoringRulesMode?: string | null,
  customScoringTables?: any | null,
): Map<T, PenaltyResultDetails> {
  const map = new Map<T, PenaltyResultDetails>()

  const getPointsForPos = (p: number): number => {
    if (p < 1 || p > 10 || !raceGrade) return 0
    if (scoringRulesMode === 'CUSTOM' && customScoringTables && customScoringTables[raceGrade]) {
      return customScoringTables[raceGrade][p] ?? 0
    }
    return DEFAULT_SCORING_TABLES[raceGrade]?.[p] ?? 0
  }

  type ActiveFinisher = {
    item: T
    posNum: number
    targetPos: number
    penalty: PenaltyInfo
    basePoints: number
  }

  const terminalPositions = new Set<number>()
  const activeFinishers: ActiveFinisher[] = []

  for (const item of items) {
    const penalty = parsePenaltyStatus(item.resultStatus || '')
    let posNum: number | null = null
    if (typeof item.position === 'number') {
      posNum = item.position > 0 ? item.position : null
    } else if (typeof item.position === 'string' && item.position.trim() !== '') {
      const parsed = parseInt(item.position.trim(), 10)
      if (!isNaN(parsed) && parsed > 0) {
        posNum = parsed
      }
    }

    const isTerminal = penalty.type === 'DSQ' || penalty.type === 'DNF' || penalty.type === 'DNS' || penalty.type === 'DEFERRED'

    if (!posNum || isTerminal) {
      if (posNum && isTerminal) {
        terminalPositions.add(posNum)
      }
      const basePts = posNum ? getPointsForPos(posNum) : 0
      map.set(item, {
        physicalPosition: posNum,
        effectivePosition: null,
        basePoints: basePts,
        awardedPoints: 0,
        penaltyType: penalty.type,
        penaltyAmount: penalty.amount,
        hasPenalty: penalty.type !== 'NONE',
      })
    } else {
      const basePts = getPointsForPos(posNum)
      let targetPos = posNum
      if (penalty.type === 'POS') {
        const amt = penalty.amount && penalty.amount > 0 ? penalty.amount : 1
        targetPos = posNum + amt
      }
      activeFinishers.push({
        item,
        posNum,
        targetPos,
        penalty,
        basePoints: basePts,
      })
    }
  }

  // Sort active finishers by target position ascending.
  // Tie-breaker: finisher with larger original physical position (unpenalized/less-penalized) ranks ahead.
  activeFinishers.sort((a, b) => {
    if (a.targetPos !== b.targetPos) {
      return a.targetPos - b.targetPos
    }
    return b.posNum - a.posNum
  })

  let prevEffectivePos = 0

  for (const finisher of activeFinishers) {
    let numTerminalsAhead = 0
    for (const termPos of terminalPositions) {
      if (termPos < finisher.posNum) {
        numTerminalsAhead++
      }
    }

    let numDemotedPast = 0
    for (const other of activeFinishers) {
      if (other.posNum < finisher.posNum && other.targetPos >= finisher.posNum) {
        numDemotedPast++
      }
    }

    const promotions = numTerminalsAhead + numDemotedPast
    let rawEffectivePos = finisher.posNum - promotions
    if (finisher.penalty.type === 'POS') {
      rawEffectivePos = Math.max(rawEffectivePos, finisher.targetPos)
    }

    const effectivePos = Math.max(rawEffectivePos, prevEffectivePos + 1)
    prevEffectivePos = effectivePos

    let awardedPoints = getPointsForPos(effectivePos)

    if (finisher.penalty.type === 'PTS') {
      const amt = finisher.penalty.amount && finisher.penalty.amount > 0 ? finisher.penalty.amount : 1
      awardedPoints = Math.max(0, awardedPoints - amt)
    }

    map.set(finisher.item, {
      physicalPosition: finisher.posNum,
      effectivePosition: effectivePos,
      basePoints: finisher.basePoints,
      awardedPoints,
      penaltyType: finisher.penalty.type,
      penaltyAmount: finisher.penalty.amount,
      hasPenalty: finisher.penalty.type !== 'NONE',
    })
  }

  return map
}

export function computePenaltyResultDetails(
  positionVal: number | string | null | undefined,
  resultStatusVal: string | null | undefined,
  raceGrade?: string | null,
  scoringRulesMode?: string | null,
  customScoringTables?: any | null,
): PenaltyResultDetails {
  const item = { position: positionVal, resultStatus: resultStatusVal }
  const resMap = computeRaceEffectiveResults([item], raceGrade, scoringRulesMode, customScoringTables)
  return resMap.get(item)!
}

// Infer missing finish times from the leader's time and ordered per-position margins.
// Pure: returns either an error message or the next edits map + inferred count.
export function inferFinishTimes(
  rows: DerivedRow[],
  editedResults: Record<string, EditedResult>,
): { error: string } | { edits: Record<string, EditedResult>; inferredCount: number } {
  // DSQ/DNF/DNS/DEFERRED rows are excluded — they have no valid position and cannot have
  // inferred finish times.
  const activeRows = rows.filter((d) => {
    if (d.rowState === 'pending_delete') return false
    const penalty = parsePenaltyStatus(d.edit.resultStatus)
    return penalty.type !== 'DSQ' && penalty.type !== 'DNF' && penalty.type !== 'DNS' && penalty.type !== 'DEFERRED'
  })

  // 1. Verify all rows have valid numeric positions
  for (const d of activeRows) {
    const posStr = (d.edit.position ?? '').trim()
    if (!posStr || !/^[1-9]\d*$/.test(posStr)) {
      return { error: 'All rows participating in infer time must have numeric finishing positions.' }
    }
  }

  // 2. Check for duplicate positions
  const posSet = new Set<number>()
  for (const d of activeRows) {
    const pos = Number(d.edit.position.trim())
    if (posSet.has(pos)) {
      return { error: `Duplicate position ${pos} detected in standings.` }
    }
    posSet.add(pos)
  }

  // Sort rows ascending by position
  const sortedRows = [...activeRows].sort((a, b) => {
    return Number(a.edit.position.trim()) - Number(b.edit.position.trim())
  })

  if (sortedRows.length === 0) {
    return { error: 'No active rows to infer finish times.' }
  }

  // 3. Verify contiguous positions starting from 1
  for (let i = 0; i < sortedRows.length; i++) {
    const expectedPos = i + 1
    const actualPos = Number(sortedRows[i].edit.position.trim())
    if (actualPos !== expectedPos) {
      return {
        error: `Missing position ${expectedPos} in the standings sequence. Infer time requires contiguous official finishing positions starting from 1.`
      }
    }
  }

  // 4. Position-1 must be the leader and have a valid, parseable finish time
  const leader = sortedRows[0]
  const leaderSeconds = parseFinishTimeToSeconds(leader.edit.finishTime ?? '')
  if (leaderSeconds === null) {
    return { error: 'Unable to parse the leader finish time. Use m:ss.t format (e.g. 1:32.1).' }
  }

  const nextEdits: Record<string, EditedResult> = { ...editedResults }
  let previousSeconds = leaderSeconds
  let inferredCount = 0

  // 5. Apply cumulative margin math for positions 2..N
  for (let i = 1; i < sortedRows.length; i++) {
    const row = sortedRows[i]
    const pos = i + 1
    const marginStr = (row.edit.margin ?? '').trim()

    const isZeroEquivalent = !marginStr || marginStr === '0' || marginStr === '—' || marginStr === '-'
    // Nose/head/dead-heat are genuine zero-difference margins (same time as
    // the horse ahead); only empty or unrecognized margins block inference.
    if (isZeroEquivalent || !isParsableMargin(marginStr)) {
      return { error: `Position ${pos} has an empty or zero margin, which blocks cumulative inference.` }
    }
    const gapSeconds = parseMarginToSeconds(marginStr)

    const currentSeconds = previousSeconds + gapSeconds
    nextEdits[row.member.userId] = {
      ...(nextEdits[row.member.userId] ?? EMPTY_EDIT),
      finishTime: formatSecondsToFinishTime(currentSeconds),
    }
    previousSeconds = currentSeconds
    inferredCount++
  }

  return { edits: nextEdits, inferredCount }
}

// Convert a single edited row into the API payload shape.
export function editedToRaceResultInput(userId: string, edit: EditedResult): eventmanager.RaceResultInput {
  const trimmedPos = edit.position.trim()
  const trimmedStatus = edit.resultStatus.trim()
  return {
    userId,
    position: trimmedPos !== '' ? Number(trimmedPos) : null,
    points: Number(edit.points) || 0,
    gateNumber: edit.gateNumber.trim() !== '' ? Number(edit.gateNumber) : null,
    finishTime: edit.finishTime.trim() !== '' ? edit.finishTime.trim() : null,
    margin: edit.margin.trim() !== '' ? edit.margin.trim() : null,
    passingOrder: edit.passingOrder.trim() !== '' ? edit.passingOrder.trim() : null,
    final3F: edit.final3F.trim() !== '' ? edit.final3F.trim() : null,
    resultStatus: trimmedStatus !== '' ? trimmedStatus : null,
    clearPosition: trimmedPos === '',
    clearStatus: trimmedStatus === '',
  } as unknown as eventmanager.RaceResultInput
}

// Convert a saved result row into the API payload shape (used for full replace).
export function savedToRaceResultInput(saved: eventmanager.RaceResultView): eventmanager.RaceResultInput {
  return {
    userId: saved.userId,
    position: saved.position,
    points: saved.points,
    gateNumber: saved.gateNumber,
    finishTime: saved.finishTime,
    margin: saved.margin,
    passingOrder: saved.passingOrder,
    final3F: saved.final3F,
    resultStatus: saved.resultStatus,
    clearPosition: false,
    clearStatus: false,
  }
}

export type StandingsSortMode = 'auto' | 'position' | 'draw' | 'name'

function parsePositiveInt(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!/^[1-9]\d*$/.test(trimmed)) return null
    const parsed = Number(trimmed)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null
  }
  return null
}

function isTerminalPenaltyType(type: PenaltyType): boolean {
  return type === 'DSQ' || type === 'DNF' || type === 'DNS' || type === 'DEFERRED'
}

export function isRowTerminal(row: DerivedRow): boolean {
  return isTerminalPenaltyType(parsePenaltyStatus(row.edit.resultStatus).type)
}

export function sortDerivedRows(
  rows: DerivedRow[],
  sortMode: StandingsSortMode,
  isRaceNotStarted: boolean,
): DerivedRow[] {
  const effectiveMode: Exclude<StandingsSortMode, 'auto'> =
    sortMode === 'auto' ? (isRaceNotStarted ? 'draw' : 'position') : sortMode

  const indexed = rows.map((row, index) => ({ row, index }))

  const compareOptionalNumber = (a: number | null, b: number | null): number => {
    if (a !== null && b !== null) return a - b
    if (a !== null) return -1
    if (b !== null) return 1
    return 0
  }

  const compareNames = (a: DerivedRow, b: DerivedRow): number => {
    const cmp = a.member.name.localeCompare(b.member.name, undefined, { sensitivity: 'base' })
    if (cmp !== 0) return cmp
    return a.member.userId.localeCompare(b.member.userId)
  }

  indexed.sort((aItem, bItem) => {
    const a = aItem.row
    const b = bItem.row

    // Pending deletions always sink to the bottom
    const aDeleted = a.rowState === 'pending_delete' ? 1 : 0
    const bDeleted = b.rowState === 'pending_delete' ? 1 : 0
    if (aDeleted !== bDeleted) return aDeleted - bDeleted

    if (effectiveMode === 'name') {
      const nameCmp = compareNames(a, b)
      return nameCmp !== 0 ? nameCmp : aItem.index - bItem.index
    }

    if (effectiveMode === 'draw') {
      const drawCmp = compareOptionalNumber(
        parsePositiveInt(a.edit.gateNumber),
        parsePositiveInt(b.edit.gateNumber),
      )
      if (drawCmp !== 0) return drawCmp
      const nameCmp = compareNames(a, b)
      return nameCmp !== 0 ? nameCmp : aItem.index - bItem.index
    }

    // 'position' mode: active finishers (ranked, then unranked) -> terminal penalties
    const aTerm = isRowTerminal(a) ? 1 : 0
    const bTerm = isRowTerminal(b) ? 1 : 0
    if (aTerm !== bTerm) return aTerm - bTerm

    if (aTerm === 0) {
      const posCmp = compareOptionalNumber(
        parsePositiveInt(a.edit.position),
        parsePositiveInt(b.edit.position),
      )
      if (posCmp !== 0) return posCmp
    }

    const drawCmp = compareOptionalNumber(
      parsePositiveInt(a.edit.gateNumber),
      parsePositiveInt(b.edit.gateNumber),
    )
    if (drawCmp !== 0) return drawCmp

    const nameCmp = compareNames(a, b)
    return nameCmp !== 0 ? nameCmp : aItem.index - bItem.index
  })

  return indexed.map((item) => item.row)
}

export function getNextAvailableNumber(
  rows: DerivedRow[],
  field: 'position' | 'gateNumber',
): number {
  const used = new Set<number>()
  for (const row of rows) {
    if (row.rowState === 'pending_delete') continue
    if (field === 'position' && isRowTerminal(row)) continue
    const val = parsePositiveInt(row.edit[field])
    if (val !== null) used.add(val)
  }
  let candidate = 1
  while (used.has(candidate)) {
    candidate++
  }
  return candidate
}

export function isRowEligibleForField(
  row: DerivedRow,
  field: 'position' | 'gateNumber',
): boolean {
  if (row.rowState === 'pending_delete') return false
  if (field === 'position' && isRowTerminal(row)) return false
  return true
}

export function reorderAndRenumberRows(
  orderedRows: DerivedRow[],
  activeUserId: string,
  overUserId: string,
  field: 'position' | 'gateNumber',
): Record<string, Partial<EditedResult>> {
  const eligible = orderedRows.filter((r) => isRowEligibleForField(r, field))
  const oldIndex = eligible.findIndex((r) => r.member.userId === activeUserId)
  const newIndex = eligible.findIndex((r) => r.member.userId === overUserId)
  if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
    return {}
  }

  const nextOrder = [...eligible]
  const [moved] = nextOrder.splice(oldIndex, 1)
  nextOrder.splice(newIndex, 0, moved)

  const patches: Record<string, Partial<EditedResult>> = {}
  nextOrder.forEach((row, idx) => {
    const nextVal = String(idx + 1)
    if (row.edit[field] !== nextVal) {
      patches[row.member.userId] = { [field]: nextVal }
    }
  })
  return patches
}

export function autoAssignSequential(
  orderedRows: DerivedRow[],
  field: 'position' | 'gateNumber',
  options?: { shuffle?: boolean; preserveExisting?: boolean; rng?: () => number },
): Record<string, Partial<EditedResult>> {
  const eligible = orderedRows.filter((r) => isRowEligibleForField(r, field))
  if (eligible.length === 0) return {}

  const patches: Record<string, Partial<EditedResult>> = {}

  if (options?.preserveExisting) {
    const used = new Set<number>()
    for (const row of eligible) {
      const val = parsePositiveInt(row.edit[field])
      if (val !== null) used.add(val)
    }
    let nextNum = 1
    for (const row of eligible) {
      if (parsePositiveInt(row.edit[field]) !== null) continue
      while (used.has(nextNum)) nextNum++
      used.add(nextNum)
      patches[row.member.userId] = { [field]: String(nextNum) }
      nextNum++
    }
    return patches
  }

  const sequence = [...eligible]
  if (options?.shuffle) {
    const rng = options.rng ?? Math.random
    for (let i = sequence.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      const tmp = sequence[i]
      sequence[i] = sequence[j]
      sequence[j] = tmp
    }
  }

  sequence.forEach((row, idx) => {
    const nextVal = String(idx + 1)
    if (row.edit[field] !== nextVal) {
      patches[row.member.userId] = { [field]: nextVal }
    }
  })

  return patches
}

export function findDuplicateFieldValues(
  rows: DerivedRow[],
  field: 'position' | 'gateNumber',
): Set<string> {
  const valueToUsers = new Map<number, string[]>()
  for (const row of rows) {
    if (!isRowEligibleForField(row, field)) continue
    const val = parsePositiveInt(row.edit[field])
    if (val === null) continue
    const list = valueToUsers.get(val) ?? []
    list.push(row.member.userId)
    valueToUsers.set(val, list)
  }

  const duplicates = new Set<string>()
  for (const users of valueToUsers.values()) {
    if (users.length > 1) {
      for (const userId of users) {
        duplicates.add(userId)
      }
    }
  }
  return duplicates
}

export function sortRaceResultInputs(
  inputs: eventmanager.RaceResultInput[],
): eventmanager.RaceResultInput[] {
  return [...inputs].sort((a, b) => {
    const aPos = parsePositiveInt(a.position)
    const bPos = parsePositiveInt(b.position)
    if (aPos !== null && bPos !== null && aPos !== bPos) return aPos - bPos
    if (aPos !== null && bPos === null) return -1
    if (aPos === null && bPos !== null) return 1

    const aGate = parsePositiveInt(a.gateNumber)
    const bGate = parsePositiveInt(b.gateNumber)
    if (aGate !== null && bGate !== null && aGate !== bGate) return aGate - bGate
    if (aGate !== null && bGate === null) return -1
    if (aGate === null && bGate !== null) return 1

    return a.userId.localeCompare(b.userId)
  })
}

