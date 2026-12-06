/**
 * Today + 30-day vault rate chart series (Part 43 boards 43.4 / 43.5).
 * Past vault-use prefers live float snapshots; future uses the demand forecast.
 * Spec: docs/vault-model-data-spec.md
 */
import { sastParts, sastToUtcMs } from '@/lib/routing/routingTime'
import { formatLocalHm, rollingChartWindow } from '@/lib/vault/liquidityRateCurve'
import { LIQUIDITY_LATE_BUMP_PCT } from '@/lib/vault/liquidityRateCurve'

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS

export type TodayRatePoint = {
  t: number
  atMs: number
  ratePct: number
}

export type TodayUsePoint = {
  t: number
  atMs: number
  usePct: number
}

export type TodayChartSeries = {
  ratePoints: TodayRatePoint[]
  usePoints: TodayUsePoint[]
  nowT: number
  nowRatePct: number
  /** Opportunity use at now (demand floor; never collapses to empty external book). */
  nowUsePct: number
  /**
   * Expected vault intensity over today's cycle (demand curve average).
   * Headline “Your daily return” uses this — bank float keeps the desk running
   * even when external USDC use is 0.
   */
  expectedCycleUsePct: number
  /** Live external USDC book use when a fresh sample exists; else null. */
  externalUsePct: number | null
  chartTopPct: number
  axisLabels: { start: string; mid: string; end: string }
  windowStartMs: number
  windowEndMs: number
}

export type Day30ChartPoint = {
  cycleDay: string
  atMs: number
  cycleReturnPct: number
  usePct: number
}

/** Smooth daily demand curve (SAST hour float 0–24). Peaks ~12:30, bump ~17:00. */
export function vaultUseDemandPct(sastHourFloat: number): number {
  let h = sastHourFloat
  if (!Number.isFinite(h)) return 18
  while (h < 0) h += 24
  while (h >= 24) h -= 24
  const g = (mu: number, sigma: number, amp: number) =>
    amp * Math.exp(-0.5 * ((h - mu) / sigma) ** 2)
  // Also wrap evening bump for hours near 0.
  const gWrap = (mu: number, sigma: number, amp: number) => {
    const d = Math.min(Math.abs(h - mu), Math.abs(h + 24 - mu), Math.abs(h - 24 - mu))
    return amp * Math.exp(-0.5 * (d / sigma) ** 2)
  }
  const u =
    14 +
    g(9.0, 2.4, 14) +
    g(12.5, 2.0, 54) +
    gWrap(17.0, 1.5, 16)
  return Math.max(10, Math.min(88, Math.round(u * 10) / 10))
}

/**
 * Utilisation kink: ~1.5%/day at 70% use, steeper toward a 3.0% ceiling.
 * Below the kink: climbs from ~0.55% at empty.
 */
export function baseRateFromUsePct(usePct: number): number {
  const u = Math.max(0, Math.min(100, usePct))
  const U_STAR = 70
  const R_STAR = 1.5
  const R_FLOOR = 0.55
  const R_CEIL = 3.0
  if (u <= U_STAR) {
    return R_FLOOR + (u / U_STAR) * (R_STAR - R_FLOOR)
  }
  const t = Math.min(1, (u - U_STAR) / 28)
  return R_STAR + t * (R_CEIL - R_STAR)
}

/** Forward premium toward forecast rush (§2.5). Hours-to-rush ≤ 0 → spot only. */
export function rateWithForwardPremium(
  nowUsePct: number,
  rushUsePct: number,
  hoursToRush: number
): number {
  const rNow = baseRateFromUsePct(nowUsePct)
  if (!(hoursToRush > 0)) return rNow
  const rRush = baseRateFromUsePct(rushUsePct)
  const lift = Math.max(0, rRush - rNow)
  // Skill weight rises as the rush nears (H ≈ 6 h).
  const w = Math.min(0.88, Math.exp(-hoursToRush / 6) * 0.95)
  return rNow + lift * w
}

function nextRushAtMs(fromMs: number): number {
  const p = sastParts(fromMs)
  let rush = sastToUtcMs(p.year, p.month, p.day, 12, 30)
  if (fromMs >= rush) {
    const tomorrow = new Date(Date.UTC(p.year, p.month - 1, p.day) + DAY_MS)
    rush = sastToUtcMs(
      tomorrow.getUTCFullYear(),
      tomorrow.getUTCMonth() + 1,
      tomorrow.getUTCDate(),
      12,
      30
    )
  }
  return rush
}

export function todayChartTopPct(rates: number[]): number {
  const peak = rates.length ? Math.max(...rates) : 1
  return Math.max(1.3, Math.round(peak * 1.15 * 100) / 100)
}

/** Nearest live sample at or before atMs; null if none in window. */
function liveUseAt(
  atMs: number,
  live: Array<{ atMs: number; usePct: number }> | undefined
): number | null {
  if (!live?.length) return null
  let best: { atMs: number; usePct: number } | null = null
  for (const s of live) {
    if (!(s.atMs <= atMs + 60_000)) continue
    if (!best || s.atMs > best.atMs) best = s
  }
  if (!best) return null
  // Ignore samples older than 45 minutes for a given slot.
  if (atMs - best.atMs > 45 * 60_000) return null
  return Math.max(0, Math.min(100, best.usePct))
}

/**
 * Expected corridor intensity for the cycle (SAST open→return day).
 * This is the internal opportunity path: the desk already runs on bank-committed
 * USD even when the external USDC vault book is idle.
 */
export function expectedCycleUsePctFromDemand(): number {
  let sum = 0
  let n = 0
  // Quarter-hours 09:00–09:00 next (24h cycle), demand curve only.
  for (let i = 0; i < 96; i++) {
    const hourFloat = 9 + i * 0.25
    sum += vaultUseDemandPct(hourFloat)
    n += 1
  }
  return Math.round(sum / Math.max(1, n))
}

/**
 * Half-hour rates + 15-min vault-use over ±12 h centred on now.
 *
 * Use path = max(live external USDC use, demand forecast). Live external use can
 * be 0 while banks still fund the corridor; the demand curve is that internal
 * opportunity cost and must never collapse the Today print to 0%.
 */
export function buildTodayChartSeries(
  nowMs: number,
  delayed = false,
  liveUseSamples?: Array<{ atMs: number; usePct: number }>
): TodayChartSeries {
  const window = rollingChartWindow(nowMs)
  const span = Math.max(1, window.endMs - window.startMs)
  const rushAt = nextRushAtMs(nowMs)
  const rushUse = vaultUseDemandPct(12.5)
  const sortedLive = (liveUseSamples || [])
    .filter((s) => Number.isFinite(s.atMs) && Number.isFinite(s.usePct))
    .slice()
    .sort((a, b) => a.atMs - b.atMs)

  const useAt = (atMs: number): number => {
    const sp = sastParts(atMs)
    const hourFloat = sp.hour + sp.minute / 60 + sp.second / 3600
    const forecast = vaultUseDemandPct(hourFloat)
    if (atMs > nowMs + 30_000) return forecast
    const live = liveUseAt(atMs, sortedLive)
    if (live == null) return forecast
    // Floor on demand: empty external book ≠ idle corridor.
    return Math.max(live, forecast)
  }

  const ratePoints: TodayRatePoint[] = []
  for (let i = 0; i <= 48; i++) {
    const atMs = window.startMs + (i / 48) * span
    const use = useAt(atMs)
    const hoursToRush = (rushAt - atMs) / HOUR_MS
    let rate = rateWithForwardPremium(use, rushUse, hoursToRush)
    if (delayed) rate += LIQUIDITY_LATE_BUMP_PCT
    ratePoints.push({
      t: i / 48,
      atMs,
      ratePct: Math.round(rate * 100) / 100,
    })
  }

  const usePoints: TodayUsePoint[] = []
  for (let i = 0; i <= 96; i++) {
    const atMs = window.startMs + (i / 96) * span
    usePoints.push({
      t: i / 96,
      atMs,
      usePct: Math.round(useAt(atMs) * 10) / 10,
    })
  }

  const nowT = Math.max(0, Math.min(1, (nowMs - window.startMs) / span))
  const nowUse = useAt(nowMs)
  let nowRate = rateWithForwardPremium(nowUse, rushUse, (rushAt - nowMs) / HOUR_MS)
  if (delayed) nowRate += LIQUIDITY_LATE_BUMP_PCT
  nowRate = Math.round(nowRate * 100) / 100
  const externalNow = liveUseAt(nowMs, sortedLive)
  const expectedCycleUsePct = expectedCycleUsePctFromDemand()

  return {
    ratePoints,
    usePoints,
    nowT,
    nowRatePct: nowRate,
    nowUsePct: Math.round(nowUse),
    expectedCycleUsePct,
    externalUsePct: externalNow == null ? null : Math.round(externalNow),
    chartTopPct: todayChartTopPct(ratePoints.map((p) => p.ratePct)),
    axisLabels: {
      start: formatLocalHm(window.startMs),
      mid: `Now ${formatLocalHm(window.centerMs)}`,
      end: formatLocalHm(window.endMs),
    },
    windowStartMs: window.startMs,
    windowEndMs: window.endMs,
  }
}

/** Stable deterministic noise in [-1, 1] from a day key. */
function dayNoise01(cycleDay: string, salt: number): number {
  let h = salt * 374761393
  for (let i = 0; i < cycleDay.length; i++) {
    h = Math.imul(h ^ cycleDay.charCodeAt(i), 1103515245)
  }
  h ^= h >>> 13
  h = Math.imul(h, 1274126177)
  return ((h >>> 0) % 10_000) / 5_000 - 1
}

export function thirtyDayChartTopPct(rates: number[]): number {
  const peak = rates.length ? Math.max(...rates) : 1
  // Round 1.2 × max up to the next 0.1%.
  return Math.ceil(peak * 1.2 * 10) / 10
}

/**
 * Calm autocorrelated 30-day mock:
 * r_t = μ + 0.7(r_{t−1} − μ) + noise; μ ≈ 1.05%, σ ≈ 0.05%; −10% weekends.
 * Vault use follows the same series, scaled ≈ 20–40%.
 */
export function buildCalm30dSeries(nowMs: number, n = 30): Day30ChartPoint[] {
  const MU = 1.05
  const PHI = 0.7
  const SIGMA = 0.05
  const p = sastParts(nowMs)
  const out: Day30ChartPoint[] = []
  let r = MU
  for (let i = n - 1; i >= 0; i--) {
    const utc = Date.UTC(p.year, p.month - 1, p.day) - i * DAY_MS
    const d = new Date(utc)
    const y = d.getUTCFullYear()
    const m = d.getUTCMonth() + 1
    const day = d.getUTCDate()
    const cycleDay = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const atMs = sastToUtcMs(y, m, day, 12, 0)
    const noise = dayNoise01(cycleDay, 17) * SIGMA
    r = MU + PHI * (r - MU) + noise
    const sp = sastParts(atMs)
    const weekend = sp.weekday === 0 || sp.weekday === 6
    let cycleReturnPct = Math.round(r * (weekend ? 0.9 : 1) * 100) / 100
    cycleReturnPct = Math.max(0.55, Math.min(1.8, cycleReturnPct))
    // Map ~0.7–1.5% daily return → ~20–40% avg use.
    const usePct = Math.round(
      Math.max(18, Math.min(42, 20 + ((cycleReturnPct - 0.7) / 0.8) * 20))
    )
    out.push({ cycleDay, atMs, cycleReturnPct, usePct })
  }
  return out
}
