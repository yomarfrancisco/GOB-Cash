/**
 * Supplier liquidity yield curve — mirror of src/lib/vault/liquidityRateCurve.ts.
 * Keep both files aligned.
 */

export const LIQUIDITY_LATE_BUMP_PCT = 0.25

const SAST_OFFSET_MS = 2 * 60 * 60 * 1000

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

function sastParts(atMs: number): {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  weekday: number
} {
  const d = new Date(atMs + SAST_OFFSET_MS)
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    weekday: d.getUTCDay(),
  }
}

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

function holidayIntensity(year: number, month: number, day: number): number {
  if (month === 11 && day >= 20) return 1.15
  if (month === 12 && day >= 15) return 1.18
  if (month === 1 && day <= 7) return 1.12
  return 1
}

export function seasonalityMultiplier(atMs: number): number {
  const p = sastParts(atMs)
  let m = 1
  if (p.weekday === 0 || p.weekday === 6) m *= 1.12
  if (p.day <= 7 || p.day >= 23) m *= 1.08
  m *= holidayIntensity(p.year, p.month, p.day)
  return Math.min(1.28, Math.round(m * 1000) / 1000)
}

export function roundRatePct(pct: number): number {
  return Math.round(pct * 100) / 100
}

/** Live on-time supplier daily return % (MCP / lock path). */
export function liveLiquidityRatePct(atMs: number = Date.now()): number {
  const p = sastParts(atMs)
  const hourFloat = p.hour + p.minute / 60 + p.second / 3600
  const base = baseIntradayRatePct(hourFloat)
  return roundRatePct(base * seasonalityMultiplier(atMs))
}
