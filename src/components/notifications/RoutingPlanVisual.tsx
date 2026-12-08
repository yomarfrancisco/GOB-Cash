'use client'

import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, CircleDashed, Clock } from 'lucide-react'
import type { ActivityItem } from '@/store/activity'
import {
  formatDeskMajorMzn,
  formatDeskMajorZar,
  formatDeskMinorMzn,
  formatDeskMinorZar,
} from '@/lib/desk/deskMoneyFormat'
import {
  nextSettleAt09hSastExclusive,
  routingPlanDripCeilingZar,
  sharedDripProgress,
} from '@/lib/fx/transitDayClock'
import { sastParts } from '@/lib/routing/routingTime'
import { useWalletStore } from '@/store/wallets'
import { FUND_MZN_ACCOUNTS } from '@/lib/notifications/fundMznAccounts'
import {
  buildPartRouteTiles,
  shortBankLabel,
} from '@/lib/notifications/mznReceivedRowStates'
import { CountryFlag, FLAG_ZA } from '@/components/notifications/DeskCorridorFlags'
import styles from './RoutingPlanVisual.module.css'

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

const FINAL_STRETCH_MS = 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

type PlanState = 'on_time' | 'late' | 'final' | 'arrived'

function formatWhenFull(ms: number): string {
  const p = sastParts(ms)
  const hh = String(p.hour).padStart(2, '0')
  const mm = String(p.minute).padStart(2, '0')
  return `${WD[p.weekday]} ${p.day} ${MON[p.month - 1]} · ${hh}:${mm}`
}

function formatWhenShort(ms: number): string {
  const p = sastParts(ms)
  const hh = String(p.hour).padStart(2, '0')
  const mm = String(p.minute).padStart(2, '0')
  return `${WD[p.weekday]} ${hh}:${mm}`
}

function formatSentLabel(ms: number): string {
  const p = sastParts(ms)
  const hh = String(p.hour).padStart(2, '0')
  const mm = String(p.minute).padStart(2, '0')
  return `Sent ${WD[p.weekday]} ${hh}:${mm}`
}

function formatDayLabel(ms: number): string {
  const p = sastParts(ms)
  return `${WD[p.weekday]} ${p.day} ${MON[p.month - 1]}`
}

function formatDuration(ms: number): string {
  const abs = Math.max(0, ms)
  const totalMin = Math.round(abs / 60_000)
  const days = Math.floor(totalMin / (60 * 24))
  const hours = Math.floor((totalMin - days * 60 * 24) / 60)
  if (days > 0 && hours > 0) return `${days} day${days === 1 ? '' : 's'} ${hours} h`
  if (days > 0) return `${days} day${days === 1 ? '' : 's'}`
  if (hours > 0) return `${hours} h`
  const mins = Math.max(1, totalMin)
  return `${mins} min`
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

type LegDisplayKind = 'paid' | 'in_transit' | 'pending'

function legDisplayKind(params: {
  confidence: string
  channel?: string
  landsAtMs?: number | null
  nowMs: number
  coveredThroughLeg: boolean
  coveredThroughPrev: boolean
  isNextOpen: boolean
}): LegDisplayKind {
  if (params.confidence === 'now' || params.channel === 'instant') return 'paid'
  if (params.coveredThroughLeg) return 'paid'
  // Board 54.3 — only the active next part shows in-transit detail.
  if (params.isNextOpen && params.coveredThroughPrev) return 'in_transit'
  const lands =
    typeof params.landsAtMs === 'number' && params.landsAtMs > 0 ? params.landsAtMs : null
  if (lands != null && lands <= params.nowMs && params.coveredThroughPrev) return 'in_transit'
  return 'pending'
}

function LegIcon({ kind }: { kind: LegDisplayKind }) {
  if (kind === 'paid') {
    return (
      <Check
        className={`${styles.whenIcon} ${styles.whenIconNow}`}
        size={16}
        strokeWidth={2.6}
        aria-hidden
      />
    )
  }
  if (kind === 'in_transit') {
    return (
      <Clock
        className={`${styles.whenIcon} ${styles.whenIconTransit}`}
        size={16}
        strokeWidth={2.4}
        aria-hidden
      />
    )
  }
  return <CircleDashed className={styles.whenIcon} size={16} strokeWidth={2.2} aria-hidden />
}

function RouteTiles({
  tiles,
}: {
  tiles: Array<{ key: string; label: string; src: string }>
}) {
  if (!tiles.length) return null
  return (
    <span className={styles.routeTiles} aria-hidden>
      {tiles.map((tile, i) => (
        <span key={`${tile.key}-${i}`} className={styles.routeHop}>
          {i > 0 ? <span className={styles.routeChev}>›</span> : null}
          <img className={styles.routeTile} src={tile.src} alt="" width={18} height={18} />
        </span>
      ))}
    </span>
  )
}

function legsByLanding(
  legs: NonNullable<ActivityItem['routingPlan']>['legs']
): NonNullable<ActivityItem['routingPlan']>['legs'] {
  return [...legs].sort((a, b) => {
    const aMs = a.landsAtMs == null ? 0 : a.landsAtMs
    const bMs = b.landsAtMs == null ? 0 : b.landsAtMs
    return aMs - bMs
  })
}

function resolveArrivalMs(plan: NonNullable<ActivityItem['routingPlan']>, nowMs: number): number {
  if (typeof plan.fullLiquidAtMs === 'number' && plan.fullLiquidAtMs > 0) {
    return plan.fullLiquidAtMs
  }
  const times = (plan.legs || [])
    .map((l) => l.landsAtMs)
    .filter((t): t is number => typeof t === 'number' && t > 0)
  if (times.length) return Math.max(...times)
  return nextSettleAt09hSastExclusive(nowMs)
}

/** Already-liquid ZAR for this order (instant + any legs that have already landed). */
function orderAlreadyLiquidZar(
  plan: NonNullable<ActivityItem['routingPlan']>,
  nowMs: number
): number {
  const fromPlan = Math.max(0, Number(plan.zarLiquid) || 0)
  let fromLegs = 0
  for (const leg of plan.legs || []) {
    const amt = Math.max(0, Number(leg.amountZar) || 0)
    if (!(amt > 0.005)) continue
    if (leg.channel === 'instant' || leg.confidence === 'now') {
      fromLegs += amt
      continue
    }
    if (typeof leg.landsAtMs === 'number' && leg.landsAtMs > 0 && leg.landsAtMs <= nowMs) {
      fromLegs += amt
    }
  }
  return Math.round(Math.max(fromPlan, fromLegs) * 100) / 100
}

function resolvePlanState(params: {
  nowMs: number
  arriveAtMs: number
  zarLiquid: number
  zarTotal: number
  mznResidual: number
}): PlanState {
  const { nowMs, arriveAtMs, zarLiquid, zarTotal, mznResidual } = params
  const fullyPaid =
    zarTotal > 0.005 && zarLiquid + 0.5 >= zarTotal && !(mznResidual > 0.005)
  if (
    fullyPaid ||
    (nowMs >= arriveAtMs && !(mznResidual > 0.005) && zarLiquid + 0.5 >= zarTotal * 0.98)
  ) {
    return 'arrived'
  }
  if (nowMs > arriveAtMs) return 'late'
  if (arriveAtMs - nowMs <= FINAL_STRETCH_MS) return 'final'
  return 'on_time'
}

/** Live liquid (ZAR card) vs settled / already paid to bank — same math as the stack. */
function resolveRoutingPlanLiquidVsBank(
  plan: NonNullable<ActivityItem['routingPlan']>,
  item: ActivityItem | undefined,
  nowMs: number
): { liquidZar: number; inBankZar: number; zarTotal: number; mznResidual: number } {
  const zarTotal = Math.max(
    Math.max(0, Number(plan.zarLiquid) || 0),
    Number(plan.zarTotal) || 0
  )
  const planMznResidual = Math.max(0, Number(plan.mznResidual) || 0)
  const sell = Number(plan.rate) > 0 ? Number(plan.rate) : 0
  const inBankZar = orderAlreadyLiquidZar(plan, nowMs)
  const remainingZar = Math.max(0, zarTotal - inBankZar)

  const mznWallet = useWalletStore.getState().wallets?.cashMZN as
    | {
        liquidityQueuedAtMs?: number
        nextOpenBookedZar?: number
        nextOpenQueueAheadZar?: number
        nextOpenReservePoolZar?: number
        nextOpenComputedAtMs?: number
      }
    | undefined

  const hasNextOpenPlan = Number(mznWallet?.nextOpenComputedAtMs) > 0
  const journeyCeiling = routingPlanDripCeilingZar({
    queueMzn: planMznResidual,
    sellMznPerZar: sell,
    nextOpenBookedZar: hasNextOpenPlan
      ? Math.max(0, Number(mznWallet?.nextOpenBookedZar) || 0)
      : null,
    queueAheadZar: hasNextOpenPlan
      ? Math.max(0, Number(mznWallet?.nextOpenQueueAheadZar) || 0)
      : 0,
    reservePoolZar: hasNextOpenPlan
      ? Math.max(0, Number(mznWallet?.nextOpenReservePoolZar) || 0)
      : null,
  })
  const sinceMs =
    Number(mznWallet?.liquidityQueuedAtMs) > 0
      ? Number(mznWallet?.liquidityQueuedAtMs)
      : typeof item?.createdAt === 'number' && item.createdAt > 0
        ? item.createdAt
        : null
  const drip = sharedDripProgress({
    walletMzn: planMznResidual,
    sellMznPerZar: sell,
    nowMs,
    sinceMs,
    maxDripZar: Math.min(journeyCeiling, remainingZar),
  })
  const liquidZar =
    Math.round(Math.min(zarTotal, inBankZar + drip.displayTransitZarOffset) * 100) / 100

  return { liquidZar, inBankZar, zarTotal, mznResidual: planMznResidual }
}

export function formatRoutingPlanDeskSentence(
  plan: NonNullable<ActivityItem['routingPlan']>,
  item?: ActivityItem
): string {
  const nowMs = Date.now()
  const arriveAtMs = resolveArrivalMs(plan, nowMs)
  const { inBankZar, zarTotal, mznResidual } = resolveRoutingPlanLiquidVsBank(plan, item, nowMs)
  const state = resolvePlanState({
    nowMs,
    arriveAtMs,
    zarLiquid: inBankZar,
    zarTotal,
    mznResidual,
  })

  if (state === 'arrived') {
    return `From Mozambique to South Africa, ahead of ${formatWhenFull(arriveAtMs)}.`
  }
  if (state === 'late') {
    return 'One bank is slow, so we moved a part to another route. Nothing for you to do.'
  }
  // Board 54.2 — decluttered; 18 h only on Send.
  if (inBankZar > 0.005) {
    return `${formatDeskMajorZar(inBankZar)} is in your bank. The rest arrives in South Africa daily.`
  }
  return 'The rest arrives in South Africa daily.'
}

/** Rich plan sentence with country flags (board 54.2). */
export function RoutingPlanSentence({
  plan,
  item,
}: {
  plan: NonNullable<ActivityItem['routingPlan']>
  item?: ActivityItem
}) {
  const nowMs = Date.now()
  const arriveAtMs = resolveArrivalMs(plan, nowMs)
  const { inBankZar, zarTotal, mznResidual } = resolveRoutingPlanLiquidVsBank(plan, item, nowMs)
  const state = resolvePlanState({
    nowMs,
    arriveAtMs,
    zarLiquid: inBankZar,
    zarTotal,
    mznResidual,
  })

  if (state === 'arrived') {
    return (
      <p className={styles.sentence}>
        From Mozambique to{' '}
        <CountryFlag src={FLAG_ZA} label="South Africa" size={16} />{' '}
        <strong>South Africa</strong>, ahead of {formatWhenFull(arriveAtMs)}.
      </p>
    )
  }
  if (state === 'late') {
    return (
      <p className={styles.sentence}>
        One bank is slow, so we moved a part to another route. Nothing for you to do.
      </p>
    )
  }
  if (inBankZar > 0.005) {
    return (
      <p className={styles.sentence}>
        <strong>{formatDeskMajorZar(inBankZar)}</strong> is in your bank. The rest arrives in{' '}
        <CountryFlag src={FLAG_ZA} label="South Africa" size={16} />{' '}
        <strong>South Africa</strong> daily.
      </p>
    )
  }
  return (
    <p className={styles.sentence}>
      The rest arrives in <CountryFlag src={FLAG_ZA} label="South Africa" size={16} />{' '}
      <strong>South Africa</strong> daily.
    </p>
  )
}

export function routingPlanDisplayTitle(
  plan: NonNullable<ActivityItem['routingPlan']>,
  item?: ActivityItem
): string {
  void item
  const nowMs = Date.now()
  const arriveAtMs = resolveArrivalMs(plan, nowMs)
  const zarLiquid = Math.max(0, Number(plan.zarLiquid) || 0)
  const zarTotal = Math.max(zarLiquid, Number(plan.zarTotal) || 0)
  const mznResidual = Math.max(0, Number(plan.mznResidual) || 0)
  const state = resolvePlanState({ nowMs, arriveAtMs, zarLiquid, zarTotal, mznResidual })
  const remainingZar = Math.max(0, zarTotal - zarLiquid)

  if (state === 'arrived') return `All ${formatDeskMajorZar(zarTotal)} paid.`
  if (state === 'late') {
    const nextEta = arriveAtMs > nowMs ? arriveAtMs : nextSettleAt09hSastExclusive(nowMs)
    return `Running late. Now ${formatWhenShort(nextEta)}.`
  }
  if (state === 'final') {
    return `Last ${formatDeskMajorZar(remainingZar > 0.005 ? remainingZar : zarTotal)} lands soon.`
  }
  return `${formatDeskMajorZar(zarTotal)} by ${formatWhenShort(arriveAtMs)}.`
}

function RoutingPartsList({
  legs,
  settledLiquidZar,
  nowMs,
  zarTotal,
  partsToggleLabel,
  payoutBankTag,
  sentAtMs,
}: {
  legs: NonNullable<ActivityItem['routingPlan']>['legs']
  settledLiquidZar: number
  nowMs: number
  zarTotal: number
  partsToggleLabel: string
  payoutBankTag?: string | null
  sentAtMs: number
}) {
  const inbound = FUND_MZN_ACCOUNTS[0]!
  const payoutName = shortBankLabel(
    String(payoutBankTag || 'FNB').split(/\s+/)[0] || 'FNB'
  )

  const kinds: LegDisplayKind[] = useMemo(() => {
    let running = 0
    let nextOpen = -1
    const coveredFlags = legs.map((leg) => {
      running += Math.max(0, Number(leg.amountZar) || 0)
      return settledLiquidZar + 0.02 >= running
    })
    for (let i = 0; i < legs.length; i++) {
      if (!coveredFlags[i]) {
        nextOpen = i
        break
      }
    }
    let prevCovered = true
    return legs.map((leg, i) => {
      const coveredThroughLeg = coveredFlags[i] === true
      const kind = legDisplayKind({
        confidence: String(leg.confidence || ''),
        channel: leg.channel,
        landsAtMs: leg.landsAtMs,
        nowMs,
        coveredThroughLeg,
        coveredThroughPrev: prevCovered,
        isNextOpen: i === nextOpen,
      })
      prevCovered = coveredThroughLeg
      return kind
    })
  }, [legs, settledLiquidZar, nowMs])

  return (
    <>
      <section className={styles.when} aria-label={partsToggleLabel}>
        <ul className={styles.whenList}>
          {legs.map((leg, i) => {
            const kind = kinds[i] || 'pending'
            const tiles = buildPartRouteTiles({
              inbound,
              payoutBankName: payoutName,
              legIndex: i,
              channel: String(leg.channel || 'card'),
            })
            const landsAt =
              typeof leg.landsAtMs === 'number' && leg.landsAtMs > 0 ? leg.landsAtMs : null
            const paidElapsed =
              kind === 'paid'
                ? formatDuration(
                    Math.max(
                      60_000,
                      (landsAt && landsAt <= nowMs ? landsAt : nowMs) - sentAtMs
                    )
                  )
                : null
            const releasedLabel =
              landsAt != null
                ? `${String(sastParts(landsAt).hour).padStart(2, '0')}:${String(sastParts(landsAt).minute).padStart(2, '0')}`
                : '09:00'
            // Soft progress while waiting for bank proof on the active row.
            const transitPct =
              kind === 'in_transit'
                ? Math.max(
                    12,
                    Math.min(
                      88,
                      landsAt
                        ? ((nowMs - (landsAt - 4 * 60 * 60_000)) / (4 * 60 * 60_000)) * 100
                        : 40
                    )
                  )
                : 0

            return (
              <li
                key={`${leg.whenLabel}-${leg.amountZar}-${i}`}
                className={styles.whenRow}
              >
                <LegIcon kind={kind} />
                <div className={styles.whenBody}>
                  <div className={styles.whenTop}>
                    <span className={styles.whenWhen}>{leg.whenLabel}</span>
                    <span className={styles.whenAmt}>
                      {formatDeskMajorZar(Math.round(Number(leg.amountZar) || 0))}
                    </span>
                  </div>
                  <div className={styles.whenRoute}>
                    <RouteTiles tiles={tiles} />
                    {kind === 'paid' && paidElapsed ? (
                      <span className={styles.whenPaid}>Paid · {paidElapsed}</span>
                    ) : null}
                    {kind === 'in_transit' ? (
                      <span className={styles.whenTransitLabel}>In transit</span>
                    ) : null}
                  </div>
                  {kind === 'in_transit' ? (
                    <div className={styles.transitBlock}>
                      <div className={styles.transitTrack} aria-hidden>
                        <span
                          className={styles.transitFill}
                          style={{ width: `${transitPct}%` }}
                        />
                      </div>
                      <p className={styles.transitNote}>
                        Released {releasedLabel} · waiting for {payoutName} proof
                      </p>
                    </div>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
        <div className={styles.whenTotal}>
          <span>Total</span>
          <span>{formatDeskMajorZar(Math.round(zarTotal))}</span>
        </div>
      </section>
      <p className={styles.note}>Each part pays out as it lands.</p>
    </>
  )
}

/**
 * Arrival-time routing plan while funds are still moving:
 * 2-stack (MZN peek + liquid ZAR card). Fully paid uses the separate Paid out 3-stack.
 */
export function RoutingPlanVisual({ item }: { item: ActivityItem }) {
  const plan = item.routingPlan
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [partsOpen, setPartsOpen] = useState(true)
  const mznWallet = useWalletStore((s) => s.wallets?.cashMZN) as
    | {
        liquidityQueuedAtMs?: number
        nextOpenBookedZar?: number
        nextOpenQueueAheadZar?: number
        nextOpenReservePoolZar?: number
        nextOpenComputedAtMs?: number
      }
    | undefined

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [])

  if (!plan) return null

  const zarTotal = Math.max(
    Math.max(0, Number(plan.zarLiquid) || 0),
    Number(plan.zarTotal) || 0
  )
  const planMznResidual = Math.max(0, Number(plan.mznResidual) || 0)
  const sell = Number(plan.rate) > 0 ? Number(plan.rate) : 0
  // Order-scoped already-liquid (may include several prior liquid moments / opens).
  const alreadyLiquidZar = orderAlreadyLiquidZar(plan, nowMs)
  const remainingZar = Math.max(0, zarTotal - alreadyLiquidZar)

  const hasNextOpenPlan = Number(mznWallet?.nextOpenComputedAtMs) > 0
  const journeyCeiling = routingPlanDripCeilingZar({
    queueMzn: planMznResidual,
    sellMznPerZar: sell,
    nextOpenBookedZar: hasNextOpenPlan
      ? Math.max(0, Number(mznWallet?.nextOpenBookedZar) || 0)
      : null,
    queueAheadZar: hasNextOpenPlan
      ? Math.max(0, Number(mznWallet?.nextOpenQueueAheadZar) || 0)
      : 0,
    reservePoolZar: hasNextOpenPlan
      ? Math.max(0, Number(mznWallet?.nextOpenReservePoolZar) || 0)
      : null,
  })
  const sinceMs =
    Number(mznWallet?.liquidityQueuedAtMs) > 0
      ? Number(mznWallet?.liquidityQueuedAtMs)
      : typeof item.createdAt === 'number' && item.createdAt > 0
        ? item.createdAt
        : null
  // Live drip for this order only — capped to remaining until zarTotal, may span many cycles.
  const drip = sharedDripProgress({
    walletMzn: planMznResidual,
    sellMznPerZar: sell,
    nowMs,
    sinceMs,
    maxDripZar: Math.min(journeyCeiling, remainingZar),
  })
  const zarLiquid =
    Math.round(Math.min(zarTotal, alreadyLiquidZar + drip.displayTransitZarOffset) * 100) / 100
  const mznResidual =
    Math.round(Math.max(0, planMznResidual + drip.displayMznOffset) * 100) / 100

  const sentAtMs =
    typeof item.createdAt === 'number' && item.createdAt > 0 ? item.createdAt : nowMs
  const originalArriveAtMs = resolveArrivalMs(plan, nowMs)
  // State/copy stay on settled liquid moments — don't flip "arrived" from drip alone.
  const state = resolvePlanState({
    nowMs,
    arriveAtMs: originalArriveAtMs,
    zarLiquid: alreadyLiquidZar,
    zarTotal,
    mznResidual: planMznResidual,
  })
  const displayArriveAtMs =
    state === 'late' && originalArriveAtMs <= nowMs
      ? nextSettleAt09hSastExclusive(nowMs)
      : state === 'arrived'
        ? Math.max(originalArriveAtMs, nowMs)
        : originalArriveAtMs
  const latestAtMs = originalArriveAtMs + 2 * DAY_MS
  const pct =
    zarTotal > 0.005
      ? Math.max(0, Math.min(100, Math.round((zarLiquid / zarTotal) * 100)))
      : 0
  const remainingMs = Math.max(0, displayArriveAtMs - nowMs)
  const spanMs = Math.max(1, displayArriveAtMs - sentAtMs)
  const elapsedPct =
    state === 'arrived'
      ? 100
      : Math.max(0, Math.min(100, ((nowMs - sentAtMs) / spanMs) * 100))
  const lateMs = Math.max(0, nowMs - originalArriveAtMs)
  const legs = legsByLanding(plan.legs || [])
  const arrived = state === 'arrived'
  const partsToggleLabel = state === 'late' ? 'What changed' : 'When each part lands'

  const pill =
    state === 'arrived'
      ? lateMs > 5 * 60_000
        ? { text: `${formatDuration(lateMs)} late`, tone: 'late' as const }
        : { text: 'On time', tone: 'ok' as const }
      : state === 'late'
        ? { text: `${formatDuration(lateMs)} late`, tone: 'late' as const }
        : state === 'final'
          ? { text: 'On the new time', tone: 'ok' as const }
          : { text: 'On time', tone: 'ok' as const }

  const underLeft = formatSentLabel(sentAtMs)
  const underRight =
    state === 'arrived'
      ? `${formatDuration(Math.max(0, displayArriveAtMs - sentAtMs))} door to door`
      : remainingMs < 60 * 60_000
        ? 'minutes to go'
        : `${formatDuration(remainingMs)} to go`

  const panelNote =
    state === 'arrived'
      ? `${formatDeskMinorMzn(plan.fundedMzn)} in, ${formatDeskMinorZar(zarTotal)} out at ${Number(plan.rate || 0).toFixed(4)}.`
      : state === 'late'
        ? `Still inside our latest, ${formatDayLabel(latestAtMs)}.`
        : state === 'final'
          ? 'After this, everything you sent has been paid.'
          : null

  return (
    <div className={styles.root} aria-label="Arrival plan">
      <div className={styles.stackWrap}>
        <div className={styles.stack}>
          <div className={[styles.peek, styles.peekMzn].join(' ')} aria-hidden>
            <span className={styles.peekLane}>MZN</span>
            <span className={styles.peekValue}>{formatDeskMajorMzn(mznResidual)} left</span>
          </div>

          <div className={styles.front}>
            <div className={styles.frontLane}>ZAR</div>
            <div className={styles.frontAmt}>{formatDeskMajorZar(zarLiquid)}</div>
            <div className={styles.frontSub}>
              {arrived
                ? 'all liquid'
                : alreadyLiquidZar > 0.005 && Math.abs(zarLiquid - alreadyLiquidZar) < 0.5
                  ? 'paid · in your bank'
                  : `${pct}% of ${formatDeskMajorZar(Math.round(zarTotal))}`}
            </div>
          </div>
        </div>

        <section className={styles.panel} aria-label="Arrival">
          <div className={styles.panelHead}>
            <span className={styles.panelLabel}>
              {arrived ? 'Arrived' : 'All of it arrives'}
            </span>
            <span
              className={[
                styles.pill,
                pill.tone === 'late' ? styles.pillLate : styles.pillOk,
              ].join(' ')}
            >
              {pill.text}
            </span>
          </div>

          {state === 'final' && !arrived ? (
            <div className={styles.countdown}>{formatCountdown(remainingMs)}</div>
          ) : null}

          <div className={styles.arriveWhen}>{formatWhenFull(displayArriveAtMs)}</div>

          {state === 'late' && originalArriveAtMs < displayArriveAtMs ? (
            <div className={styles.wasWhen}>was {formatWhenFull(originalArriveAtMs)}</div>
          ) : null}

          <div className={styles.timeTrack} aria-hidden>
            <span className={styles.timeFill} style={{ width: `${elapsedPct}%` }} />
          </div>
          <div className={styles.timeMeta}>
            <span>{underLeft}</span>
            <span>{underRight}</span>
          </div>
          {panelNote ? <p className={styles.panelNote}>{panelNote}</p> : null}

          {arrived ? (
            <div className={styles.completeSummary} aria-label="Payout complete summary">
              <div className={styles.completeRow}>
                <span>Parts</span>
                <span>
                  {legs.length || 1}
                  {lateMs > 5 * 60_000 ? '' : ', all on time'}
                </span>
              </div>
              <div className={styles.completeRow}>
                <span>Slowest part</span>
                <span>
                  {formatDuration(
                    Math.max(
                      60_000,
                      ...legs.map((leg) => {
                        const land =
                          typeof leg.landsAtMs === 'number' && leg.landsAtMs > 0
                            ? leg.landsAtMs
                            : displayArriveAtMs
                        return land - sentAtMs
                      })
                    )
                  )}
                </span>
              </div>
              <div className={styles.completeRow}>
                <span>Paid to</span>
                <span>{String(plan.payoutBankTag || item.payoutBankTag || 'Your bank')}</span>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {legs.length && !arrived ? (
        <div className={styles.parts}>
          <button
            type="button"
            className={styles.partsToggle}
            aria-expanded={partsOpen}
            onClick={(event) => {
              event.stopPropagation()
              setPartsOpen((v) => !v)
            }}
          >
            <span>{partsToggleLabel}</span>
            <ChevronDown
              className={[styles.partsChevron, partsOpen ? styles.partsChevronOpen : '']
                .filter(Boolean)
                .join(' ')}
              size={16}
              strokeWidth={2.4}
              aria-hidden
            />
          </button>
          {partsOpen ? (
            <RoutingPartsList
              legs={legs}
              settledLiquidZar={alreadyLiquidZar}
              nowMs={nowMs}
              zarTotal={zarTotal}
              partsToggleLabel={partsToggleLabel}
              payoutBankTag={plan.payoutBankTag || item.payoutBankTag}
              sentAtMs={sentAtMs}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export function hasRoutingPlan(item: ActivityItem): boolean {
  return Boolean(item.routingPlan?.legs?.length)
}
