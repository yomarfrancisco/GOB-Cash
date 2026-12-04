/**
 * Part 35 — rate panel + details figures for the Earn vault.
 * Intraday / seasonality from liquidityRateCurve; ≈ $ estimates only on the client.
 */
import { sastParts, sastToUtcMs } from '@/lib/routing/routingTime'
import {
  DELIVERY_NOTE,
  deriveDeliveryNoteView,
  formatCountdownHms,
  formatNoteRate,
  liveNoteRatePct,
  nextStepAtMs,
} from '@/lib/vault/deliveryNote'
import {
  LIQUIDITY_LATE_BUMP_PCT,
  LIQUIDITY_MIN_USDC,
  buildIntradayRatePoints,
  chartProgress01,
  deskClockMarkersInWindow,
  displayLiquidityRatePct,
  formatLocalHm,
  liveLiquidityRatePct,
  rateAtOpenTodayPct,
  rollingChartWindow,
  theoreticalHistoryDays,
} from '@/lib/vault/liquidityRateCurve'
import type { VaultPosition } from '@/store/vault'

export const RATE_PANEL_MIN_USDC = LIQUIDITY_MIN_USDC
export const RATE_PANEL_LATE_BUMP_PCT = LIQUIDITY_LATE_BUMP_PCT

export type RatePanelDayPoint = {
  /** Progress through the rolling ±12h window [0, 1]. */
  t: number
  ratePct: number
}

export type RatePanelAxisMarker = {
  t: number
  label: string
  kind: 'open'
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
  /** 09:00 SAST discontinuity line (not an x-axis label). */
  axisMarkers: RatePanelAxisMarker[]
  /** Fixed x-axis slots: window start · live hour · window end (local clock). */
  axisLabels: { start: string; mid: string; end: string }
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

function parseCycleDayKey(cycleDay: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(cycleDay || '').trim())
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) }
}

export function expectedReturnMsForCycleDay(cycleDay: string): number | null {
  const p = parseCycleDayKey(cycleDay)
  if (!p) return null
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

/**
 * Prefer live snapshots when they look like the new yield band (< 3% daily).
 * Otherwise use the theoretical seasonality series so 30d isn't a flat 6%.
 */
export function resolveHistoryForPanel(
  nowMs: number,
  liveHistory: RatePanelHistoryDay[]
): RatePanelHistoryDay[] {
  const plausible = liveHistory.filter((h) => {
    const r = Number(h.cycleReturnPct)
    return Number.isFinite(r) && r > 0 && r < 3
  })
  if (plausible.length >= 7) return plausible.slice(0, 30)
  return theoreticalHistoryDays(nowMs, 30)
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

  const onTimeRatePct = liveLiquidityRatePct(nowMs)
  const dailyReturnPct = displayLiquidityRatePct(nowMs, delayed)

  const nextAt = nextStepAtMs(nowMs)
  const nextRate = nextAt != null ? liveNoteRatePct(nextAt) : null
  const nextUpdateAtMs = delayed ? nextAt ?? nowMs + 60_000 : nextAt

  const history = resolveHistoryForPanel(nowMs, params.history || [])
  const { total30dPct, bestDayPct, lowestDayPct } = summarizeHistory(history)

  const balanceUsdc = Math.max(0, Number(params.position.suppliedUsdc) || 0)
  // $5k scenario only when empty; any funded balance uses that balance.
  const usingMinBaseline = !(balanceUsdc > 0.005)
  const estimateBaseUsdc = usingMinBaseline ? RATE_PANEL_MIN_USDC : balanceUsdc

  // Any credited supply (including dust like $0.01) has a delivery clock.
  const hasSupply = balanceUsdc > 0
  const hh = String(DELIVERY_NOTE.returnTime.hour).padStart(2, '0')
  const mm = String(DELIVERY_NOTE.returnTime.minute).padStart(2, '0')
  let maturesLabel = `Daily · ${hh}:${mm}`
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
    const returnAt = note.returnAtMs
    const p = new Date(returnAt + 2 * 3600_000)
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][p.getUTCDay()] || ''
    const nowP = new Date(nowMs + 2 * 3600_000)
    const tomorrow = new Date(
      Date.UTC(nowP.getUTCFullYear(), nowP.getUTCMonth(), nowP.getUTCDate() + 1)
    )
    const isTomorrow =
      p.getUTCFullYear() === tomorrow.getUTCFullYear() &&
      p.getUTCMonth() === tomorrow.getUTCMonth() &&
      p.getUTCDate() === tomorrow.getUTCDate()
    const sameDay =
      p.getUTCFullYear() === nowP.getUTCFullYear() &&
      p.getUTCMonth() === nowP.getUTCMonth() &&
      p.getUTCDate() === nowP.getUTCDate()
    maturesLabel = sameDay
      ? `Today ${hh}:${mm}`
      : isTomorrow
        ? `Tomorrow ${hh}:${mm}`
        : `${wd} ${hh}:${mm}`.trim()
    // Progress deposit → return. Prefer supply timestamps; if open is still ahead, start at now.
    const suppliedAt =
      Number(params.position.suppliedAtMs) ||
      Number(params.position.lastSupply?.atMs) ||
      0
    const rangeStart =
      suppliedAt > 0 ? suppliedAt : Math.min(note.openAtMs, nowMs)
    const total = Math.max(1, returnAt - rangeStart)
    const elapsed = Math.max(0, Math.min(total, nowMs - rangeStart))
    // Funded positions always show a tick — dust / pre-open otherwise looks empty.
    maturesBarPct = Math.max(2, Math.round((elapsed / total) * 100))
  }

  const stepPoints = buildIntradayRatePoints(nowMs, delayed).map((p) => ({
    t: p.t,
    ratePct: p.ratePct,
  }))
  const window = rollingChartWindow(nowMs)
  const axisMarkers = deskClockMarkersInWindow(window.startMs, window.endMs).map((m) => ({
    t: m.t,
    label: m.label,
    kind: m.kind,
  }))
  const axisLabels = {
    start: formatLocalHm(window.startMs),
    mid: formatLocalHm(window.centerMs),
    end: formatLocalHm(window.endMs),
  }

  return {
    delayed,
    hoursLate,
    onTimeRatePct,
    dailyReturnPct,
    openedRatePct: rateAtOpenTodayPct(nowMs),
    nextStepRatePct: nextRate,
    nextStepAtMs: nextAt,
    nextUpdateAtMs,
    openAtMs: window.startMs,
    returnAtMs: note.returnAtMs,
    cutoffAtMs: note.cutoffAtMs,
    nowProgress: chartProgress01(nowMs),
    stepPoints,
    axisMarkers,
    axisLabels,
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

/** Whole-dollar base for Details (“On $659 · 24 h”) — no “(min)” suffix. */
export function formatEstimateBaseLabel(usdc: number, _usingMin?: boolean): string {
  const rounded = Math.round(Math.max(0, Number(usdc) || 0))
  const spaced = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `On $${spaced}`
}

/** SA Details base: whole-rand (“On R 11 500 · 24 h”). */
export function formatEstimateBaseLabelZar(zar: number): string {
  const rounded = Math.round(Math.max(0, Number(zar) || 0))
  const spaced = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `On R ${spaced}`
}

/** SA Details earn ≈ line in rand. */
export function formatApproxZar(amountZar: number): string {
  const n = Math.max(0, Number(amountZar) || 0)
  if (n >= 999.995) {
    return `≈ R ${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`
  }
  return `≈ R ${n.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`
}

/** Simple APY equivalent (daily × 365), matching Part 35 canvas. */
export function apyEquivalentPct(dailyReturnPct: number): number {
  return Math.round(dailyReturnPct * 365 * 10) / 10
}

export function earnOnBase(baseUsdc: number, ratePct: number): number {
  return Math.round(baseUsdc * (ratePct / 100) * 100) / 100
}

export function formatOpenedFooter(openedRatePct: number, nowMs = Date.now()): string {
  // Cycle opens 09:00 SAST — show that instant in the viewer’s local clock.
  const sp = sastParts(nowMs)
  let open = sastToUtcMs(sp.year, sp.month, sp.day, 9, 0)
  if (nowMs < open) {
    const yday = new Date(Date.UTC(sp.year, sp.month - 1, sp.day) - 24 * 3600_000)
    open = sastToUtcMs(
      yday.getUTCFullYear(),
      yday.getUTCMonth() + 1,
      yday.getUTCDate(),
      9,
      0
    )
  }
  return `Opened ${formatLocalHm(open)} at ${formatRatePct(openedRatePct)}`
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
