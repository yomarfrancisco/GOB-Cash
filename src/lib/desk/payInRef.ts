import type { ActivityItem } from '@/store/activity'
import { sastParts } from '@/lib/routing/routingTime'

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const MON = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

/**
 * Short pay-in id from the Moza deposit reference the user already copied
 * (e.g. WOLFMOZA20261208974 → "8974"). Falls back to trailing digits of groupId.
 */
export function payInShortId(item: ActivityItem | null | undefined): string | null {
  if (!item) return null
  const ref = String(item.paymentReference || '').trim()
  if (ref) {
    const tail = ref.replace(/\D/g, '')
    if (tail.length >= 4) return tail.slice(-4)
  }
  const group = String((item as { groupId?: string }).groupId || item.id || '').trim()
  const digits = group.replace(/\D/g, '')
  if (digits.length >= 4) return digits.slice(-4)
  return null
}

export function formatPayInDayLabel(ms: number): string {
  const p = sastParts(ms)
  return `${WD[p.weekday]} ${p.day} ${MON[p.month - 1]}`
}

/** Prefer the item's own ref, else the nearest earlier fund Send reference. */
export function resolvePayInShortId(
  item: ActivityItem,
  feed?: ActivityItem[] | null
): string | null {
  const direct = payInShortId(item)
  if (direct) return direct
  if (!feed?.length) return null
  const itemMs = typeof item.createdAt === 'number' ? item.createdAt : 0
  const earlier = feed
    .filter(
      (row) =>
        (row.routingAction === 'fund_intro' || row.routingAction === 'fund_wire') &&
        Boolean(row.paymentReference) &&
        (typeof row.createdAt === 'number' ? row.createdAt : 0) <= itemMs + 120_000
    )
    .sort(
      (a, b) =>
        (typeof b.createdAt === 'number' ? b.createdAt : 0) -
        (typeof a.createdAt === 'number' ? a.createdAt : 0)
    )
  for (const row of earlier) {
    const id = payInShortId(row)
    if (id) return id
  }
  return null
}

/** "# 8974 · Tue 8 Dec" under plan / complete titles. */
export function formatPayInPlanPill(
  item: ActivityItem,
  feed?: ActivityItem[] | null
): string | null {
  const id = resolvePayInShortId(item, feed)
  if (!id) return null
  const dayMs =
    typeof item.createdAt === 'number' && item.createdAt > 0 ? item.createdAt : Date.now()
  return `# ${id} · ${formatPayInDayLabel(dayMs)}`
}

/** "# 8974 · part 2 of 4" under part-paid / reroute titles. */
export function formatPayInPartPill(
  item: ActivityItem,
  partIndex: number,
  partTotal: number,
  feed?: ActivityItem[] | null
): string | null {
  const id = resolvePayInShortId(item, feed)
  if (!id) return null
  if (!(partIndex > 0) || !(partTotal > 0)) return `# ${id}`
  return `# ${id} · part ${partIndex} of ${partTotal}`
}

/** First residual land weekday, e.g. "Wed", for liquid-now copy. */
export function firstResidualDayLabel(item: ActivityItem): string | null {
  const legs = item.routingPlan?.legs || []
  const next = [...legs]
    .filter((leg) => leg.channel !== 'instant' && leg.confidence !== 'now')
    .sort((a, b) => (a.landsAtMs || 0) - (b.landsAtMs || 0))[0]
  if (typeof next?.landsAtMs === 'number' && next.landsAtMs > 0) {
    return WD[sastParts(next.landsAtMs).weekday]
  }
  const when = String(next?.whenLabel || '').trim()
  const m = when.match(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b/i)
  return m ? m[1]!.slice(0, 1).toUpperCase() + m[1]!.slice(1, 3).toLowerCase() : null
}
