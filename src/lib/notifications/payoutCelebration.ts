/**
 * Payout celebration (boards 52.8 / 52.9).
 * First payout ever → white takeover once per user.
 * Later payouts → confetti + miniature card stamp.
 * Holds desk progressive reveal until the celebration + short beat finish.
 */

import type { ActivityItem } from '@/store/activity'
import { holdDeskReveal, releaseDeskReveal } from '@/lib/desk/deskRevealGate'
import { isFirstPayoutRoutingDone } from '@/lib/notifications/firstPayoutRoutingGate'
import { prefersReducedMotion } from '@/lib/notifications/mznReceivedRowStates'

const STORAGE_KEY = 'gob-first-payout-celebration-v1'

export type PayoutCelebrationMode = 'takeover' | 'confetti'

export type PayoutCelebrationState = {
  active: boolean
  mode: PayoutCelebrationMode | null
  payoutId: string | null
  amountLabel: string
  bankShort: string
  accountMask: string
  elapsedLabel: string
  reduced: boolean
}

type Listener = () => void

const listeners = new Set<Listener>()
const celebratedIds = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null

let state: PayoutCelebrationState = {
  active: false,
  mode: null,
  payoutId: null,
  amountLabel: '',
  bankShort: '',
  accountMask: '',
  elapsedLabel: '',
  reduced: false,
}

function notify(): void {
  Array.from(listeners).forEach((fn) => {
    try {
      fn()
    } catch {
      // ignore
    }
  })
}

function readFirstDoneMap(): Record<string, true> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as Record<string, true>
  } catch {
    return {}
  }
}

function writeFirstDoneMap(map: Record<string, true>): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // ignore quota / private mode
  }
}

function userKey(uid?: string | null): string {
  const trimmed = typeof uid === 'string' ? uid.trim() : ''
  return trimmed || 'local'
}

export function hasCompletedFirstPayoutCelebration(uid?: string | null): boolean {
  return readFirstDoneMap()[userKey(uid)] === true
}

export function markFirstPayoutCelebrationDone(uid?: string | null): void {
  const map = readFirstDoneMap()
  map[userKey(uid)] = true
  writeFirstDoneMap(map)
}

export function getPayoutCelebrationState(): PayoutCelebrationState {
  return state
}

export function onPayoutCelebrationChange(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isPayoutCelebrationActive(): boolean {
  return state.active
}

/** Call when Paying… starts so later posts wait. */
export function holdPayoutSequence(): void {
  holdDeskReveal()
}

/** Call if Paying… ends without starting a celebration. */
export function releasePayoutSequenceHold(): void {
  releaseDeskReveal()
}

const TAKEOVER_MS = 2_900
const CONFETTI_MS = 2_700
const BEAT_MS = 420
const REDUCED_MS = 700

export type StartPayoutCelebrationInput = {
  payoutId: string
  amountLabel: string
  bankShort: string
  accountMask: string
  elapsedLabel: string
  uid?: string | null
}

/**
 * Start takeover (first ever) or confetti (later).
 * Keeps the desk reveal hold through the animation + short beat, then releases.
 */
export function startPayoutCelebration(input: StartPayoutCelebrationInput): boolean {
  if (typeof window === 'undefined') return false
  const id = String(input.payoutId || '').trim()
  if (!id || celebratedIds.has(id) || state.active) return false
  celebratedIds.add(id)

  const reduced = prefersReducedMotion()
  const firstDone = hasCompletedFirstPayoutCelebration(input.uid)
  const mode: PayoutCelebrationMode = firstDone ? 'confetti' : 'takeover'

  holdDeskReveal()

  state = {
    active: true,
    mode,
    payoutId: id,
    amountLabel: input.amountLabel,
    bankShort: input.bankShort,
    accountMask: input.accountMask,
    elapsedLabel: input.elapsedLabel,
    reduced,
  }
  notify()

  if (timer) clearTimeout(timer)
  const animMs = reduced ? REDUCED_MS : mode === 'takeover' ? TAKEOVER_MS : CONFETTI_MS
  timer = setTimeout(() => {
    timer = null
    if (mode === 'takeover') markFirstPayoutCelebrationDone(input.uid)
    state = {
      active: false,
      mode: null,
      payoutId: null,
      amountLabel: '',
      bankShort: '',
      accountMask: '',
      elapsedLabel: '',
      reduced: false,
    }
    notify()
    // Keep hold one frame so deferred posts enter the reveal queue before pump.
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        releaseDeskReveal()
      })
    })
  }, animMs + (reduced ? 120 : BEAT_MS))

  return true
}

function isFreshPayoutRow(item: ActivityItem): boolean {
  return typeof item.createdAt === 'number' && Date.now() - item.createdAt < 2 * 60_000
}

function isPaidOutRow(item: ActivityItem): boolean {
  return (
    item.routingAction === 'payout_confirmed' ||
    (item.routingAction === 'daily_liquid_zar_payout' &&
      item.payoutScheduled !== true &&
      !/^scheduled$/i.test(String(item.deskPendingChip || '')))
  )
}

/**
 * Hide posts that land below a payout still Paying or celebrating —
 * nothing new appears under an animating paid-out post.
 */
export function shouldDeferDeskItemForPayoutSequence(
  item: ActivityItem,
  allItems: ActivityItem[]
): boolean {
  const celeb = state.active ? state.payoutId : null
  if (celeb) {
    const payout = allItems.find((row) => row.id === celeb)
    if (
      payout &&
      item.id !== payout.id &&
      (item.createdAt || 0) > (payout.createdAt || 0)
    ) {
      return true
    }
  }

  for (const row of allItems) {
    if (!isPaidOutRow(row)) continue
    if (isFirstPayoutRoutingDone(row.id)) continue
    if (!isFreshPayoutRow(row)) continue
    if (item.id === row.id) continue
    if ((item.createdAt || 0) > (row.createdAt || 0)) return true
  }
  return false
}
