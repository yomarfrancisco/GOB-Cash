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
  /** Placeholder vault utilisation % at this step (until live U_t). */
  usePct: number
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
  /** Illustrative daily vault utilisation % (follows return until live U_t). */
  usePct: number
}

export type RatePanelRushPhase = 'ahead' | 'underway' | 'quiet'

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
  /** Placeholder spot utilisation until live U_t ships (§2.5). */
  vaultInUsePct: number
  /** Average illustrative vault use over the 30-day history. */
  avgVaultUsePct30d: number | null
  peakRatePct: number
  peakRateAtMs: number
  rushPhase: RatePanelRushPhase
  rushStartMs: number | null
  rushEndMs: number | null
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
/** Attach illustrative usePct that tracks daily returns (placeholder until live U_t). */
export function enrichHistoryWithVaultUse(
  history: Array<{ cycleDay: string; atMs: number; cycleReturnPct: number; usePct?: number }>
): RatePanelHistoryDay[] {
  const rates = history
    .map((h) => Number(h.cycleReturnPct))
    .filter((n) => Number.isFinite(n) && n > 0)
  return history.map((h) => {
    const rate = Number(h.cycleReturnPct) || 0
    const usePct =
      typeof h.usePct === 'number' && Number.isFinite(h.usePct)
        ? Math.round(h.usePct)
        : vaultInUsePctFromRates(rate, rates.length ? rates : [rate || 0.8])
    return {
      cycleDay: h.cycleDay,
      atMs: h.atMs,
      cycleReturnPct: rate,
      usePct,
    }
  })
}

/**
 * Gentle 30-day chart series (Part 43.5): soft undulation around the mean return,
 * with vault use tracking below. Totals / best / lowest stay on the raw history.
 */
export function smoothHistoryFor30dChart(
  history: RatePanelHistoryDay[]
): RatePanelHistoryDay[] {
  if (history.length < 2) return history
  const rates = history.map((h) => h.cycleReturnPct)
  const mean = rates.reduce((a, b) => a + b, 0) / rates.length
  const amp = Math.min(0.07, Math.max(0.035, mean * 0.07))
  const n = history.length - 1
  return history.map((h, i) => {
    const t = i / Math.max(1, n)
    // Two soft waves — matches the calm board, not seasonality spikes.
    const wave =
      Math.sin(t * Math.PI * 2.15) * 0.62 + Math.sin(t * Math.PI * 0.85 + 0.4) * 0.38
    const cycleReturnPct = Math.round((mean + wave * amp) * 100) / 100
    const usePct = Math.round(24 + (0.5 + 0.5 * wave) * 16)
    return {
      cycleDay: h.cycleDay,
      atMs: h.atMs,
      cycleReturnPct,
      usePct,
    }
  })
}

export function resolveHistoryForPanel(
  nowMs: number,
  liveHistory: Array<{ cycleDay: string; atMs: number; cycleReturnPct: number; usePct?: number }>
): RatePanelHistoryDay[] {
  const plausible = liveHistory.filter((h) => {
    const r = Number(h.cycleReturnPct)
    return Number.isFinite(r) && r > 0 && r < 3
  })
  const raw =
    plausible.length >= 7
      ? plausible.slice(0, 30)
      : theoreticalHistoryDays(nowMs, 30).map((h) => ({
          cycleDay: h.cycleDay,
          atMs: h.atMs,
          cycleReturnPct: h.cycleReturnPct,
        }))
  return enrichHistoryWithVaultUse(raw)
}

/** Map rate pressure → placeholder utilisation % until live U_t exists. */
export function vaultInUsePctFromRates(
  nowRatePct: number,
  rates: number[]
): number {
  if (!rates.length) return 28
  const minR = Math.min(...rates)
  const maxR = Math.max(...rates)
  const span = Math.max(0.05, maxR - minR)
  const t = Math.max(0, Math.min(1, (nowRatePct - minR) / span))
  // Band ≈ 18–88%, matching the Today mock range.
  return Math.round(18 + t * 70)
}

/**
 * Rush = elevated forward peak vs current print.
 * Window centered on the forward peak (±1.5h), clipped to the chart.
 */
export function deriveRushFromSteps(params: {
  nowMs: number
  delayed: boolean
  dailyReturnPct: number
  stepPoints: Array<{ t: number; ratePct: number }>
  windowStartMs: number
  windowEndMs: number
}): {
  vaultInUsePct: number
  peakRatePct: number
  peakRateAtMs: number
  rushPhase: RatePanelRushPhase
  rushStartMs: number | null
  rushEndMs: number | null
} {
  const rates = params.stepPoints.map((p) => p.ratePct)
  const vaultInUsePct = vaultInUsePctFromRates(params.dailyReturnPct, rates)

  const future = params.stepPoints.filter((p) => p.t >= 0.5 - 1e-9)
  const scan = future.length ? future : params.stepPoints
  let peak = scan[0]
  for (const p of scan) {
    if (!peak || p.ratePct > peak.ratePct + 1e-9) peak = p
  }
  const peakRatePct = peak?.ratePct ?? params.dailyReturnPct
  const span = Math.max(1, params.windowEndMs - params.windowStartMs)
  const peakRateAtMs =
    peak != null
      ? params.windowStartMs + peak.t * span
      : params.nowMs

  const lift = peakRatePct - params.dailyReturnPct
  const halfWindowMs = 1.5 * 3_600_000
  let rushStartMs: number | null = peakRateAtMs - halfWindowMs
  let rushEndMs: number | null = peakRateAtMs + halfWindowMs
  rushStartMs = Math.max(params.windowStartMs, rushStartMs)
  rushEndMs = Math.min(params.windowEndMs, rushEndMs)

  let rushPhase: RatePanelRushPhase = 'quiet'
  if (!params.delayed && lift >= 0.04 && rushEndMs > params.nowMs) {
    rushPhase =
      params.nowMs >= rushStartMs && params.nowMs <= rushEndMs
        ? 'underway'
        : params.nowMs < rushStartMs
          ? 'ahead'
          : 'quiet'
  }
  if (rushPhase === 'quiet') {
    rushStartMs = null
    rushEndMs = null
  }

  return {
    vaultInUsePct,
    peakRatePct,
    peakRateAtMs,
    rushPhase,
    rushStartMs,
    rushEndMs,
  }
}

export function buildRatePanelModel(params: {
  position: VaultPosition
  nowMs?: number
  history?: Array<{ cycleDay: string; atMs: number; cycleReturnPct: number; usePct?: number }>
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
  const avgVaultUsePct30d =
    history.length > 0
      ? Math.round(history.reduce((s, h) => s + h.usePct, 0) / history.length)
      : null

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

  const rawSteps = buildIntradayRatePoints(nowMs, delayed)
  const rateBand = rawSteps.map((p) => p.ratePct)
  // Utilisation leads rate slightly so the darker vault-use shade reads ahead of the rate print.
  const stepPoints: RatePanelDayPoint[] = rawSteps.map((p, i) => {
    const lead = rawSteps[Math.min(rawSteps.length - 1, i + 1)]?.ratePct ?? p.ratePct
    const blend = p.ratePct * 0.45 + lead * 0.55
    return {
      t: p.t,
      ratePct: p.ratePct,
      usePct: vaultInUsePctFromRates(blend, rateBand),
    }
  })
  const window = rollingChartWindow(nowMs)
  const axisMarkers = deskClockMarkersInWindow(window.startMs, window.endMs).map((m) => ({
    t: m.t,
    label: m.label,
    kind: m.kind,
  }))
  const axisLabels = {
    start: formatLocalHm(window.startMs),
    mid: `Now ${formatLocalHm(window.centerMs)}`,
    end: formatLocalHm(window.endMs),
  }
  const rush = deriveRushFromSteps({
    nowMs,
    delayed,
    dailyReturnPct,
    stepPoints,
    windowStartMs: window.startMs,
    windowEndMs: window.endMs,
  })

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
    vaultInUsePct: rush.vaultInUsePct,
    avgVaultUsePct30d,
    peakRatePct: rush.peakRatePct,
    peakRateAtMs: rush.peakRateAtMs,
    rushPhase: rush.rushPhase,
    rushStartMs: rush.rushStartMs,
    rushEndMs: rush.rushEndMs,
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

/** Whole-dollar base for tile rows (“On $5 000 (min) · 24 h”). */
export function formatEstimateBaseLabel(usdc: number, usingMin?: boolean): string {
  const rounded = Math.round(Math.max(0, Number(usdc) || 0))
  const spaced = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return usingMin ? `On $${spaced} (min)` : `On $${spaced}`
}

/** SA tile base: whole-rand (“On R 11 500 (min) · 24 h”). */
export function formatEstimateBaseLabelZar(zar: number, usingMin?: boolean): string {
  const rounded = Math.round(Math.max(0, Number(zar) || 0))
  const spaced = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return usingMin ? `On R ${spaced} (min)` : `On R ${spaced}`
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

export function formatVaultInUseFooter(vaultInUsePct: number): string {
  return `Vault in use now ${Math.round(vaultInUsePct)}%`
}

export function formatPeakRateFooter(peakRatePct: number, peakRateAtMs: number): string {
  return `Peak rate ${formatRatePct(peakRatePct)} at ${formatLocalHm(peakRateAtMs)}`
}

/**
 * Today rush caption under Daily return.
 * Agent active → “Supplying…”; otherwise imperative “Supply…”.
 * Delayed days keep the late line instead — return null here.
 */
export function formatRushCaption(
  model: RatePanelModel,
  opts: { agentActing?: boolean } = {}
): string | null {
  if (model.delayed) return null
  if (model.rushPhase === 'quiet' || model.rushStartMs == null || model.rushEndMs == null) {
    return null
  }
  const window = `${formatLocalHm(model.rushStartMs)}–${formatLocalHm(model.rushEndMs)}`
  if (model.rushPhase === 'underway') {
    return `Rush under way until ${formatLocalHm(model.rushEndMs)}. Rate tracks vault use.`
  }
  const verb = opts.agentActing ? 'Supplying' : 'Supply'
  return `Rush expected ${window}. ${verb} before it earns more.`
}

export { formatCountdownHms, formatNoteRate }
