/**
 * Parts 38–39 — Cycle tab + Delivery risk.
 * One shape for the app and the vault MCP. Desk cycle times where available;
 * risk probabilities + drivers are placeholders until the model lands.
 */
import { noteCycleWindow, DELIVERY_NOTE } from '@/lib/vault/deliveryNote'
import { sastParts } from '@/lib/routing/routingTime'

export const CYCLE_TARGET_HOURS = 24

/** P(late)+P(severe) → Low / Moderate / High (aligned to Part 39 mocks). */
export const DELIVERY_RISK_THRESHOLDS = {
  moderateFrom: 0.05,
  highFrom: 0.2,
} as const

export const DELIVERY_RISK_COLORS = {
  early: '#2F9E6B',
  onTime: '#18181B',
  late: '#D98A1F',
  severe: '#C8442F',
} as const

export type CycleRiskLevel = 'low' | 'moderate' | 'high'

export type CompletedCycle = {
  date: string
  hours: number
  onTime: boolean
  atMs: number
}

export type LiveCycle = {
  startedAt: number
  elapsedHours: number
  dueAt: number
  /** 0–100, hours elapsed ÷ 24. Resets to 0 at 09:00. */
  progressPct: number
}

export type DeliveryRiskSplit = {
  early: number
  onTime: number
  late: number
  severe: number
}

export type CycleRiskDriver = {
  key:
    | 'cycle_history'
    | 'route_failures'
    | 'route_decay'
    | 'route_history'
    | 'demand'
    | 'payment_systems'
  name: string
  description: string
  status: string
  ok: boolean
}

export type CycleRiskModel = {
  cycles: CompletedCycle[]
  live: LiveCycle
  risk: DeliveryRiskSplit
  level: CycleRiskLevel
  drivers: CycleRiskDriver[]
  lastCycleHours: number | null
  averageHours: number | null
  onTimeCount: number
  onTimeTotal: number
  /** Just after a return — show the closed-cycle line. */
  justClosed: boolean
  lastClosedOnTime: boolean | null
  lastClosedAtMs: number | null
  maturesLabel: string
  /** True when matures shows the late running copy. */
  maturesLate: boolean
  /** Live cycle progress 0–100 (Cycle chart only — Details no longer shows a bar). */
  maturesBarPct: number
  levelLabel: string
  subtitle: string
}

const DRIVER_META: Record<
  CycleRiskDriver['key'],
  { name: string; description: string }
> = {
  cycle_history: {
    name: 'Cycle history',
    description: 'How long recent cycles took',
  },
  route_failures: {
    name: 'Route failures',
    description: 'Failed paths, last 7 days',
  },
  route_decay: {
    name: 'Route decay',
    description: 'Paths running out of liquidity',
  },
  route_history: {
    name: 'Route history',
    description: "Track record of today's paths",
  },
  demand: {
    name: 'Demand',
    description: 'More demand, more strain',
  },
  payment_systems: {
    name: 'Payment systems',
    description: 'Bank and rail outages',
  },
}

export function levelFromRisk(risk: DeliveryRiskSplit): CycleRiskLevel {
  const lateMass = Math.max(0, risk.late) + Math.max(0, risk.severe)
  if (lateMass > DELIVERY_RISK_THRESHOLDS.highFrom) return 'high'
  if (lateMass >= DELIVERY_RISK_THRESHOLDS.moderateFrom) return 'moderate'
  return 'low'
}

export function levelLabel(level: CycleRiskLevel): string {
  if (level === 'high') return 'High'
  if (level === 'moderate') return 'Moderate'
  return 'Low'
}

export function formatCycleDuration(hours: number): string {
  const totalMin = Math.max(0, Math.round(hours * 60))
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h <= 0) return `${m} m`
  if (m <= 0) return `${h} h`
  return `${h} h ${m} m`
}

export function formatHoursShort(hours: number): string {
  const rounded = Math.round(hours)
  return `${rounded} h`
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function dueClockLabel(): string {
  return `${pad2(DELIVERY_NOTE.returnTime.hour)}:${pad2(DELIVERY_NOTE.returnTime.minute)}`
}

/** Stable placeholder series matching Part 38 (one late day, rest on time). */
export function placeholderCompletedCycles(nowMs: number, count = 30): CompletedCycle[] {
  const out: CompletedCycle[] = []
  const seedHours = [
    22.4, 21.1, 23.0, 20.8, 22.9, 21.6, 19.8, 23.4, 22.1, 20.5, 21.8, 23.1, 22.6,
    25.4, 21.2, 20.9, 22.7, 23.5, 21.4, 19.6, 22.0, 23.2, 20.7, 21.9, 22.8, 23.6,
    21.3, 20.4, 22.5, 23.87,
  ]
  for (let i = 0; i < count; i++) {
    const daysAgo = count - i
    const atMs = nowMs - daysAgo * 24 * 3600_000
    const p = sastParts(atMs)
    const date = `${p.year}-${pad2(p.month)}-${pad2(p.day)}`
    const hours = seedHours[i % seedHours.length] ?? 22
    out.push({
      date,
      hours,
      onTime: hours <= CYCLE_TARGET_HOURS + 0.05,
      atMs,
    })
  }
  return out
}

/** Low-risk default split (Part 39). */
export function placeholderRiskLow(): DeliveryRiskSplit {
  return { early: 0.31, onTime: 0.65, late: 0.03, severe: 0.01 }
}

/** Moderate split when recent cycles ran late / demand rising. */
export function placeholderRiskModerate(): DeliveryRiskSplit {
  return { early: 0.12, onTime: 0.7, late: 0.14, severe: 0.04 }
}

export function placeholderDriversLow(): CycleRiskDriver[] {
  return (
    [
      ['cycle_history', 'Steady', true],
      ['route_failures', 'Low', true],
      ['route_decay', 'Low', true],
      ['route_history', 'Strong', true],
      ['demand', 'Normal', true],
      ['payment_systems', 'None', true],
    ] as const
  ).map(([key, status, ok]) => ({
    key,
    name: DRIVER_META[key].name,
    description: DRIVER_META[key].description,
    status,
    ok,
  }))
}

export function placeholderDriversModerate(): CycleRiskDriver[] {
  return (
    [
      ['cycle_history', 'Slower', false],
      ['route_failures', '2 this week', false],
      ['route_decay', 'Low', true],
      ['route_history', 'Strong', true],
      ['demand', 'Rising', false],
      ['payment_systems', 'None', true],
    ] as const
  ).map(([key, status, ok]) => ({
    key,
    name: DRIVER_META[key].name,
    description: DRIVER_META[key].description,
    status,
    ok,
  }))
}

export type RawCycleHint = {
  cycleDay?: string
  status?: string
  atMs?: number
  committedAtMs?: number
  settledAtMs?: number
  lockHours?: number
  hours?: number
}

/** Prefer settlement / lockHours when the desk has them; else placeholders. */
export function resolveCompletedCycles(
  nowMs: number,
  hints: RawCycleHint[]
): CompletedCycle[] {
  const fromHints: CompletedCycle[] = []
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
    fromHints.push({
      date,
      hours: Math.round(hours * 100) / 100,
      onTime: hours <= CYCLE_TARGET_HOURS + 0.05,
      atMs: settled || Number(h.atMs) || 0,
    })
  }
  // Newest last for the chart (left → right).
  fromHints.sort((a, b) => a.atMs - b.atMs || a.date.localeCompare(b.date))
  const dedup = new Map<string, CompletedCycle>()
  for (const c of fromHints) dedup.set(c.date, c)
  const real = Array.from(dedup.values())
  if (real.length >= 7) {
    return real.slice(-30)
  }
  return placeholderCompletedCycles(nowMs, 30)
}

export function buildLiveCycle(nowMs: number): LiveCycle {
  const window = noteCycleWindow(nowMs)
  const startedAt = window.openAtMs
  const dueAt = window.returnAtMs
  // At/after return the next window opens — bar is empty until the new open elapses.
  const elapsedMs = Math.max(0, Math.min(dueAt - startedAt, nowMs - startedAt))
  const elapsedHours = elapsedMs / 3_600_000
  const progressPct = Math.round(
    Math.max(0, Math.min(100, (elapsedHours / CYCLE_TARGET_HOURS) * 100))
  )
  return {
    startedAt,
    elapsedHours: Math.round(elapsedHours * 100) / 100,
    dueAt,
    progressPct,
  }
}

function maturesFromLive(live: LiveCycle, nowMs: number): { label: string; barPct: number } {
  const hoursLeft = Math.max(0, (live.dueAt - nowMs) / 3_600_000)
  const hh = dueClockLabel()
  const dueParts = sastParts(live.dueAt)
  const nowParts = sastParts(nowMs)
  const sameDay =
    dueParts.year === nowParts.year &&
    dueParts.month === nowParts.month &&
    dueParts.day === nowParts.day
  if (hoursLeft < 2) {
    const left = Math.max(1, Math.round(hoursLeft))
    return {
      label: `Today ${hh} · ${left} h`,
      barPct: live.progressPct,
    }
  }
  return {
    label: sameDay ? `Today ${hh}` : `Tomorrow ${hh}`,
    barPct: live.progressPct,
  }
}

function pickRiskAndDrivers(_cycles: CompletedCycle[]): {
  risk: DeliveryRiskSplit
  drivers: CycleRiskDriver[]
} {
  // Placeholder until the risk model lands — default to the Low Part 39 sheet.
  return {
    risk: placeholderRiskLow(),
    drivers: placeholderDriversLow(),
  }
}

export function buildCycleRiskModel(params: {
  nowMs?: number
  cycleHints?: RawCycleHint[]
  delayed?: boolean
  hoursLate?: number | null
}): CycleRiskModel {
  const nowMs = params.nowMs ?? Date.now()
  const cycles = resolveCompletedCycles(nowMs, params.cycleHints || [])
  const live = buildLiveCycle(nowMs)
  const { risk, drivers } = pickRiskAndDrivers(cycles)
  const level = levelFromRisk(risk)
  const last = cycles[cycles.length - 1] || null
  const lastCycleHours = last ? last.hours : null
  const averageHours =
    cycles.length > 0
      ? Math.round(
          (cycles.reduce((s, c) => s + c.hours, 0) / cycles.length) * 10
        ) / 10
      : null
  const onTimeCount = cycles.filter((c) => c.onTime).length
  const onTimeTotal = cycles.length
  const msSinceOpen = nowMs - live.startedAt
  const justClosed = msSinceOpen >= 0 && msSinceOpen < 15 * 60_000 && live.elapsedHours < 0.3
  const { label: onTimeLabel, barPct: maturesBarPct } = maturesFromLive(live, nowMs)

  let maturesLabel = onTimeLabel
  let maturesLate = false
  if (params.delayed) {
    maturesLate = true
    const hrs = Math.max(0, Number(params.hoursLate) || 0)
    maturesLabel =
      hrs < 1
        ? `Running ~${Math.max(1, Math.round(hrs * 60))} min late`
        : `Running ~${Math.round(hrs)} h late`
  }

  let subtitle: string
  if (justClosed) {
    const closed = sastParts(live.startedAt)
    const back = `${pad2(closed.hour)}:${pad2(closed.minute)}`
    const onTime = last?.onTime !== false
    subtitle = `Back ${back}, ${onTime ? 'on time' : 'late'}. New cycle started ${dueClockLabel()}.`
  } else {
    const soFar = Math.max(0, Math.floor(live.elapsedHours))
    subtitle = `Today's cycle: ${soFar} h so far, due ${dueClockLabel()}.`
  }

  return {
    cycles,
    live,
    risk,
    level,
    drivers,
    lastCycleHours,
    averageHours,
    onTimeCount,
    onTimeTotal,
    justClosed,
    lastClosedOnTime: last ? last.onTime : null,
    lastClosedAtMs: last ? last.atMs : null,
    maturesLabel,
    maturesLate,
    maturesBarPct,
    levelLabel: levelLabel(level),
    subtitle,
  }
}

/** Wire shape shared with MCP. */
export function cycleRiskWirePayload(model: CycleRiskModel) {
  return {
    cycles: model.cycles.map((c) => ({
      date: c.date,
      hours: c.hours,
      onTime: c.onTime,
    })),
    live: {
      startedAt: model.live.startedAt,
      elapsedHours: model.live.elapsedHours,
      dueAt: model.live.dueAt,
    },
    risk: model.risk,
    level: model.level,
    drivers: model.drivers.map((d) => ({
      key: d.key,
      status: d.status,
      ok: d.ok,
    })),
  }
}
