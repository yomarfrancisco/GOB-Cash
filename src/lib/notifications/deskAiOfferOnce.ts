/**
 * Desk "Let your AI run this / copy prompt" post — once per user, at the end
 * of the first complete payout cycle (small full pay or large pay + plan).
 * After that the FAB handles AI; the feed post must not repeat.
 */

const STORAGE_KEY = 'gob-desk-ai-offer-shown-v1'

type Listener = () => void
const listeners = new Set<Listener>()

function userKey(uid?: string | null): string {
  const trimmed = typeof uid === 'string' ? uid.trim() : ''
  return trimmed || 'local'
}

function readMap(): Record<string, true> {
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

function writeMap(map: Record<string, true>): void {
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

export function hasShownDeskAiOffer(uid?: string | null): boolean {
  return readMap()[userKey(uid)] === true
}

export function markDeskAiOfferShown(uid?: string | null): void {
  const key = userKey(uid)
  const map = readMap()
  if (map[key]) return
  map[key] = true
  writeMap(map)
  notify()
}

export function onDeskAiOfferShownChange(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
