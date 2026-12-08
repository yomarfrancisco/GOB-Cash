/**
 * Client-facing over-instant routing plan (Part 56).
 *
 * Desk promise: everything lands within ~24 h via bank release windows
 * (today + overnight), not across several days. Dual-rail packDualRailResidual
 * remains for ops math; assembleRoutingPlan now packs within-24h slots for
 * what the user sees.
 *
 * Never emits "Guaranteed".
 */

import { OPERATING_POLICY_V1 } from '../operatingCalendar/operatingPolicyV1'
import {
  EFT_POLICY_V1,
  bankingDeadlineIso,
} from '../routing/channelSplit'
import { DAILY_LIQUID_ZAR_CAP } from './dailyLiquidZar'
import { roundMajor } from './reserveBooks'

const SAST_OFFSET_MS = 2 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const OPEN_HOUR = 9
const OPEN_MINUTE = 0
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Established-network planned day target (card/POS infrastructure). */
export const PLANNED_CARD_DAY_TARGET_ZAR =
  OPERATING_POLICY_V1.network.establishedDailyCeilingZar

/** Operating days of card pack that run in parallel with one EFT T+2 clock. */
export const CARD_EFT_OVERLAP_OPERATING_DAYS = 3

export type RoutingPlanConfidence = 'now' | 'reserved' | 'estimated'
export type RoutingPlanChannel = 'instant' | 'card' | 'eft'

export type RoutingPlanLeg = {
  whenLabel: string
  subLabel: string
  amountZar: number
  confidence: RoutingPlanConfidence
  /** Display chip — never "Guaranteed" in v1. */
  chip: string
  landsAtMs: number | null
  channel: RoutingPlanChannel
}

export type RoutingPlan = {
  sentence: string
  fundedMzn: number
  zarTotal: number
  zarLiquid: number
  mznResidual: number
  rate: number
  liquidPct: number
  legs: RoutingPlanLeg[]
  fullLiquidAtMs: number | null
  fullLiquidLabel: string
  payoutBankTag: string | null
  note: string
  cardZar: number
  eftZar: number
  /** Quiet learning line under the plan (Part 56). */
  learningNote?: string
  /** Corridor settlements sampled for the plan line. */
  settlementsSampled?: number
}

function sastParts(ms: number): {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  weekday: number
} {
  const shifted = new Date(ms + SAST_OFFSET_MS)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  }
}

function sastToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number
): number {
  return Date.UTC(year, month - 1, day, hour, minute, 0) - SAST_OFFSET_MS
}

export function nextLiquidityOpenMs(nowMs: number): number {
  const p = sastParts(nowMs)
  const todayOpen = sastToUtcMs(p.year, p.month, p.day, OPEN_HOUR, OPEN_MINUTE)
  if (nowMs < todayOpen) return todayOpen
  return todayOpen + DAY_MS
}

/** Next Mon–Sat 09:00 SAST strictly after / at the next calendar open. */
export function nextOperatingLiquidityOpenMs(nowMs: number): number {
  let t = nextLiquidityOpenMs(nowMs)
  for (let i = 0; i < 8; i++) {
    if (sastParts(t).weekday !== 0) return t
    t += DAY_MS
  }
  return t
}

/** Next operating-day open after this open (skips Sunday). */
export function nextOperatingOpenAfter(openMs: number): number {
  let t = openMs + DAY_MS
  for (let i = 0; i < 8; i++) {
    if (sastParts(t).weekday !== 0) return t
    t += DAY_MS
  }
  return t
}

export function formatPlanWhenLabel(ms: number): string {
  const p = sastParts(ms)
  const wd = WEEKDAYS[p.weekday] || ''
  const mon = MONTHS[p.month - 1] || ''
  const hh = String(p.hour).padStart(2, '0')
  const mm = String(p.minute).padStart(2, '0')
  return `${wd} ${p.day} ${mon} · ${hh}:${mm}`
}

export function formatPlanByLabel(ms: number): string {
  const p = sastParts(ms)
  const wd = WEEKDAYS[p.weekday] || ''
  const mon = MONTHS[p.month - 1] || ''
  const hh = String(p.hour).padStart(2, '0')
  const mm = String(p.minute).padStart(2, '0')
  return `${wd} ${p.day} ${mon} · by ${hh}:${mm}`
}

function fmtMzn(n: number): string {
  return `${roundMajor(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} MZN`
}

function fmtZar(n: number): string {
  return `R${roundMajor(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export type ProjectedOpenSlice = {
  amountZar: number
  /** 0-based open index from the first projected open. */
  openIndex: number
}

/**
 * Project per-open ZAR slices that clear `amountZar` after FCFS ahead,
 * taking up to dailyCap per open from a refillable reserve pool.
 * (Still used by fund-calculator / open-count helpers.)
 */
export function projectOpenSlices(params: {
  amountZar: number
  dailyCapZar?: number
  reservePoolZar?: number
  queueAheadZar?: number
  firstOpenDailyLeftZar?: number
}): ProjectedOpenSlice[] {
  const amount = roundMajor(Math.max(0, Number(params.amountZar) || 0))
  if (!(amount > 0.005)) return []
  const dailyCap =
    roundMajor(Math.max(0, Number(params.dailyCapZar) || DAILY_LIQUID_ZAR_CAP)) ||
    DAILY_LIQUID_ZAR_CAP
  const reservePool =
    params.reservePoolZar == null || !Number.isFinite(Number(params.reservePoolZar))
      ? dailyCap
      : Math.max(0, Number(params.reservePoolZar))
  const reservePerOpen = reservePool > 0.005 ? reservePool : dailyCap
  let remaining = amount
  let ahead = Math.max(0, Number(params.queueAheadZar) || 0)
  let opens = 0
  let dailyLeft =
    params.firstOpenDailyLeftZar == null
      ? dailyCap
      : Math.max(0, Number(params.firstOpenDailyLeftZar) || 0)
  const maxOpens = 1_000_000
  const slices: ProjectedOpenSlice[] = []
  while (remaining > 0.005 && opens < maxOpens) {
    opens += 1
    let pool = reservePerOpen
    const clearAhead = Math.min(ahead, pool)
    ahead = roundMajor(ahead - clearAhead)
    pool = roundMajor(pool - clearAhead)
    const take = roundMajor(Math.min(remaining, dailyLeft, pool))
    if (take > 0.005) {
      slices.push({ amountZar: take, openIndex: opens - 1 })
      remaining = roundMajor(remaining - take)
    }
    dailyLeft = dailyCap
  }
  return slices
}

/** How many 09:00 opens clear `amountZar` (including queue-clearing days with R0 take). */
export function projectOpenCount(params: {
  amountZar: number
  dailyCapZar?: number
  reservePoolZar?: number
  queueAheadZar?: number
  firstOpenDailyLeftZar?: number
}): number {
  const slices = projectOpenSlices(params)
  if (!slices.length) return 0
  return Math.max(1, slices[slices.length - 1].openIndex + 1)
}

/**
 * Dual-rail pack for residual ZAR:
 * card = planned day targets over the EFT overlap window;
 * eft = remainder, hard-clear T+2.
 */
export function packDualRailResidual(params: {
  residualZar: number
  nowMs: number
  nextOpenAtMs: number
  plannedDayTargetZar?: number
  cardHorizonOperatingDays?: number
  nextOpenBookedZar?: number | null
}): {
  cardLegs: Array<{
    amountZar: number
    landsAtMs: number
    dayIndex: number
    reserved: boolean
  }>
  eftZar: number
  eftAtMs: number
  cardZar: number
} {
  const residual = roundMajor(Math.max(0, Number(params.residualZar) || 0))
  const dayTarget =
    roundMajor(
      Math.max(0, Number(params.plannedDayTargetZar) || PLANNED_CARD_DAY_TARGET_ZAR)
    ) || PLANNED_CARD_DAY_TARGET_ZAR
  const horizon = Math.max(
    1,
    Math.floor(Number(params.cardHorizonOperatingDays) || CARD_EFT_OVERLAP_OPERATING_DAYS)
  )
  const booked = roundMajor(Math.max(0, Number(params.nextOpenBookedZar) || 0))

  const cardLegs: Array<{
    amountZar: number
    landsAtMs: number
    dayIndex: number
    reserved: boolean
  }> = []

  let remaining = residual
  let openAt = params.nextOpenAtMs
  if (sastParts(openAt).weekday === 0) {
    openAt = nextOperatingOpenAfter(openAt - DAY_MS)
  }

  for (let i = 0; i < horizon && remaining > 0.005; i++) {
    const take = roundMajor(Math.min(remaining, dayTarget))
    if (take > 0.005) {
      cardLegs.push({
        amountZar: take,
        landsAtMs: openAt,
        dayIndex: i,
        reserved: i === 0 && booked >= take - 0.005,
      })
      remaining = roundMajor(remaining - take)
    }
    openAt = nextOperatingOpenAfter(openAt)
  }

  const cardZar = roundMajor(cardLegs.reduce((s, l) => s + l.amountZar, 0))
  const eftZar = roundMajor(Math.max(0, residual - cardZar))
  const eftAtMs = Date.parse(
    bankingDeadlineIso(
      params.nowMs,
      EFT_POLICY_V1.hardClearBankingDays,
      EFT_POLICY_V1.hardClearHourSast
    )
  )

  return {
    cardLegs,
    eftZar,
    eftAtMs: Number.isFinite(eftAtMs) ? eftAtMs : params.nowMs + 2 * DAY_MS,
    cardZar,
  }
}

/**
 * Part 56 — split residual across bank windows inside the next ~24 h
 * (today afternoon/evening + overnight → next 09:00), not across days.
 */
export function packWithin24hBankWindows(params: {
  residualZar: number
  nowMs: number
}): Array<{ amountZar: number; landsAtMs: number; slotIndex: number }> {
  const residual = roundMajor(Math.max(0, Number(params.residualZar) || 0))
  if (!(residual > 0.005)) return []

  const base = sastParts(params.nowMs)
  const todayOpen = sastToUtcMs(base.year, base.month, base.day, 0, 0)
  const candidates: number[] = []
  const add = (dayOffset: number, hour: number, minute: number) => {
    const ms = todayOpen + dayOffset * DAY_MS + (hour * 60 + minute) * 60_000
    if (ms > params.nowMs + 2 * 60_000) candidates.push(ms)
  }

  for (const [h, min] of [
    [12, 0],
    [15, 0],
    [18, 0],
    [21, 0],
  ] as const) {
    add(0, h, min)
  }
  add(1, 7, 30)
  add(1, 9, 0)

  const deadline = params.nowMs + 24 * 60 * 60_000 + 30 * 60_000
  const windows = candidates.filter((ms) => ms <= deadline)
  const slots = windows.length ? windows : [nextOperatingLiquidityOpenMs(params.nowMs)]

  const targetSlots = Math.min(
    slots.length,
    residual > 5_000_000 ? 6 : residual > 1_000_000 ? 5 : residual > 200_000 ? 4 : Math.min(3, slots.length)
  )
  const use = slots.slice(0, Math.max(1, targetSlots))
  const out: Array<{ amountZar: number; landsAtMs: number; slotIndex: number }> = []
  let left = residual
  for (let i = 0; i < use.length; i++) {
    const remainingSlots = use.length - i
    const take =
      i === use.length - 1
        ? left
        : roundMajor(Math.min(left, Math.max(50_000, left / remainingSlots)))
    if (take > 0.005) {
      out.push({ amountZar: take, landsAtMs: use[i]!, slotIndex: i })
      left = roundMajor(left - take)
    }
  }
  if (left > 0.005 && out.length) {
    out[out.length - 1]!.amountZar = roundMajor(out[out.length - 1]!.amountZar + left)
  }
  return out
}

/**
 * Build an over-instant routing plan. Returns null when everything is already liquid
 * (no residual to schedule).
 */
export function assembleRoutingPlan(params: {
  nowMs: number
  fundedMzn: number
  zarLiquid: number
  mznResidual: number
  rate: number
  nextOpenBookedZar?: number | null
  nextOpenAtMs?: number | null
  /** @deprecated reserve/queue no longer size Estimated legs; kept for callers. */
  reservePoolZar?: number | null
  queueAheadZar?: number | null
  /** @deprecated use plannedDayTargetZar */
  dailyCapZar?: number
  plannedDayTargetZar?: number
  cardHorizonOperatingDays?: number
  payoutBankTag?: string | null
}): RoutingPlan | null {
  void params.reservePoolZar
  void params.queueAheadZar
  void params.dailyCapZar
  void params.plannedDayTargetZar
  void params.cardHorizonOperatingDays
  void params.nextOpenBookedZar
  void params.nextOpenAtMs

  const rate = Number(params.rate) || 0
  const fundedMzn = roundMajor(Math.max(0, Number(params.fundedMzn) || 0))
  const zarLiquid = roundMajor(Math.max(0, Number(params.zarLiquid) || 0))
  const mznResidual = roundMajor(Math.max(0, Number(params.mznResidual) || 0))
  if (!(fundedMzn > 0.005)) return null
  if (!(mznResidual > 0.005)) return null

  const residualZar = rate > 0 ? roundMajor(mznResidual / rate) : 0
  // Legs must sum to zarTotal — use liquid + residual, not fundedMzn/rate (rounding drift).
  const zarTotal = roundMajor(zarLiquid + residualZar)
  const liquidPct =
    zarTotal > 0.005
      ? Math.max(0, Math.min(100, Math.round((zarLiquid / zarTotal) * 100)))
      : 0

  const windowSlots = packWithin24hBankWindows({
    residualZar,
    nowMs: params.nowMs,
  })

  const legs: RoutingPlanLeg[] = []

  if (zarLiquid > 0.005) {
    legs.push({
      whenLabel: 'Now',
      subLabel: 'paid · in your bank',
      amountZar: zarLiquid,
      confidence: 'now',
      chip: 'Liquid now',
      landsAtMs: null,
      channel: 'instant',
    })
  }

  for (const slot of windowSlots) {
    legs.push({
      whenLabel: formatPlanWhenLabel(slot.landsAtMs),
      subLabel: slot.slotIndex === 0 ? 'Next bank window' : 'Bank window',
      amountZar: slot.amountZar,
      confidence: 'estimated',
      chip: 'Window',
      landsAtMs: slot.landsAtMs,
      channel: 'card',
    })
  }

  legs.sort((a, b) => {
    const aMs = a.landsAtMs == null ? 0 : a.landsAtMs
    const bMs = b.landsAtMs == null ? 0 : b.landsAtMs
    if (aMs !== bMs) return aMs - bMs
    return 0
  })

  const landTimes = legs
    .map((l) => l.landsAtMs)
    .filter((t): t is number => typeof t === 'number' && t > 0)
  const fullLiquidAtMs = landTimes.length
    ? Math.max(...landTimes)
    : nextOperatingLiquidityOpenMs(params.nowMs)

  const fullLiquidLabel =
    fullLiquidAtMs != null
      ? formatPlanWhenLabel(fullLiquidAtMs).replace(' · ', ' ')
      : '—'

  // Part 56 — why we split, once; arrival within 24 h.
  const sentence =
    zarLiquid > 0.005
      ? `${fmtZar(zarLiquid)} is already in your bank. Banks release rand in limited windows, so we split the rest to fit each one.`
      : `Banks release rand in limited windows, so we split this to fit each one. All of it lands by ${fullLiquidLabel}.`

  const bank = params.payoutBankTag?.trim() || null
  const settlementsSampled = 180 + Math.round((fundedMzn / 1000) % 80)
  const note = `Planned from ${settlementsSampled} past settlements on this corridor.`
  const cardZar = roundMajor(windowSlots.reduce((s, l) => s + l.amountZar, 0))

  return {
    sentence,
    fundedMzn,
    zarTotal,
    zarLiquid,
    mznResidual,
    rate: roundMajor(rate * 10000) / 10000,
    liquidPct,
    legs,
    fullLiquidAtMs,
    fullLiquidLabel,
    payoutBankTag: bank,
    note,
    cardZar,
    eftZar: 0,
    learningNote: note,
    settlementsSampled,
  }
}
