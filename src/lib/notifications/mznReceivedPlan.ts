/**
 * Board 51.2 / 51.3 — MZN-received parts schedule + route tiles.
 * Mirrors assembleRoutingPlan dual-rail packing for client preview.
 */

import { sastParts, sastToUtcMs } from '@/lib/routing/routingTime'
import {
  DAILY_LIQUID_ZAR_CAP,
  PLANNED_CARD_DAY_TARGET_ZAR,
  nextSettleAt09hSastExclusive,
} from '@/lib/fx/transitDayClock'
import { bankTileForTitle } from '@/lib/activity/bankTiles'
import {
  FUND_MZN_ACCOUNTS,
  fundAccountBrandTileSrc,
  indexForFundAccountNumber,
  type FundMznAccount,
} from '@/lib/notifications/fundMznAccounts'

const NBSP = '\u00a0'
const DAY_MS = 24 * 60 * 60 * 1000
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const CARD_HORIZON_DAYS = 3

export type ReceivedRouteTile = {
  key: string
  label: string
  src: string
}

export type ReceivedPartLeg = {
  whenLabel: string
  amountZar: number
  /** 'now' | pending | landed */
  kind: 'now' | 'pending' | 'landed'
  statusText: string
  landsAtMs: number | null
  channel: 'instant' | 'card' | 'eft'
}

export type ReceivedPartsPlan = {
  mode: 'full' | 'parts'
  totalZar: number
  liquidZar: number
  instantCapZar: number
  legs: ReceivedPartLeg[]
}

/** Board money: "R47 281" / "R100 000" — NBSP thousands, no decimals. */
export function formatReceivedZar(zar: number): string {
  const n = Math.round(Math.max(0, Number(zar) || 0))
  const grouped = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)
  return `R${grouped}`
}

function roundMajor(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100
}

function nextOperatingOpenMs(nowMs: number): number {
  let t = nextSettleAt09hSastExclusive(nowMs)
  for (let i = 0; i < 8; i++) {
    if (sastParts(t).weekday !== 0) return t
    t += DAY_MS
  }
  return t
}

function nextOperatingOpenAfter(openMs: number): number {
  let t = openMs + DAY_MS
  for (let i = 0; i < 8; i++) {
    if (sastParts(t).weekday !== 0) return t
    t += DAY_MS
  }
  return t
}

export function formatReceivedWhenLabel(ms: number): string {
  const p = sastParts(ms)
  const wd = WEEKDAYS[p.weekday] || ''
  const mon = MONTHS[p.month - 1] || ''
  const hh = String(p.hour).padStart(2, '0')
  const mm = String(p.minute).padStart(2, '0')
  return `${wd} ${p.day} ${mon} · ${hh}:${mm}`
}

function formatLandedInHours(landsAtMs: number, arrivedAtMs: number): string {
  const delta = Math.max(0, landsAtMs - arrivedAtMs)
  const hours = Math.max(1, Math.round(delta / 3_600_000))
  return `Landed in ${hours}${NBSP}h`
}

/** Resolve inbound fund account for the received card (defaults to Moza). */
export function resolveReceivedInbound(
  fundAccountNumber?: string | null
): FundMznAccount {
  if (fundAccountNumber) {
    return FUND_MZN_ACCOUNTS[indexForFundAccountNumber(fundAccountNumber)] || FUND_MZN_ACCOUNTS[0]
  }
  return FUND_MZN_ACCOUNTS[0]
}

/**
 * Route tiles: inbound → Absa (clearing) → payout.
 * Drops Absa when payout is Absa; drops duplicates.
 */
export function buildReceivedRouteTiles(params: {
  inbound: FundMznAccount
  payoutBankName?: string | null
}): ReceivedRouteTile[] {
  const inbound: ReceivedRouteTile = {
    key: params.inbound.tileKey,
    label: params.inbound.bankShort,
    src: fundAccountBrandTileSrc(params.inbound),
  }

  const payoutName = String(params.payoutBankName || '').trim() || 'Standard Bank'
  const payoutTile =
    bankTileForTitle(`Bank · ${payoutName}`) ||
    bankTileForTitle('Bank · Standard Bank')
  const payout: ReceivedRouteTile = payoutTile
    ? { key: payoutTile.id.toLowerCase(), label: payoutTile.label, src: payoutTile.src }
    : {
        key: 'standard',
        label: 'Standard',
        src: '/assets/banks/bank-standard.png',
      }

  const absaTile = bankTileForTitle('Bank · Absa')
  const mid: ReceivedRouteTile | null =
    /absa/i.test(payout.key) || /absa/i.test(payoutName)
      ? null
      : absaTile
        ? { key: 'absa', label: 'Absa', src: absaTile.src }
        : { key: 'absa', label: 'Absa', src: '/assets/banks/bank-absa.png' }

  const out: ReceivedRouteTile[] = [inbound]
  if (mid) out.push(mid)
  if (payout.key !== inbound.key) out.push(payout)
  return out
}

/**
 * Build 51.2 / 51.3 parts plan from received ZAR total.
 * Exactly instantCap → case A (full).
 */
export function buildReceivedPartsPlan(params: {
  totalZar: number
  nowMs?: number
  /** When the credit arrived — used for "Landed in N h". */
  arrivedAtMs?: number
  instantCapZar?: number
  plannedDayTargetZar?: number
}): ReceivedPartsPlan {
  const nowMs = params.nowMs ?? Date.now()
  const arrivedAtMs = params.arrivedAtMs ?? nowMs
  const instantCap =
    roundMajor(Math.max(0, Number(params.instantCapZar) || DAILY_LIQUID_ZAR_CAP)) ||
    DAILY_LIQUID_ZAR_CAP
  const dayTarget =
    roundMajor(Math.max(0, Number(params.plannedDayTargetZar) || PLANNED_CARD_DAY_TARGET_ZAR)) ||
    PLANNED_CARD_DAY_TARGET_ZAR
  const totalZar = roundMajor(Math.max(0, Number(params.totalZar) || 0))
  const liquidZar = roundMajor(Math.min(totalZar, instantCap))

  if (!(totalZar > 0.005) || totalZar <= instantCap + 0.005) {
    return {
      mode: 'full',
      totalZar,
      liquidZar: totalZar,
      instantCapZar: instantCap,
      legs: totalZar > 0.005
        ? [
            {
              whenLabel: 'Now',
              amountZar: totalZar,
              kind: 'now',
              statusText: 'Liquid · paying out',
              landsAtMs: null,
              channel: 'instant',
            },
          ]
        : [],
    }
  }

  const legs: ReceivedPartLeg[] = [
    {
      whenLabel: 'Now',
      amountZar: liquidZar,
      kind: 'now',
      statusText: 'Liquid',
      landsAtMs: null,
      channel: 'instant',
    },
  ]

  let remaining = roundMajor(totalZar - liquidZar)
  let openAt = nextOperatingOpenMs(nowMs)
  for (let i = 0; i < CARD_HORIZON_DAYS && remaining > 0.005; i++) {
    const take = roundMajor(Math.min(remaining, dayTarget))
    if (take > 0.005) {
      const landed = nowMs >= openAt
      legs.push({
        whenLabel: formatReceivedWhenLabel(openAt),
        amountZar: take,
        kind: landed ? 'landed' : 'pending',
        statusText: landed
          ? formatLandedInHours(openAt, arrivedAtMs)
          : `Within 18${NBSP}h`,
        landsAtMs: openAt,
        channel: 'card',
      })
      remaining = roundMajor(remaining - take)
    }
    openAt = nextOperatingOpenAfter(openAt)
  }

  if (remaining > 0.005) {
    // EFT bulk — hard clear ~T+2 banking days (approx 2 calendar opens after now).
    const eftAt = nextOperatingOpenAfter(nextOperatingOpenAfter(nowMs))
    const eftMs = sastToUtcMs(
      sastParts(eftAt).year,
      sastParts(eftAt).month,
      sastParts(eftAt).day,
      15,
      0
    )
    const landed = nowMs >= eftMs
    legs.push({
      whenLabel: formatReceivedWhenLabel(eftMs),
      amountZar: remaining,
      kind: landed ? 'landed' : 'pending',
      statusText: landed
        ? formatLandedInHours(eftMs, arrivedAtMs)
        : `Within 18${NBSP}h`,
      landsAtMs: eftMs,
      channel: 'eft',
    })
  }

  return {
    mode: 'parts',
    totalZar,
    liquidZar,
    instantCapZar: instantCap,
    legs,
  }
}
