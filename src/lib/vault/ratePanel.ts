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
  chartProgress01,
  formatLocalHm,
  liveLiquidityRatePct,
  rateAtOpenTodayPct,
  rollingChartWindow,
} from '@/lib/vault/liquidityRateCurve'
import {
  buildCalm30dSeries,
  buildTodayChartSeries,
  type TodayUsePoint,
} from '@/lib/vault/rateChartSeries'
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
  /** Claim rate on used capital that day (utilisation curve). */
  cycleReturnPct: number
  /** Vault utilisation % (live or illustrative). */
  usePct: number
  /**
   * Per-dollar-supplied quoted return: claim × use/100.
   * Declines when vault use declines.
   */
  quotedReturnPct: number
  /**
   * Realised paid return on supplied (after margin cap).
   * Tracks use; dips below quoted when the cap bites.
   */
  paidReturnPct: number
}

export type RatePanelRushPhase = 'ahead' | 'underway' | 'quiet'

export type RatePanelModel = {
  delayed: boolean
  hoursLate: number | null
  onTimeRatePct: number
  /** Claim rate on used capital (utilisation curve print). */
  dailyReturnPct: number
  /**
   * Your daily return per dollar supplied = claim × expectedCycleUse/100.
   * Expected use is the demand/opportunity path (bank float), never spot-0
   * from an empty external USDC book.
   */
  yourDailyReturnPct: number
  /** Cycle-average demand intensity used for the Today headline. */
  expectedCycleUsePct: number
  openedRatePct: number
  nextStepRatePct: number | null
  nextStepAtMs: number | null
  nextUpdateAtMs: number | null
  openAtMs: number
  returnAtMs: number
  cutoffAtMs: number
  /** Cut-off position in the Today window [0,1], or null if outside. */
  cutoffT: number | null
  nowProgress: number
  stepPoints: RatePanelDayPoint[]
  /** 15-min vault-use samples for the Today area. */
  usePoints: TodayUsePoint[]
  /** Y-scale top for Today “Your rate” (per-supplied). */
  todayChartTopPct: number
  /** 09:00 SAST discontinuity line (not an x-axis label). */
  axisMarkers: RatePanelAxisMarker[]
  /** Fixed x-axis slots: window start · live hour · window end (local clock). */
  axisLabels: { start: string; mid: string; end: string }
  history: RatePanelHistoryDay[]
  /** Sum of realised paid daily returns (board 43.8 headline). */
  total30dPct: number | null
  /** Sum of quoted per-supplied daily returns (for reference). */
  totalQuoted30dPct: number | null
  bestDayPct: number | null
  lowestDayPct: number | null
  balanceUsdc: number
  estimateBaseUsdc: number
  usingMinBaseline: boolean
  maturesBarPct: number
  maturesLabel: string
  maturesDelayed: boolean
  /** Spot utilisation — live float snapshot when present. */
  vaultInUsePct: number
  /** True when Today use series includes at least one live sample. */
  liveFloatActive: boolean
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
  totalQuoted30dPct: number | null
  bestDayPct: number | null
  lowestDayPct: number | null
} {
  const paid = history
    .map((h) => Number(h.paidReturnPct))
    .filter((n) => Number.isFinite(n) && n >= 0)
  const quoted = history
    .map((h) => Number(h.quotedReturnPct))
    .filter((n) => Number.isFinite(n) && n >= 0)
  if (!paid.length) {
    return {
      total30dPct: null,
      totalQuoted30dPct: null,
      bestDayPct: null,
      lowestDayPct: null,
    }
  }
  const total = Math.round(paid.reduce((a, b) => a + b, 0) * 100) / 100
  const totalQuoted =
    quoted.length > 0
      ? Math.round(quoted.reduce((a, b) => a + b, 0) * 100) / 100
      : null
  const best = Math.round(Math.max(...paid) * 100) / 100
  const lowest = Math.round(Math.min(...paid) * 100) / 100
  return {
    total30dPct: total,
    totalQuoted30dPct: totalQuoted,
    bestDayPct: best,
    lowestDayPct: lowest,
  }
}

/** Deterministic day hash → which history days the 40% margin cap “bites”. */
function marginCapHaircut(cycleDay: string): number {
  let h = 0
  for (let i = 0; i < cycleDay.length; i++) h = (h * 31 + cycleDay.charCodeAt(i)) >>> 0
  // ~4 of 30 days: haircut so Paid dips below Quoted (board 43.8).
  if (h % 7 === 0) return 0.62 + ((h % 17) / 17) * 0.18
  return 1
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
/**
 * Attach usePct + per-supplied Quoted/Paid.
 * Quoted = claim × use/100 (falls when vault use falls).
 * Paid ≈ Quoted except days the margin cap bites (board 43.8).
 */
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
    const quotedReturnPct =
      rate > 0 ? Math.round(rate * (usePct / 100) * 1000) / 1000 : 0
    const haircut = marginCapHaircut(h.cycleDay)
    const paidReturnPct = Math.round(quotedReturnPct * haircut * 1000) / 1000
    return {
      cycleDay: h.cycleDay,
      atMs: h.atMs,
      cycleReturnPct: rate,
      usePct,
      quotedReturnPct,
      paidReturnPct,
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
  // Live snapshots when they look real; otherwise calm AR(1) mock (board 43.5).
  if (plausible.length >= 7) {
    return enrichHistoryWithVaultUse(plausible.slice(0, 30))
  }
  return enrichHistoryWithVaultUse(buildCalm30dSeries(nowMs, 30))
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
  /** 15-min vaultInUsePct samples from vaultFloatSnapshots. */
  liveUseSamples?: Array<{ atMs: number; usePct: number }>
}): RatePanelModel {
  const nowMs = params.nowMs ?? Date.now()
  const note = deriveDeliveryNoteView(params.position, nowMs)
  const personalLate = note.phase === 'late'
  const desk = deskDelayedFromCycles(params.deskCycles || [], nowMs)
  const delayed = personalLate || desk.delayed
  const hoursLate = personalLate
    ? Math.max(0, Math.round(((nowMs - note.returnAtMs) / 3_600_000) * 10) / 10)
    : desk.hoursLate

  const liveUseSamples = (params.liveUseSamples || []).filter(
    (s) => Number.isFinite(s.atMs) && Number.isFinite(s.usePct)
  )
  const liveFloatActive = liveUseSamples.length > 0
  const todaySeries = buildTodayChartSeries(nowMs, delayed, liveUseSamples)
  const onTimeRatePct = liveLiquidityRatePct(nowMs)
  const dailyReturnPct = todaySeries.nowRatePct

  const nextAt = nextStepAtMs(nowMs)
  const nextRate = nextAt != null ? liveNoteRatePct(nextAt) : null
  const nextUpdateAtMs = delayed ? nextAt ?? nowMs + 60_000 : nextAt

  const history = resolveHistoryForPanel(nowMs, params.history || [])
  const { total30dPct, totalQuoted30dPct, bestDayPct, lowestDayPct } =
    summarizeHistory(history)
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

  const stepPoints: RatePanelDayPoint[] = todaySeries.ratePoints.map((p) => {
    const nearestUse =
      todaySeries.usePoints.reduce((best, u) =>
        Math.abs(u.t - p.t) < Math.abs(best.t - p.t) ? u : best
      ).usePct
    return { t: p.t, ratePct: p.ratePct, usePct: nearestUse }
  })
  const window = rollingChartWindow(nowMs)
  const rush = deriveRushFromSteps({
    nowMs,
    delayed,
    dailyReturnPct,
    stepPoints,
    windowStartMs: window.startMs,
    windowEndMs: window.endMs,
  })

  // Board 43.7: per-supplied return uses expected cycle intensity (demand curve),
  // not live external USDC use — banks already commit USD; empty external ≠ 0%.
  const expectedCycleUsePct = todaySeries.expectedCycleUsePct
  const yourDailyReturnPct =
    Math.round(dailyReturnPct * (expectedCycleUsePct / 100) * 1000) / 1000
  const yourRates = stepPoints.map((p) => p.ratePct * (p.usePct / 100))
  const yourPeak = yourRates.length ? Math.max(...yourRates, yourDailyReturnPct) : yourDailyReturnPct
  const todayChartTopPct = Math.max(0.2, Math.ceil(yourPeak * 1.25 * 20) / 20)

  const span = Math.max(1, window.endMs - window.startMs)
  const cutoffRaw = (note.cutoffAtMs - window.startMs) / span
  const cutoffT =
    Number.isFinite(cutoffRaw) && cutoffRaw > 0.02 && cutoffRaw < 0.98
      ? cutoffRaw
      : null

  return {
    delayed,
    hoursLate,
    onTimeRatePct,
    dailyReturnPct,
    yourDailyReturnPct,
    expectedCycleUsePct,
    openedRatePct: rateAtOpenTodayPct(nowMs),
    nextStepRatePct: nextRate,
    nextStepAtMs: nextAt,
    nextUpdateAtMs,
    openAtMs: window.startMs,
    returnAtMs: note.returnAtMs,
    cutoffAtMs: note.cutoffAtMs,
    cutoffT,
    nowProgress: chartProgress01(nowMs),
    stepPoints,
    usePoints: todaySeries.usePoints,
    todayChartTopPct,
    axisMarkers: [],
    axisLabels: todaySeries.axisLabels,
    history,
    total30dPct,
    totalQuoted30dPct,
    bestDayPct,
    lowestDayPct,
    balanceUsdc,
    estimateBaseUsdc,
    usingMinBaseline,
    maturesBarPct,
    maturesLabel,
    maturesDelayed,
    vaultInUsePct: todaySeries.nowUsePct,
    liveFloatActive,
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

function formatSpacedWhole(amount: number): string {
  return String(Math.round(Math.max(0, Number(amount) || 0))).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ' '
  )
}

export function formatApproxUsd(amount: number): string {
  return `≈ $${formatSpacedWhole(amount)}`
}

/** Whole-dollar base for Details (“On $659 · 24 h”) — no “(min)” suffix. */
export function formatEstimateBaseLabel(usdc: number, _usingMin?: boolean): string {
  return `On $${formatSpacedWhole(usdc)}`
}

/** SA Details base: whole-rand (“On R 11 500 · 24 h”). */
export function formatEstimateBaseLabelZar(zar: number): string {
  return `On R ${formatSpacedWhole(zar)}`
}

/** Earn-line balance: `$659` or `$5 000 (min)`. */
export function formatEarnBalanceUsd(usdc: number, usingMin: boolean): string {
  const core = `$${formatSpacedWhole(usdc)}`
  return usingMin ? `${core} (min)` : core
}

/** Earn-line balance in rand: `R 11 500` or `R 90 000 (min)`. */
export function formatEarnBalanceZar(zar: number, usingMin: boolean): string {
  const core = `R ${formatSpacedWhole(zar)}`
  return usingMin ? `${core} (min)` : core
}

/** Earn ≈ amount in rand. */
export function formatApproxZar(amountZar: number): string {
  return `≈ R ${formatSpacedWhole(amountZar)}`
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
