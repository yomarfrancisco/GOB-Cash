/**
 * Supplier liquidity yield curve (Part 35+).
 *
 * Thesis (SAST):
 * - Most valuable: ~03:00–12:00 (funds that day before bank rails).
 * - Declines 12:00–15:00 into the 15:00 cutoff (late liquidity often rolls).
 * - Soft ~15:00–18:00, then rises after 18:00 for next-day inventory.
 * - Climbs from midnight and accelerates by 03:00 — cycle restarts.
 *
 * Target band: compete with ~20–30% monthly (≈0.7–1.0% daily typical).
 * Corridor margin context: 10–12% admin band; weekends lean higher to attract inventory.
 *
 * Keep in sync with functions/src/vault/liquidityRateCurve.ts.
 */
import { sastParts, sastToUtcMs } from '@/lib/routing/routingTime'

/** Absolute bump when deliveries are delayed (pill + rate move together). */
export const LIQUIDITY_LATE_BUMP_PCT = 0.25

/** Minimum meaningful supply for Details estimates. */
export const LIQUIDITY_MIN_USDC = 5_000

/** Base intraday keypoints: SAST hour → daily return %. */
const BASE_KEYS: ReadonlyArray<{ hour: number; ratePct: number }> = [
  { hour: 0, ratePct: 0.72 },
  { hour: 3, ratePct: 0.95 },
  { hour: 9, ratePct: 1.0 },
  { hour: 12, ratePct: 0.92 },
  { hour: 15, ratePct: 0.62 },
  { hour: 18, ratePct: 0.55 },
  { hour: 21, ratePct: 0.68 },
  { hour: 24, ratePct: 0.72 },
]

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Piecewise-linear base rate for a SAST time-of-day (hour + fraction). */
export function baseIntradayRatePct(sastHourFloat: number): number {
  let h = sastHourFloat
  if (!Number.isFinite(h)) return BASE_KEYS[0].ratePct
  while (h < 0) h += 24
  while (h >= 24) h -= 24
  for (let i = 0; i < BASE_KEYS.length - 1; i++) {
    const a = BASE_KEYS[i]
    const b = BASE_KEYS[i + 1]
    if (h >= a.hour && h <= b.hour) {
      const t = (h - a.hour) / Math.max(1e-9, b.hour - a.hour)
      return lerp(a.ratePct, b.ratePct, t)
    }
  }
  return BASE_KEYS[0].ratePct
}

/** Black Friday week + late-Dec / early-Jan holiday pressure. */
export function holidayIntensity(year: number, month: number, day: number): number {
  // month is 1–12
  if (month === 11) {
    // Nov: Black Friday week ≈ 4th Thu → following week (rough: 20–30)
    if (day >= 20) return 1.15
  }
  if (month === 12 && day >= 15) return 1.18
  if (month === 1 && day <= 7) return 1.12
  return 1
}

/**
 * Seasonality multiplier: weekends, month-edge scarcity, holidays.
 * Soft-capped so monthly feel stays near the 20–30% band.
 */
export function seasonalityMultiplier(atMs: number): number {
  const p = sastParts(atMs)
  let m = 1
  // Weekend — lean toward higher margin (closer to 12% band) to build inventory.
  if (p.weekday === 0 || p.weekday === 6) m *= 1.12
  // First week + last week of month — less liquidity.
  if (p.day <= 7 || p.day >= 23) m *= 1.08
  m *= holidayIntensity(p.year, p.month, p.day)
  return Math.min(1.28, Math.round(m * 1000) / 1000)
}

export function roundRatePct(pct: number): number {
  return Math.round(pct * 100) / 100
}

/** Live on-time supplier daily return % at `atMs` (no late bump). */
export function liveLiquidityRatePct(atMs: number): number {
  const p = sastParts(atMs)
  const hourFloat = p.hour + p.minute / 60 + p.second / 3600
  const base = baseIntradayRatePct(hourFloat)
  return roundRatePct(base * seasonalityMultiplier(atMs))
}

/** Display / lock rate: on-time curve, plus late bump when delayed. */
export function displayLiquidityRatePct(atMs: number, delayed: boolean): number {
  const live = liveLiquidityRatePct(atMs)
  if (!delayed) return live
  return roundRatePct(live + LIQUIDITY_LATE_BUMP_PCT)
}

/** Most recent 09:00 SAST at or before `atMs`. */
export function chartWindowStartMs(atMs: number): number {
  const p = sastParts(atMs)
  let start = sastToUtcMs(p.year, p.month, p.day, 9, 0)
  if (atMs < start) {
    // Before 09:00 → window started yesterday 09:00.
    const yday = new Date(Date.UTC(p.year, p.month - 1, p.day) - 24 * 3600_000)
    start = sastToUtcMs(
      yday.getUTCFullYear(),
      yday.getUTCMonth() + 1,
      yday.getUTCDate(),
      9,
      0
    )
  }
  return start
}

export function chartWindowEndMs(atMs: number): number {
  return chartWindowStartMs(atMs) + 24 * 3600_000
}

export function chartProgress01(atMs: number): number {
  const start = chartWindowStartMs(atMs)
  const end = start + 24 * 3600_000
  return Math.max(0, Math.min(1, (atMs - start) / (end - start)))
}

/** Hourly samples across the current 09:00→09:00 chart window. */
export function buildIntradayRatePoints(
  atMs: number,
  delayed = false
): Array<{ t: number; ratePct: number; atMs: number }> {
  const start = chartWindowStartMs(atMs)
  const end = start + 24 * 3600_000
  const points: Array<{ t: number; ratePct: number; atMs: number }> = []
  for (let i = 0; i <= 24; i++) {
    const ms = start + i * 3600_000
    const t = i / 24
    points.push({
      t,
      atMs: ms,
      ratePct: displayLiquidityRatePct(Math.min(ms, end - 1), delayed),
    })
  }
  return points
}

/** Next hour boundary after `atMs` (for countdown to next rate step). */
export function nextHourBoundaryMs(atMs: number): number {
  const p = sastParts(atMs)
  const nextHour = p.minute === 0 && p.second === 0 ? p.hour + 1 : p.hour + 1
  if (nextHour >= 24) {
    const tomorrow = new Date(Date.UTC(p.year, p.month - 1, p.day) + 24 * 3600_000)
    return sastToUtcMs(
      tomorrow.getUTCFullYear(),
      tomorrow.getUTCMonth() + 1,
      tomorrow.getUTCDate(),
      0,
      0
    )
  }
  return sastToUtcMs(p.year, p.month, p.day, nextHour, 0)
}

/** Representative daily rate for a SAST calendar day (noon), for 30-day seasonality. */
export function representativeDayRatePct(
  year: number,
  month: number,
  day: number
): number {
  const noon = sastToUtcMs(year, month, day, 12, 0)
  return liveLiquidityRatePct(noon)
}

/** Last `n` SAST calendar days of theoretical daily returns (oldest → newest). */
export function theoreticalHistoryDays(
  nowMs: number,
  n = 30
): Array<{ cycleDay: string; atMs: number; cycleReturnPct: number }> {
  const p = sastParts(nowMs)
  const out: Array<{ cycleDay: string; atMs: number; cycleReturnPct: number }> = []
  for (let i = n - 1; i >= 0; i--) {
    const utc = Date.UTC(p.year, p.month - 1, p.day) - i * 24 * 3600_000
    const d = new Date(utc)
    const y = d.getUTCFullYear()
    const m = d.getUTCMonth() + 1
    const day = d.getUTCDate()
    const atMs = sastToUtcMs(y, m, day, 12, 0)
    const cycleDay = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    out.push({
      cycleDay,
      atMs,
      cycleReturnPct: representativeDayRatePct(y, m, day),
    })
  }
  return out
}

export function rateAtOpenTodayPct(nowMs: number): number {
  const start = chartWindowStartMs(nowMs)
  return liveLiquidityRatePct(start)
}
