/**
 * Parts 38–39 — Cycle + Delivery risk payload (same wire shape as the app).
 * Desk cycle times when present; risk + drivers are placeholders for now.
 */

export const CYCLE_TARGET_HOURS = 24

export const DELIVERY_RISK_THRESHOLDS = {
  moderateFrom: 0.05,
  highFrom: 0.2,
} as const

export type CycleRiskLevel = 'low' | 'moderate' | 'high'

export type CompletedCycle = {
  date: string
  hours: number
  onTime: boolean
}

export type DeliveryRiskSplit = {
  early: number
  onTime: number
  late: number
  severe: number
  notReturned: number
}

export type CycleRiskDriverWire = {
  key: string
  status: string
  ok: boolean
}

type RawCycleHint = {
  cycleDay?: string
  status?: string
  atMs?: number
  committedAtMs?: number
  settledAtMs?: number
  lockHours?: number
  hours?: number
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** SAST parts via +2h UTC shift (matches app routingTime). */
function sastParts(ms: number): {
  year: number
  month: number
  day: number
  hour: number
  minute: number
} {
  const d = new Date(ms + 2 * 3600_000)
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  }
}

function sastToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number
): number {
  return Date.UTC(year, month - 1, day, hour - 2, minute, 0)
}

function cycleWindow(nowMs: number): { openAtMs: number; returnAtMs: number } {
  const p = sastParts(nowMs)
  const afterCutoff = p.hour > 15 || (p.hour === 15 && p.minute >= 0)
  let cy = p.year
  let cm = p.month
  let cd = p.day
  if (afterCutoff) {
    const next = new Date(Date.UTC(cy, cm - 1, cd + 1))
    cy = next.getUTCFullYear()
    cm = next.getUTCMonth() + 1
    cd = next.getUTCDate()
  }
  const openAtMs = sastToUtcMs(cy, cm, cd, 9, 0)
  const ret = new Date(Date.UTC(cy, cm - 1, cd + 1))
  const returnAtMs = sastToUtcMs(
    ret.getUTCFullYear(),
    ret.getUTCMonth() + 1,
    ret.getUTCDate(),
    9,
    0
  )
  return { openAtMs, returnAtMs }
}

function placeholderCompletedCycles(nowMs: number, count = 30): CompletedCycle[] {
  const seedHours = [
    22.4, 21.1, 23.0, 20.8, 22.9, 21.6, 19.8, 23.4, 22.1, 20.5, 21.8, 23.1, 22.6,
    25.4, 21.2, 20.9, 22.7, 23.5, 21.4, 19.6, 22.0, 23.2, 20.7, 21.9, 22.8, 23.6,
    21.3, 20.4, 22.5, 23.87,
  ]
  const out: CompletedCycle[] = []
  for (let i = 0; i < count; i++) {
    const daysAgo = count - i
    const atMs = nowMs - daysAgo * 24 * 3600_000
    const p = sastParts(atMs)
    const hours = seedHours[i % seedHours.length] ?? 22
    out.push({
      date: `${p.year}-${pad2(p.month)}-${pad2(p.day)}`,
      hours,
      onTime: hours <= CYCLE_TARGET_HOURS + 0.05,
    })
  }
  return out
}

function resolveCompletedCycles(
  nowMs: number,
  hints: RawCycleHint[]
): CompletedCycle[] {
  const mapped: Array<CompletedCycle & { atMs: number }> = []
  for (const h of hints) {
    const date = String(h.cycleDay || '').trim()
    if (!date) continue
    const settled = Number(h.settledAtMs) || 0
    const committed = Number(h.committedAtMs) || 0
    let hours = Number(h.hours)
    if (!(hours > 0) && settled > 0 && committed > 0 && settled > committed) {
      hours = (settled - committed) / 3_600_000
    }
    if (!(hours > 0)) hours = Number(h.lockHours) || 0
    if (!(hours > 0)) continue
    mapped.push({
      date,
      hours: Math.round(hours * 100) / 100,
      onTime: hours <= CYCLE_TARGET_HOURS + 0.05,
      atMs: settled || Number(h.atMs) || 0,
    })
  }
  mapped.sort((a, b) => a.atMs - b.atMs || a.date.localeCompare(b.date))
  const dedup = new Map<string, CompletedCycle & { atMs: number }>()
  for (const c of mapped) dedup.set(c.date, c)
  const real = Array.from(dedup.values())
  if (real.length >= 7) {
    return real.slice(-30).map(({ date, hours, onTime }) => ({ date, hours, onTime }))
  }
  return placeholderCompletedCycles(nowMs, 30)
}

function levelFromRisk(risk: DeliveryRiskSplit): CycleRiskLevel {
  const lateMass = Math.max(0, risk.late) + Math.max(0, risk.severe)
  if (lateMass > DELIVERY_RISK_THRESHOLDS.highFrom) return 'high'
  if (lateMass >= DELIVERY_RISK_THRESHOLDS.moderateFrom) return 'moderate'
  return 'low'
}

function riskAndDrivers(_cycles: CompletedCycle[]): {
  risk: DeliveryRiskSplit
  drivers: CycleRiskDriverWire[]
} {
  // Placeholder until the risk model lands — default to the Low Part 39 sheet.
  return {
    risk: {
      early: 0.31,
      onTime: 0.65,
      late: 0.03,
      severe: 0.009,
      notReturned: 0.001,
    },
    drivers: [
      { key: 'cycle_history', status: 'Steady', ok: true },
      { key: 'route_failures', status: 'Low', ok: true },
      { key: 'route_capacity', status: 'Ample', ok: true },
      { key: 'demand', status: 'Normal', ok: true },
      { key: 'payment_systems', status: 'None', ok: true },
      { key: 'banks', status: '6 h · spread', ok: true },
      { key: 'country', status: 'No blocks', ok: true },
    ],
  }
}

export function buildCycleRiskWire(params?: {
  nowMs?: number
  cycleHints?: RawCycleHint[]
}) {
  const nowMs = params?.nowMs ?? Date.now()
  const cycles = resolveCompletedCycles(nowMs, params?.cycleHints || [])
  const { openAtMs, returnAtMs } = cycleWindow(nowMs)
  const elapsedMs = Math.max(0, Math.min(returnAtMs - openAtMs, nowMs - openAtMs))
  const elapsedHours = Math.round((elapsedMs / 3_600_000) * 100) / 100
  const { risk, drivers } = riskAndDrivers(cycles)
  return {
    cycles,
    live: {
      startedAt: openAtMs,
      elapsedHours,
      dueAt: returnAtMs,
    },
    risk,
    level: levelFromRisk(risk),
    drivers,
    buffer: { amount: 250_000 },
  }
}
