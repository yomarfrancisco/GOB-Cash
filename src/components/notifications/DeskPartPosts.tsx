'use client'

import { Check, CircleDashed, Lightbulb } from 'lucide-react'
import type { ActivityItem } from '@/store/activity'
import {
  formatDeskMajorMzn,
  formatDeskMajorZar,
  parseDeskMoneyToken,
} from '@/lib/desk/deskMoneyFormat'
import { bankTileForBankName } from '@/lib/activity/bankTiles'
import { FUND_MZN_ACCOUNTS } from '@/lib/notifications/fundMznAccounts'
import {
  buildPartRouteTiles,
  shortBankLabel,
} from '@/lib/notifications/mznReceivedRowStates'
import { sastParts } from '@/lib/routing/routingTime'
import { CountryFlag, FLAG_MZ, FLAG_ZA } from '@/components/notifications/DeskCorridorFlags'
import styles from './DeskPartStack.module.css'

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
const DAY_MS = 24 * 60 * 60 * 1000

type RouteTile = { key: string; label: string; src: string }

function formatWhenFull(ms: number): string {
  const p = sastParts(ms)
  const hh = String(p.hour).padStart(2, '0')
  const mm = String(p.minute).padStart(2, '0')
  return `${WD[p.weekday]} ${p.day} ${MON[p.month - 1]} · ${hh}:${mm}`
}

function formatRelativeSlot(ms: number, nowMs: number): string {
  const target = sastParts(ms)
  const now = sastParts(nowMs)
  const hh = String(target.hour).padStart(2, '0')
  const mm = String(target.minute).padStart(2, '0')
  const sameDay =
    target.year === now.year && target.month === now.month && target.day === now.day
  const tomorrow = sastParts(nowMs + DAY_MS)
  const isTomorrow =
    target.year === tomorrow.year &&
    target.month === tomorrow.month &&
    target.day === tomorrow.day
  if (sameDay) return `Today · ${hh}:${mm}`
  if (isTomorrow) return `Tomorrow · ${hh}:${mm}`
  return `${WD[target.weekday]} · ${hh}:${mm}`
}

function formatClockHm(ms: number): string {
  const p = sastParts(ms)
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
}

function formatClock(ms: number): string {
  const p = sastParts(ms)
  return `${WD[p.weekday]} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
}

function formatSentLabel(ms: number): string {
  const p = sastParts(ms)
  return `Sent today ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
}

function formatCountdownLeft(ms: number): string {
  const totalMin = Math.round(Math.max(0, ms) / 60_000)
  if (totalMin < 60) return `${Math.max(1, totalMin)} min to go`
  const hours = Math.floor(totalMin / 60)
  const mins = totalMin % 60
  if (mins > 0) return `${hours} h ${String(mins).padStart(2, '0')} min to go`
  return `${hours} h to go`
}

function formatDuration(ms: number): string {
  const totalMin = Math.round(Math.max(0, ms) / 60_000)
  if (totalMin < 60) return `${Math.max(1, totalMin)} min`
  const hours = Math.floor(totalMin / 60)
  const mins = totalMin % 60
  if (mins > 0) return `${hours} h ${String(mins).padStart(2, '0')} min`
  return `${hours} h`
}

function RouteTiles({ tiles }: { tiles: RouteTile[] }) {
  return (
    <>
      {tiles.map((tile, i) => (
        <span key={`${tile.key}-${i}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
          {i > 0 ? <span className={styles.routeChevron}>›</span> : null}
          <img className={styles.routeTile} src={tile.src} alt="" width={22} height={22} />
        </span>
      ))}
    </>
  )
}

function Tick() {
  return (
    <span className={styles.check} aria-hidden>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <path
          d="M5 12l5 5 9-10"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}

function resolveBankTag(item: ActivityItem): string {
  return (
    String(item.payoutBankTag || '').trim() ||
    item.deskLedgerRows?.find((row) => /^to$/i.test(row.label))?.value?.trim() ||
    item.routingPlan?.payoutBankTag ||
    'FNB ··8867'
  )
}

function resolvePartMeta(item: ActivityItem): { index: number; total: number } {
  const index =
    typeof (item as { partIndex?: number }).partIndex === 'number'
      ? (item as { partIndex?: number }).partIndex!
      : 1
  const total =
    typeof (item as { partTotal?: number }).partTotal === 'number'
      ? (item as { partTotal?: number }).partTotal!
      : Math.max(index, item.routingPlan?.legs?.length || 1)
  return { index, total }
}

function resolveMznLeft(item: ActivityItem): number {
  if (typeof item.mznResidual === 'number') return Math.max(0, item.mznResidual)
  const pipe = item.deskPipes?.find((p) => p.tone === 'mzn' || p.id === 'mzn')
  return parseDeskMoneyToken(pipe?.title) ?? parseDeskMoneyToken(pipe?.subtitle) ?? 0
}

function resolveZarAmount(item: ActivityItem): number {
  if (typeof item.amount?.value === 'number' && item.amount.value > 0) {
    return Math.abs(item.amount.value)
  }
  return (
    parseDeskMoneyToken(item.deskLedgerRows?.find((r) => /^paid$/i.test(r.label))?.value) ||
    Number(item.routingPlan?.zarLiquid) ||
    0
  )
}

function resolveZarToGo(item: ActivityItem, zarPaid: number): number {
  const explicit = (item as { zarRemaining?: number }).zarRemaining
  if (typeof explicit === 'number' && explicit >= 0) return explicit
  const total = Number(item.routingPlan?.zarTotal) || 0
  if (total > 0) return Math.max(0, Math.round(total - zarPaid))
  const pipe = item.deskPipes?.find((p) => p.tone === 'zar' || p.id === 'zar')
  const fromSub = String(pipe?.subtitle || '')
  if (/to go/i.test(fromSub)) return parseDeskMoneyToken(fromSub) ?? 0
  const fromTitle = String(pipe?.title || '')
  if (/to go/i.test(fromTitle)) return parseDeskMoneyToken(fromTitle) ?? 0
  // Residual MZN × plan rate ≈ ZAR still to pay.
  const mznLeft = resolveMznLeft(item)
  const rate = Number(item.routingPlan?.rate) || 0
  if (mznLeft > 0.005 && rate > 0) return Math.max(0, Math.round(mznLeft / rate))
  return 0
}

function tileOrFallback(name: string, fallbackSrc: string): RouteTile {
  const tile = bankTileForBankName(name)
  return tile
    ? { key: tile.id.toLowerCase(), label: shortBankLabel(name), src: tile.src }
    : { key: name.toLowerCase(), label: shortBankLabel(name), src: fallbackSrc }
}

function resolveRouteTiles(item: ActivityItem, legIndex: number): RouteTile[] {
  const stored = (item as { deskRouteTiles?: RouteTile[] }).deskRouteTiles
  if (stored?.length) return stored
  const inbound = FUND_MZN_ACCOUNTS[0]!
  const bank = shortBankLabel(resolveBankTag(item).split(/\s+/)[0] || 'FNB')
  return buildPartRouteTiles({
    inbound,
    payoutBankName: bank,
    legIndex,
    channel: legIndex === 0 ? 'instant' : 'card',
  })
}

/** Board 56.4 · Complete — proof against the 24 h promise. */
export function PayoutCompleteVisual({ item }: { item: ActivityItem }) {
  const zarTotal =
    Number(item.routingPlan?.zarTotal) ||
    resolveZarAmount(item) ||
    Number(item.payoutCumulativeZar) ||
    0
  const bankTag = resolveBankTag(item)
  const bankTile = bankTileForBankName(shortBankLabel(bankTag.split(/\s+/)[0] || bankTag))
  const parts =
    typeof (item as { partTotal?: number }).partTotal === 'number'
      ? (item as { partTotal?: number }).partTotal!
      : item.routingPlan?.legs?.length || 4
  const sentAt =
    typeof item.createdAt === 'number'
      ? item.createdAt
      : Date.now() - 23 * 60 * 60_000
  const arriveAt =
    typeof item.routingPlan?.fullLiquidAtMs === 'number' && item.routingPlan.fullLiquidAtMs > 0
      ? item.routingPlan.fullLiquidAtMs
      : typeof item.payoutPaidAtMs === 'number'
        ? item.payoutPaidAtMs
        : Date.now()
  const doorToDoorMs = Math.max(60_000, arriveAt - sentAt)
  const fastestMs =
    typeof (item as { fastestPartMs?: number }).fastestPartMs === 'number'
      ? (item as { fastestPartMs?: number }).fastestPartMs!
      : 2 * 60 * 60_000

  return (
    <div className={styles.root} aria-label="Payout complete">
      <div className={styles.stack}>
        <div className={[styles.peek, styles.peekMzn].join(' ')} aria-hidden>
          <span className={styles.peekLane}>MZN</span>
          <span className={styles.peekValue}>{formatDeskMajorMzn(0)}</span>
        </div>
        <div className={[styles.peek, styles.peekZar].join(' ')} aria-hidden>
          <span className={styles.peekLane}>ZAR</span>
          <span className={styles.peekValue}>R 0 · all paid out</span>
        </div>
        <div className={styles.front}>
          <div className={styles.frontLane}>Your bank</div>
          <div className={styles.frontAmt}>{formatDeskMajorZar(zarTotal)}</div>
          <div className={styles.frontSub}>
            received in {parts} part{parts === 1 ? '' : 's'}
          </div>
          <Tick />
        </div>
      </div>

      <div className={styles.summary}>
        <div className={styles.summaryRow}>
          <span>Parts</span>
          <span>{parts}</span>
        </div>
        <div className={styles.summaryRow}>
          <span>Time to land all of it</span>
          <span>{formatDuration(doorToDoorMs)}</span>
        </div>
        <div className={styles.summaryRow}>
          <span>Fastest part</span>
          <span>{formatDuration(fastestMs)}</span>
        </div>
        <div className={styles.summaryRow}>
          <span>Paid to</span>
          <span>
            {bankTile ? (
              <img className={styles.routeTile} src={bankTile.src} alt="" width={22} height={22} />
            ) : null}
            {bankTag}
          </span>
        </div>
      </div>
    </div>
  )
}

export function payoutCompleteDisplayTitle(item: ActivityItem): string {
  const zar =
    Number(item.routingPlan?.zarTotal) ||
    resolveZarAmount(item) ||
    Number(item.payoutCumulativeZar) ||
    0
  return zar > 0 ? `All ${formatDeskMajorZar(zar)} paid.` : 'All paid.'
}

export function PayoutCompleteSentence({ item }: { item: ActivityItem }) {
  const sentAt =
    typeof item.createdAt === 'number' ? item.createdAt : Date.now() - 23 * 60 * 60_000
  const arriveAt =
    typeof item.routingPlan?.fullLiquidAtMs === 'number' && item.routingPlan.fullLiquidAtMs > 0
      ? item.routingPlan.fullLiquidAtMs
      : typeof item.payoutPaidAtMs === 'number'
        ? item.payoutPaidAtMs
        : Date.now()
  const doorH = Math.max(1, Math.round(Math.max(60_000, arriveAt - sentAt) / 3_600_000))
  return (
    <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45 }}>
      From <CountryFlag src={FLAG_MZ} label="Mozambique" size={16} />{' '}
      <strong>Mozambique</strong> to <CountryFlag src={FLAG_ZA} label="South Africa" size={16} />{' '}
      <strong>South Africa</strong> in under {doorH} h, inside the 24 h promise.
    </p>
  )
}

/** Board 56.3 · Rerouted — still on time; only the changed path is amber. */
export function PartReroutedVisual({ item }: { item: ActivityItem }) {
  const zar = resolveZarAmount(item)
  const mznLeft = resolveMznLeft(item)
  const { index } = resolvePartMeta(item)
  const bankTag = resolveBankTag(item)
  const payout = shortBankLabel(bankTag.split(/\s+/)[0] || 'FNB')
  const nowMs = Date.now()
  const sentAt =
    typeof item.createdAt === 'number' && item.createdAt > 0
      ? item.createdAt
      : nowMs - 12 * 60 * 60_000
  const fullLandAt =
    typeof item.routingPlan?.fullLiquidAtMs === 'number' && item.routingPlan.fullLiquidAtMs > 0
      ? item.routingPlan.fullLiquidAtMs
      : sentAt + 23 * 60 * 60_000
  const heldAt =
    typeof (item as { previousPartLandsAtMs?: number }).previousPartLandsAtMs === 'number'
      ? (item as { previousPartLandsAtMs?: number }).previousPartLandsAtMs!
      : (() => {
          const p = sastParts(nowMs)
          return Date.UTC(p.year, p.month - 1, p.day, 21, 0, 0) - 2 * 60 * 60_000
        })()
  const newAt =
    typeof item.routingPlan?.legs?.[Math.max(0, index - 1)]?.landsAtMs === 'number'
      ? item.routingPlan!.legs![Math.max(0, index - 1)]!.landsAtMs!
      : (() => {
          const tomorrow = sastParts(nowMs + DAY_MS)
          return (
            Date.UTC(tomorrow.year, tomorrow.month - 1, tomorrow.day, 7, 30, 0) -
            2 * 60 * 60_000
          )
        })()
  const held =
    (item as { deskRouteHeld?: { tiles: RouteTile[]; label: string } }).deskRouteHeld || {
      tiles: [
        tileOrFallback('Moza', '/assets/banks/bank-moza.png'),
        tileOrFallback('Nedbank', '/assets/banks/bank-nedbank.png'),
        tileOrFallback(payout, '/assets/banks/bank-fnb.png'),
      ],
      label: `Tonight ${formatClockHm(heldAt)}`,
    }
  const activeTiles =
    (item as { deskRouteActive?: { tiles: RouteTile[] } }).deskRouteActive?.tiles ||
    [
      tileOrFallback('Moza', '/assets/banks/bank-moza.png'),
      tileOrFallback('Absa', '/assets/banks/bank-absa.png'),
      tileOrFallback(payout, '/assets/banks/bank-fnb.png'),
    ]
  const spanMs = Math.max(1, fullLandAt - sentAt)
  const elapsedPct = Math.max(8, Math.min(92, ((nowMs - sentAt) / spanMs) * 100))
  const learning =
    String((item as { learningNote?: string }).learningNote || '').trim() ||
    'Noted: Nedbank closes early on Tuesdays. We\u2019ll route around it next time.'

  return (
    <div className={styles.root} aria-label="Part rerouted">
      <div className={[styles.stack, styles.stackTwo].join(' ')}>
        <div className={[styles.peek, styles.peekMzn, styles.peekTwo].join(' ')} aria-hidden>
          <span className={styles.peekLane}>MZN</span>
          <span className={styles.peekValue}>{formatDeskMajorMzn(mznLeft)} left</span>
        </div>
        <div className={[styles.front, styles.frontZar].join(' ')}>
          <div className={styles.frontLane}>ZAR</div>
          <div className={styles.frontAmt}>{formatDeskMajorZar(zar)}</div>
          <div className={styles.frontSub}>part {index} · rerouted</div>
        </div>
      </div>

      <div className={styles.arrivePanel}>
        <div className={styles.arriveHead}>
          <span className={styles.arriveLabel}>All of it lands by</span>
          <span className={styles.stillOnTimePill}>Still on time</span>
        </div>
        <div className={styles.arriveWhen}>{formatRelativeSlot(fullLandAt, nowMs)}</div>
        <div className={styles.timeTrack} aria-hidden>
          <span className={styles.timeFill} style={{ width: `${elapsedPct}%` }} />
        </div>
        <div className={styles.timeMeta}>
          <span>{formatSentLabel(sentAt)}</span>
          <span>{formatCountdownLeft(fullLandAt - nowMs)}</span>
        </div>
      </div>

      <div className={styles.rerouteBox}>
        <div className={[styles.heldRow, styles.heldRowFaded].join(' ')}>
          <span className={styles.heldRoute}>
            <RouteTiles tiles={held.tiles} />
          </span>
          <span className={styles.heldLabel}>{held.label}</span>
          <span className={styles.heldPill}>Held</span>
        </div>
        <div className={styles.rerouteWhen}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <CircleDashed size={14} strokeWidth={2.2} color="#8e8e93" aria-hidden />
            {formatRelativeSlot(newAt, nowMs)}
          </span>
          <span>{formatDeskMajorZar(zar)}</span>
        </div>
        <div className={styles.rerouteActiveTop}>
          <RouteTiles tiles={activeTiles} />
          <span className={styles.newPathLabel}>New path</span>
        </div>
      </div>

      <p className={styles.learningNote}>
        <Lightbulb size={14} strokeWidth={2.2} aria-hidden />
        <span>{learning}</span>
      </p>
    </div>
  )
}

export function partReroutedDisplayTitle(item: ActivityItem): string {
  const { index } = resolvePartMeta(item)
  const nowMs = Date.now()
  const newAt =
    typeof item.routingPlan?.legs?.[Math.max(0, index - 1)]?.landsAtMs === 'number'
      ? item.routingPlan!.legs![Math.max(0, index - 1)]!.landsAtMs!
      : (() => {
          const tomorrow = sastParts(nowMs + DAY_MS)
          return (
            Date.UTC(tomorrow.year, tomorrow.month - 1, tomorrow.day, 7, 30, 0) -
            2 * 60 * 60_000
          )
        })()
  const target = sastParts(newAt)
  const now = sastParts(nowMs)
  const hh = String(target.hour).padStart(2, '0')
  const mm = String(target.minute).padStart(2, '0')
  const sameDay =
    target.year === now.year && target.month === now.month && target.day === now.day
  const tomorrow = sastParts(nowMs + DAY_MS)
  const isTomorrow =
    target.year === tomorrow.year &&
    target.month === tomorrow.month &&
    target.day === tomorrow.day
  const when = sameDay
    ? `${hh}:${mm} today`
    : isTomorrow
      ? `${hh}:${mm} tomorrow`
      : `${WD[target.weekday]} ${hh}:${mm}`
  return `Part ${index} moves to ${when}.`
}

export function partReroutedDisplayBody(item: ActivityItem): string {
  const custom = String(item.deskSentence || item.body || '').trim()
  if (custom) return custom
  const fullLandAt =
    typeof item.routingPlan?.fullLiquidAtMs === 'number' && item.routingPlan.fullLiquidAtMs > 0
      ? item.routingPlan.fullLiquidAtMs
      : Date.now() + 11 * 60 * 60_000
  const landHm = formatClockHm(fullLandAt)
  return `Nedbank closed its window early tonight. We found another path that lands before ${landHm}, so nothing changes for you.`
}

function estimateRowTiles(
  item: ActivityItem,
  i: number,
  midName: 'Absa' | 'Standard Bank' | 'Nedbank' | 'Capitec'
): RouteTile[] {
  const stored = (item as { deskRouteTilesByLeg?: RouteTile[][] }).deskRouteTilesByLeg?.[i]
  if (stored?.length) return stored
  const payout = shortBankLabel(resolveBankTag(item).split(/\s+/)[0] || 'FNB')
  const midFallback =
    midName === 'Standard Bank'
      ? '/assets/banks/bank-standard.png'
      : midName === 'Capitec'
        ? '/assets/banks/bank-generic.png'
        : `/assets/banks/bank-${midName.toLowerCase()}.png`
  return [
    tileOrFallback('Moza', '/assets/banks/bank-moza.png'),
    tileOrFallback(midName, midFallback),
    tileOrFallback(payout, '/assets/banks/bank-fnb.png'),
  ]
}

/** Board 54.6 · New estimate — 2-stack + arrival panel + rows. */
export function PartEstimateVisual({ item }: { item: ActivityItem }) {
  const zar = resolveZarAmount(item)
  const mznLeft = resolveMznLeft(item)
  const { index, total } = resolvePartMeta(item)
  const partLabel = index || total || 4
  const arriveAt =
    typeof item.routingPlan?.fullLiquidAtMs === 'number' && item.routingPlan.fullLiquidAtMs > 0
      ? item.routingPlan.fullLiquidAtMs
      : typeof item.createdAt === 'number'
        ? item.createdAt + 8 * 60 * 60_000
        : Date.now()
  const wasAt =
    typeof (item as { previousFullLiquidAtMs?: number }).previousFullLiquidAtMs === 'number'
      ? (item as { previousFullLiquidAtMs?: number }).previousFullLiquidAtMs!
      : arriveAt - 7 * 60 * 60_000
  const planLegs = item.routingPlan?.legs?.length ? item.routingPlan.legs : null
  const legs = planLegs || [
    {
      whenLabel: formatWhenFull(wasAt - DAY_MS),
      amountZar: 3_900_000,
      confidence: 'now' as const,
      channel: 'card',
      landsAtMs: wasAt - DAY_MS,
      subLabel: '',
      chip: 'Paid',
    },
    {
      whenLabel: formatWhenFull(wasAt),
      amountZar: 2_000_000,
      confidence: 'estimated' as const,
      channel: 'card',
      landsAtMs: wasAt,
      subLabel: '',
      chip: '',
    },
    {
      whenLabel: formatWhenFull(arriveAt),
      amountZar: zar || 1_921_073,
      confidence: 'estimated' as const,
      channel: 'card',
      landsAtMs: arriveAt,
      subLabel: 'new',
      chip: 'New',
    },
  ]
  const midNames: Array<'Absa' | 'Standard Bank' | 'Nedbank' | 'Capitec'> = [
    'Absa',
    'Standard Bank',
    'Nedbank',
    'Capitec',
  ]

  return (
    <div className={styles.root} aria-label="Estimate updated">
      <div className={[styles.stack, styles.stackTwo].join(' ')}>
        <div className={[styles.peek, styles.peekMzn, styles.peekTwo].join(' ')} aria-hidden>
          <span className={styles.peekLane}>MZN</span>
          <span className={styles.peekValue}>{formatDeskMajorMzn(mznLeft)} left</span>
        </div>
        <div className={[styles.front, styles.frontZar].join(' ')}>
          <div className={styles.frontLane}>ZAR</div>
          <div className={styles.frontAmt}>{formatDeskMajorZar(zar)}</div>
          <div className={styles.frontSub}>part {partLabel} · now in two</div>
        </div>
      </div>

      {/* Arrival block lives in the card panel, same as the plan post. */}
      <div className={styles.arrivePanel}>
        <div className={styles.arriveHead}>
          <span className={styles.arriveLabel}>All of it arrives</span>
          <span className={styles.arrivePill}>New time</span>
        </div>
        <div className={styles.arriveWhen}>{formatWhenFull(arriveAt)}</div>
        <div className={styles.arriveWas}>was {formatWhenFull(wasAt)}</div>
      </div>

      <ul className={styles.partsList}>
        {legs.map((leg, i) => {
          const paid =
            leg.confidence === 'now' || String(leg.chip || '').toLowerCase() === 'paid'
          const isNew =
            String(leg.chip || '').toLowerCase() === 'new' ||
            String(leg.subLabel || '').toLowerCase() === 'new' ||
            (!planLegs && i === legs.length - 1)
          const tiles = estimateRowTiles(item, i, midNames[Math.min(i, midNames.length - 1)]!)
          return (
            <li key={`${leg.whenLabel}-${i}`} className={styles.partRow}>
              {paid ? (
                <Check className={styles.iconOk} size={16} strokeWidth={2.6} aria-hidden />
              ) : (
                <CircleDashed className={styles.iconMuted} size={16} strokeWidth={2.2} aria-hidden />
              )}
              <div>
                <div className={styles.partTop}>
                  <span className={styles.partWhen}>{leg.whenLabel}</span>
                  <span className={styles.partAmt}>
                    {formatDeskMajorZar(Math.round(Number(leg.amountZar) || 0))}
                  </span>
                </div>
                <div className={styles.partRoute}>
                  <RouteTiles tiles={tiles} />
                  {paid ? (
                    <span className={styles.partPaid}>
                      Paid ·{' '}
                      {formatDuration(
                        Math.max(
                          60_000,
                          (typeof leg.landsAtMs === 'number' ? leg.landsAtMs : Date.now()) -
                            (typeof item.createdAt === 'number'
                              ? item.createdAt - DAY_MS
                              : Date.now() - DAY_MS)
                        )
                      )}
                    </span>
                  ) : null}
                  {isNew && !paid ? <span className={styles.partNew}>New</span> : null}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function partEstimateDisplayTitle(_item: ActivityItem): string {
  void _item
  return 'New time for the last part.'
}

/** Multi-part mid-journey paid stack (board 54.4 part paid). */
export function resolvePartPaidStack(item: ActivityItem): {
  zarPaid: number
  mznLeft: number
  zarToGo: number
  bankTag: string
  routeTiles: RouteTile[]
  receivedClock: string
} {
  const zarPaid = resolveZarAmount(item)
  const mznLeft = resolveMznLeft(item)
  const zarToGo = resolveZarToGo(item, zarPaid)
  const bankTag = resolveBankTag(item)
  const { index } = resolvePartMeta(item)
  const midJourney = mznLeft > 0.005 || zarToGo > 0.005
  // Board 54.4 part paid — Moza › Absa › FNB under the stack (same as 52.6 with mid hop).
  const legIndex = midJourney ? Math.max(1, index - 1) : Math.max(0, index - 1)
  return {
    zarPaid,
    mznLeft,
    zarToGo,
    bankTag,
    routeTiles: resolveRouteTiles(item, legIndex),
    receivedClock: formatClock(
      typeof item.createdAt === 'number' ? item.createdAt : Date.now()
    ),
  }
}
