/**
 * Part 35 — rate panel + details figures for the Earn vault.
 * Rates / steps mirror deliveryNote + MCP liveCycleReturnPct.
 * Only ≈ $ estimates are derived on the client.
 */
import {
  DELIVERY_NOTE,
  deriveDeliveryNoteView,
  formatCountdownHms,
  formatNoteRate,
  liveNoteRatePct,
  nextStepAtMs,
  noteCycleWindow,
} from '@/lib/vault/deliveryNote'
import type { VaultPosition } from '@/store/vault'

/** Display baseline when the vault is empty (Part 35). */
export const RATE_PANEL_MIN_USDC = 5_000

/**
 * Extra daily return when deliveries are delayed.
 * Pill + higher rate always move together.
 */
export const RATE_PANEL_LATE_BUMP_PCT = 0.55

export type RatePanelDayPoint = {
  /** Progress through the 24h cycle [0, 1], 09:00 → next 09:00. */
  t: number
  ratePct: number
}

export type RatePanelHistoryDay = {
  cycleDay: string
  atMs: number
  cycleReturnPct: number
}

export type RatePanelModel = {
  delayed: boolean
  hoursLate: number | null
  onTimeRatePct: number
  dailyReturnPct: number
  openedRatePct: number
  nextStepRatePct: number | null
  nextStepAtMs: number | null
  nextUpdateAtMs: number | null
  openAtMs: number
  returnAtMs: number
  cutoffAtMs: number
  nowProgress: number
  stepPoints: RatePanelDayPoint[]
  history: RatePanelHistoryDay[]
  total30dPct: number | null
  bestDayPct: number | null
  lowestDayPct: number | null
  balanceUsdc: number
  estimateBaseUsdc: number
  usingMinBaseline: boolean
  maturesBarPct: number
  maturesLabel: string
  maturesDelayed: boolean
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n))
}

/** Hourly step ladder for the joined 09:00→09:00 cycle (past + expected). */
export function buildTodayStepPoints(nowMs: number): RatePanelDayPoint[] {
  const { openAtMs, returnAtMs } = noteCycleWindow(nowMs)
  const span = Math.max(1, returnAtMs - openAtMs)
  const points: RatePanelDayPoint[] = []
  // Sample on the hour from open through return (inclusive).
  for (let tMs = openAtMs; tMs <= returnAtMs + 1; tMs += 60 * 60_000) {
    const at = Math.min(tMs, returnAtMs)
    points.push({
      t: clamp01((at - openAtMs) / span),
      ratePct: liveNoteRatePct(Math.min(at, returnAtMs - 1)),
    })
  }
  // Ensure last point is return morning.
  const last = points[points.length - 1]
  if (!last || last.t < 1) {
    points.push({ t: 1, ratePct: DELIVERY_NOTE.preorderRatePct })
  }
  return points
}

export function cycleProgress01(nowMs: number): number {
  const { openAtMs, returnAtMs } = noteCycleWindow(nowMs)
  return clamp01((nowMs - openAtMs) / Math.max(1, returnAtMs - openAtMs))
}

function parseCycleDayKey(cycleDay: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(cycleDay || '').trim())
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) }
}

/** Expected return instant for a vault cycle day key (next calendar day 09:00 SAST). */
export function expectedReturnMsForCycleDay(cycleDay: string): number | null {
  const p = parseCycleDayKey(cycleDay)
  if (!p) return null
  // SAST = UTC+2 → 09:00 SAST = 07:00 UTC
  return Date.UTC(p.y, p.m - 1, p.d + 1, 7, 0, 0)
}

export function summarizeHistory(history: RatePanelHistoryDay[]): {
  total30dPct: number | null
  bestDayPct: number | null
  lowestDayPct: number | null
} {
  const rates = history
    .map((h) => Number(h.cycleReturnPct))
    .filter((n) => Number.isFinite(n) && n > 0)
  if (!rates.length) {
    return { total30dPct: null, bestDayPct: null, lowestDayPct: null }
  }
  const total = Math.round(rates.reduce((a, b) => a + b, 0) * 100) / 100
  const best = Math.round(Math.max(...rates) * 100) / 100
  const lowest = Math.round(Math.min(...rates) * 100) / 100
  return { total30dPct: total, bestDayPct: best, lowestDayPct: lowest }
}

export function deskDelayedFromCycles(
  cycles: Array<{ cycleDay?: string; status?: string; atMs?: number }>,
  nowMs: number
): { delayed: boolean; hoursLate: number | null } {
  for (const c of cycles) {
    const status = String(c.status || '')
    if (status === 'settled' || status === 'preopen') continue
    const ret = c.cycleDay ? expectedReturnMsForCycleDay(String(c.cycleDay)) : null
    if (ret == null || nowMs < ret) continue
    const hoursLate = Math.max(0, (nowMs - ret) / 3_600_000)
    if (hoursLate >= 0.05) {
      return { delayed: true, hoursLate: Math.round(hoursLate * 10) / 10 }
    }
  }
  return { delayed: false, hoursLate: null }
}

export function buildRatePanelModel(params: {
  position: VaultPosition
  nowMs?: number
  history?: RatePanelHistoryDay[]
  deskCycles?: Array<{ cycleDay?: string; status?: string; atMs?: number }>
}): RatePanelModel {
  const nowMs = params.nowMs ?? Date.now()
  const note = deriveDeliveryNoteView(params.position, nowMs)
  const personalLate = note.phase === 'late'
  const desk = deskDelayedFromCycles(params.deskCycles || [], nowMs)
  const delayed = personalLate || desk.delayed
  const hoursLate = personalLate
    ? Math.max(0, Math.round(((nowMs - note.returnAtMs) / 3_600_000) * 10) / 10)
    : desk.hoursLate

  const onTimeRatePct = liveNoteRatePct(nowMs)
  const dailyReturnPct = delayed
    ? Math.round((onTimeRatePct + RATE_PANEL_LATE_BUMP_PCT) * 100) / 100
    : onTimeRatePct

  const nextAt = nextStepAtMs(nowMs)
  const nextRate = nextAt != null ? liveNoteRatePct(nextAt) : null
  // When delayed, countdown is to the next status refresh (top of next minute / next step / return).
  const nextUpdateAtMs = delayed
    ? nextAt ?? note.returnAtMs + 60_000
    : nextAt

  const history = (params.history || []).slice(0, 30)
  const { total30dPct, bestDayPct, lowestDayPct } = summarizeHistory(history)

  const balanceUsdc = Math.max(0, Number(params.position.suppliedUsdc) || 0)
  const usingMinBaseline = !(balanceUsdc > 0.005)
  const estimateBaseUsdc = usingMinBaseline ? RATE_PANEL_MIN_USDC : balanceUsdc

  const hasSupply = balanceUsdc > 0.005
  let maturesLabel = `Daily · ${String(DELIVERY_NOTE.returnTime.hour).padStart(2, '0')}:${String(DELIVERY_NOTE.returnTime.minute).padStart(2, '0')}`
  let maturesBarPct = 0
  let maturesDelayed = false
  if (delayed && (hasSupply || desk.delayed)) {
    maturesDelayed = true
    const hrs = hoursLate ?? 0
    const rounded = hrs < 1 ? Math.max(1, Math.round(hrs * 60) / 60) : Math.round(hrs)
    maturesLabel =
      hrs < 1 ? `Running ~${Math.max(1, Math.round(hrs * 60))} min late` : `Running ~${rounded} h late`
    maturesBarPct = 100
  } else if (hasSupply) {
    const p = new Date(note.returnAtMs + 2 * 3600_000)
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][p.getUTCDay()]
    // "Tomorrow 09:00" when return is the next SAST morning relative to now.
    const nowP = new Date(nowMs + 2 * 3600_000)
    const sameDay =
      p.getUTCFullYear() === nowP.getUTCFullYear() &&
      p.getUTCMonth() === nowP.getUTCMonth() &&
      p.getUTCDate() === nowP.getUTCDate()
    const hh = String(DELIVERY_NOTE.returnTime.hour).padStart(2, '0')
    const mm = String(DELIVERY_NOTE.returnTime.minute).padStart(2, '0')
    maturesLabel = sameDay ? `Today ${hh}:${mm}` : `Tomorrow ${hh}:${mm}`
    if (!sameDay && wd) {
      // Prefer Tomorrow when return is next calendar morning.
      const tomorrow = new Date(Date.UTC(nowP.getUTCFullYear(), nowP.getUTCMonth(), nowP.getUTCDate() + 1))
      const isTomorrow =
        p.getUTCFullYear() === tomorrow.getUTCFullYear() &&
        p.getUTCMonth() === tomorrow.getUTCMonth() &&
        p.getUTCDate() === tomorrow.getUTCDate()
      maturesLabel = isTomorrow ? `Tomorrow ${hh}:${mm}` : `${wd} ${hh}:${mm}`
    }
    maturesBarPct = note.barPct
  }

  return {
    delayed,
    hoursLate,
    onTimeRatePct,
    dailyReturnPct,
    openedRatePct: DELIVERY_NOTE.openRatePct,
    nextStepRatePct: nextRate,
    nextStepAtMs: nextAt,
    nextUpdateAtMs,
    openAtMs: note.openAtMs,
    returnAtMs: note.returnAtMs,
    cutoffAtMs: note.cutoffAtMs,
    nowProgress: cycleProgress01(nowMs),
    stepPoints: buildTodayStepPoints(nowMs),
    history,
    total30dPct,
    bestDayPct,
    lowestDayPct,
    balanceUsdc,
    estimateBaseUsdc,
    usingMinBaseline,
    maturesBarPct,
    maturesLabel,
    maturesDelayed,
  }
}

export function formatRatePct(pct: number): string {
  return `${formatNoteRate(pct)}%`
}

export function formatApproxUsd(amount: number): string {
  const n = Math.max(0, Number(amount) || 0)
  if (n >= 999.995) {
    return `≈ $${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`
  }
  return `≈ $${n.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`
}

export function formatEstimateBaseLabel(usdc: number, usingMin: boolean): string {
  const rounded = Math.round(usdc)
  const spaced = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return usingMin ? `On $${spaced} (min)` : `On $${spaced}`
}

/** Simple APY equivalent (daily × 365), matching Part 35 canvas. */
export function apyEquivalentPct(dailyReturnPct: number): number {
  return Math.round(dailyReturnPct * 365 * 10) / 10
}

export function earnOnBase(baseUsdc: number, ratePct: number): number {
  return Math.round(baseUsdc * (ratePct / 100) * 100) / 100
}

export function formatOpenedFooter(openedRatePct: number): string {
  const hh = String(DELIVERY_NOTE.openTime.hour).padStart(2, '0')
  const mm = String(DELIVERY_NOTE.openTime.minute).padStart(2, '0')
  return `Opened ${hh}:${mm} at ${formatRatePct(openedRatePct)}`
}

export function formatTodayCountdown(
  model: RatePanelModel,
  nowMs: number
): { text: string; strong: string } | null {
  if (model.delayed) {
    const target = model.nextUpdateAtMs
    if (target == null) return null
    return {
      text: 'Next update in ',
      strong: formatCountdownHms(target - nowMs),
    }
  }
  if (model.nextStepAtMs != null && model.nextStepRatePct != null) {
    return {
      text: `${formatRatePct(model.nextStepRatePct)} in `,
      strong: formatCountdownHms(model.nextStepAtMs - nowMs),
    }
  }
  return null
}

export { formatCountdownHms, formatNoteRate }
