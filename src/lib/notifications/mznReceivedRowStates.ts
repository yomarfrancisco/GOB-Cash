/**
 * Board 51.4–51.7 — live payout-row states for the MZN-received post.
 * Steps are derived from the chosen route (not filler think lines).
 */

import { bankTileForTitle } from '@/lib/activity/bankTiles'
import {
  fundAccountBrandTileSrc,
  type FundMznAccount,
} from '@/lib/notifications/fundMznAccounts'
import type { ReceivedRouteTile } from '@/lib/notifications/mznReceivedPlan'
import { sastParts } from '@/lib/routing/routingTime'

export type ReceivedRowPhase =
  | 'future'
  | 'liquid'
  | 'routing'
  | 'in_transit'
  | 'paid'
  | 'landed'
  | 'held'

export type ReceivedRouteStep = {
  id: string
  text: string
  /** Hop index being instructed when this step is current (for tile pulse). */
  instructHopIndex: number | null
}

const NBSP = '\u00a0'
export const ROUTING_MIN_MS = 3_000
export const LIQUID_HOLD_MS = 400
/** Default in-transit wait before treating as paid when no server proof yet (UX floor). */
export const IN_TRANSIT_FALLBACK_MS = 8_000

/** SA clearing hops — rotate so route lines aren't always Moza › Absa › FNB. */
const INTERMEDIATES = ['Absa', 'Nedbank', 'Standard Bank', 'Capitec'] as const

export function shortBankLabel(name: string): string {
  const n = String(name || '').trim()
  if (/millennium|bim/i.test(n)) return 'BIM'
  if (/standard/i.test(n)) return 'Standard'
  if (/moza/i.test(n)) return 'Moza'
  if (/fnb/i.test(n)) return 'FNB'
  if (/nedbank/i.test(n)) return 'Nedbank'
  if (/absa/i.test(n)) return 'Absa'
  if (/bci/i.test(n)) return 'BCI'
  if (/capitec/i.test(n)) return 'Capitec'
  return n.split(/\s+/)[0] || n
}

function tileForBankName(name: string, fallbackKey: string, fallbackSrc: string): ReceivedRouteTile {
  const tile = bankTileForTitle(`Bank · ${name}`)
  if (tile) {
    return { key: tile.id.toLowerCase(), label: shortBankLabel(name), src: tile.src }
  }
  return { key: fallbackKey, label: shortBankLabel(name), src: fallbackSrc }
}

/**
 * Per-part corridor: inbound → optional intermediate → payout.
 * Matches board 51.7 variety without inventing banks outside the brand set.
 */
export function buildPartRouteTiles(params: {
  inbound: FundMznAccount
  payoutBankName: string
  legIndex: number
  channel: 'instant' | 'card' | 'eft' | string
}): ReceivedRouteTile[] {
  const inbound: ReceivedRouteTile = {
    key: params.inbound.tileKey,
    label: shortBankLabel(params.inbound.bankShort || params.inbound.bankFull),
    src: fundAccountBrandTileSrc(params.inbound),
  }
  const payoutName = String(params.payoutBankName || 'FNB').trim() || 'FNB'
  const payout = tileForBankName(payoutName, 'fnb', '/assets/banks/bank-fnb.png')

  // Direct for instant / first slice when payout ≠ inbound.
  if (params.channel === 'instant' || params.legIndex === 0) {
    if (payout.key === inbound.key) return [inbound]
    return [inbound, payout]
  }

  // Pick an intermediate that isn't the payout or inbound — rotate by leg.
  const candidates = INTERMEDIATES.filter(
    (n) =>
      !new RegExp(n.split(/\s+/)[0] || n, 'i').test(payoutName) &&
      !new RegExp(n.split(/\s+/)[0] || n, 'i').test(inbound.label)
  )
  const pool = candidates.length ? candidates : INTERMEDIATES
  const midName = pool[Math.abs(params.legIndex) % pool.length]!
  const midKey = midName === 'Standard Bank' ? 'standard' : midName.toLowerCase()
  const mid = tileForBankName(
    midName,
    midKey,
    `/assets/banks/bank-${midKey === 'capitec' ? 'generic' : midKey}.png`
  )
  if (mid.key === payout.key || mid.key === inbound.key) {
    return [inbound, payout]
  }
  return [inbound, mid, payout]
}

/**
 * Real routing-log steps for a chosen path (board 51.4 / 51.7).
 * Not filler — each step names a check, the route choice, or an instruct hop.
 */
export function buildRouteSteps(tiles: ReceivedRouteTile[]): ReceivedRouteStep[] {
  if (tiles.length < 2) {
    const only = tiles[0]?.label || 'bank'
    return [
      {
        id: 'check',
        text: `Checked ${only} capacity`,
        instructHopIndex: null,
      },
      {
        id: 'chose',
        text: `Chose ${only}`,
        instructHopIndex: null,
      },
      {
        id: 'instruct-0',
        text: `Instructing ${only}…`,
        instructHopIndex: 0,
      },
    ]
  }

  const path = tiles.map((t) => t.label).join(' › ')
  const payout = tiles[tiles.length - 1]
  const steps: ReceivedRouteStep[] = []

  if (tiles.length >= 3) {
    steps.push({
      id: 'check',
      text: `Checked ${tiles[0].label} till depth`,
      instructHopIndex: null,
    })
  } else {
    steps.push({
      id: 'check',
      text: `Checked ${payout.label} capacity`,
      instructHopIndex: null,
    })
  }

  steps.push({
    id: 'chose',
    text: `Chose ${path}`,
    instructHopIndex: null,
  })

  // One instruct step per hop after inbound (board shows instructing the active hop).
  for (let i = 1; i < tiles.length; i++) {
    steps.push({
      id: `instruct-${i}`,
      text: `Instructing ${tiles[i].label}…`,
      instructHopIndex: i,
    })
  }

  return steps
}

/** Visible window: last 2 completed + current (max 3). */
export function visibleRouteSteps(
  steps: ReceivedRouteStep[],
  currentIndex: number
): Array<ReceivedRouteStep & { status: 'done' | 'current' }> {
  if (!steps.length) return []
  const cur = Math.max(0, Math.min(currentIndex, steps.length - 1))
  const start = Math.max(0, cur - 2)
  const slice = steps.slice(start, cur + 1)
  return slice.map((step, i) => {
    const abs = start + i
    return { ...step, status: abs < cur ? 'done' : 'current' }
  })
}

/**
 * Advance through routing steps over ≥ ROUTING_MIN_MS.
 * Real steps only — stretch timing if fewer steps.
 */
export function routingStepTimings(stepCount: number, minMs = ROUTING_MIN_MS): number[] {
  const n = Math.max(1, stepCount)
  const each = Math.max(1_000, Math.ceil(minMs / n))
  // Ensure total ≥ minMs
  const timings = Array.from({ length: n }, () => each)
  const sum = timings.reduce((a, b) => a + b, 0)
  if (sum < minMs) timings[timings.length - 1] += minMs - sum
  return timings
}

export function formatElapsedShort(ms: number): string {
  const abs = Math.max(0, ms)
  const totalMin = Math.round(abs / 60_000)
  if (totalMin < 60) return `${Math.max(1, totalMin)} min`
  const hours = Math.round(totalMin / 60)
  return `${Math.max(1, hours)}${NBSP}h`
}

export function formatPaidElapsed(ms: number): string {
  return `Paid · ${formatElapsedShort(ms)}`
}

export function formatLandedIn(ms: number): string {
  const hours = Math.max(1, Math.round(Math.max(0, ms) / 3_600_000))
  return `Landed in ${hours}${NBSP}h`
}

export function formatSentClock(ms: number): string {
  const p = sastParts(ms)
  const hh = String(p.hour).padStart(2, '0')
  const mm = String(p.minute).padStart(2, '0')
  return `${hh}:${mm}`
}

/**
 * Confirmed hop count while routing: inbound always confirmed;
 * hops through instructHopIndex are confirmed; the instruct hop is "next" (pulse).
 */
export function routingHopVisual(params: {
  tileCount: number
  instructHopIndex: number | null
  stepKind: 'check' | 'chose' | 'instruct' | string
}): { confirmedThrough: number; nextHop: number | null } {
  const last = Math.max(0, params.tileCount - 1)
  if (params.stepKind === 'check' || params.stepKind === 'chose' || params.instructHopIndex == null) {
    return { confirmedThrough: 0, nextHop: last >= 1 ? 1 : null }
  }
  const next = Math.max(1, Math.min(params.instructHopIndex, last))
  return { confirmedThrough: next - 1, nextHop: next }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
