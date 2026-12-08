import type { ActivityItem } from '@/store/activity'

const STORAGE_KEY = 'gob-first-payout-routing-v1'

type GateEntry = { started?: true; done?: true }
type GateMap = Record<string, GateEntry>
type Listener = () => void

const listeners = new Set<Listener>()

function readMap(): GateMap {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as GateMap
  } catch {
    return {}
  }
}

function writeMap(map: GateMap): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // ignore quota / private mode
  }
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

/** Subscribe to Paying… completion (reveals held paid-out posts). */
export function onFirstPayoutRoutingChange(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Paying animation already finished for this liquid_now / ask card. */
export function isFirstPayoutRoutingDone(liquidNowId: string): boolean {
  if (!liquidNowId) return false
  return readMap()[liquidNowId]?.done === true
}

/** Animation already began — remount must not replay from scratch. */
export function isFirstPayoutRoutingStarted(liquidNowId: string): boolean {
  if (!liquidNowId) return false
  const entry = readMap()[liquidNowId]
  return entry?.started === true || entry?.done === true
}

/** Mark that Paying… has begun (survives sheet close/reopen). */
export function markFirstPayoutRoutingStarted(liquidNowId: string): void {
  if (!liquidNowId) return
  const map = readMap()
  const prev = map[liquidNowId] || {}
  if (prev.started || prev.done) return
  map[liquidNowId] = { ...prev, started: true }
  writeMap(map)
}

/** Persist once — reopening the desk must not replay routing. */
export function markFirstPayoutRoutingDone(liquidNowId: string): void {
  if (!liquidNowId) return
  const map = readMap()
  const prev = map[liquidNowId] || {}
  if (prev.done) {
    notify()
    return
  }
  map[liquidNowId] = { started: true, done: true }
  writeMap(map)
  notify()
}

export function isFirstPayoutAskSaved(item: ActivityItem): boolean {
  if (item.routingAction !== 'liquid_now' && item.routingAction !== 'payout_details_request') {
    return false
  }
  return (
    Boolean(item.userReply) ||
    /^Payout account saved$/i.test(String(item.deskStatusChip || ''))
  )
}

/**
 * Hide server/client paid-out posts until the Paying… row on the ask card finishes.
 */
export function shouldHoldPaidOutForFirstPayout(
  paidOut: ActivityItem,
  allItems: ActivityItem[]
): boolean {
  if (
    paidOut.routingAction !== 'payout_confirmed' &&
    !(
      paidOut.routingAction === 'daily_liquid_zar_payout' &&
      paidOut.payoutScheduled !== true &&
      !/^scheduled$/i.test(String(paidOut.deskPendingChip || ''))
    )
  ) {
    return false
  }

  const asks = allItems.filter(isFirstPayoutAskSaved)
  if (!asks.length) return false

  const paidMs = typeof paidOut.createdAt === 'number' ? paidOut.createdAt : 0
  const paidZar =
    typeof paidOut.amount?.value === 'number' ? Math.round(Math.abs(paidOut.amount.value)) : 0

  for (const ask of asks) {
    if (isFirstPayoutRoutingDone(ask.id)) continue
    const askMs = typeof ask.createdAt === 'number' ? ask.createdAt : 0
    const askZar =
      typeof ask.amount?.value === 'number' ? Math.round(Math.abs(ask.amount.value)) : 0
    // Same first-payout window (paid can land slightly before/after the ask update).
    if (paidMs + 120_000 < askMs) continue
    if (askMs > 0 && paidMs - askMs > 30 * 60_000) continue
    if (paidZar > 0 && askZar > 0 && Math.abs(paidZar - askZar) > 2) continue
    return true
  }
  return false
}
