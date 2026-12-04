'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, CircleDashed } from 'lucide-react'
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

/** Desk-voice lines while the next slice is being reassessed (short burst only). */
const ROUTING_THINK_LINES = [
  'Placing this slice in the day…',
  'Weighing Moza till depth…',
  'Reading corridor history…',
  'Updating route odds…',
  'Checking bank friction…',
  'May land earlier than shown…',
] as const

const THINK_LINE_MS = 4000
/** One pass through the lines, then rest on Estimated until the next wake. */
const THINK_BURST_MS = ROUTING_THINK_LINES.length * THINK_LINE_MS

type LegDisplayKind = 'ready' | 'booked' | 'early' | 'estimated'

function legDisplayKind(params: {
  confidence: string
  channel?: string
  landsAtMs?: number | null
  nowMs: number
  /** Cumulative ZAR through this leg (inclusive) already covered by liquid. */
  coveredThroughLeg: boolean
}): LegDisplayKind {
  if (params.confidence === 'now' || params.channel === 'instant') return 'ready'
  if (params.confidence === 'reserved') return 'booked'
  const lands =
    typeof params.landsAtMs === 'number' && params.landsAtMs > 0 ? params.landsAtMs : null
  // Controller can settle a slice before the UI schedule — treat as early land.
  if (params.coveredThroughLeg && (lands == null || lands > params.nowMs)) return 'early'
  if (lands != null && lands <= params.nowMs && params.coveredThroughLeg) return 'ready'
  return 'estimated'
}

function LegIcon({ kind, working }: { kind: LegDisplayKind; working?: boolean }) {
  if (kind === 'ready' || kind === 'early') {
    return (
      <Check
        className={`${styles.whenIcon} ${styles.whenIconNow}`}
        size={16}
        strokeWidth={2.6}
        aria-hidden
      />
    )
  }
  return (
    <CircleDashed
      className={[styles.whenIcon, working ? styles.whenIconRoutingHard : '']
        .filter(Boolean)
        .join(' ')}
      size={16}
      strokeWidth={2.2}
      aria-hidden
    />
  )
}

function RoutingThinkSub({ tick }: { tick: number }) {
  const line = ROUTING_THINK_LINES[tick % ROUTING_THINK_LINES.length] || ROUTING_THINK_LINES[0]
  return (
    <div className={`${styles.whenSub} ${styles.whenSubRoutingHard}`}>{line}</div>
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
  const { liquidZar, inBankZar, zarTotal, mznResidual } = resolveRoutingPlanLiquidVsBank(
    plan,
    item,
    nowMs
  )
  const state = resolvePlanState({
    nowMs,
    arriveAtMs,
    zarLiquid: inBankZar,
    zarTotal,
    mznResidual,
  })
  const bankTag =
    String(plan.payoutBankTag || item?.payoutBankTag || '').trim() || 'your bank'

  if (state === 'arrived') {
    const late = nowMs > arriveAtMs
    const lateBit = late ? ` A ${formatDuration(nowMs - arriveAtMs)} late, inside our latest.` : ''
    return `Arrived ${formatWhenFull(nowMs).replace(' · ', ' ')}.${lateBit}`
  }
  if (state === 'late') {
    const remainingZar = Math.max(0, zarTotal - inBankZar)
    return `One bank is slow with ${formatDeskMinorZar(remainingZar)}. We moved it to another route. Nothing for you to do.`
  }
  if (state === 'final') {
    return `Booked with the bank. It goes to ${bankTag} when it clears.`
  }
  if (liquidZar > 0.005) {
    if (!(inBankZar > 0.005)) {
      return `${formatDeskMinorZar(liquidZar)} is liquid.`
    }
    if (Math.abs(liquidZar - inBankZar) < 0.005) {
      return `${formatDeskMinorZar(liquidZar)} is liquid and in your bank.`
    }
    return `${formatDeskMinorZar(liquidZar)} is liquid. ${formatDeskMinorZar(inBankZar)} of it is already in your bank.`
  }
  return 'The rest is on its way.'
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
  zarLiquid,
  settledLiquidZar,
  nowMs,
  zarTotal,
  partsToggleLabel,
}: {
  legs: NonNullable<ActivityItem['routingPlan']>['legs']
  zarLiquid: number
  /** Settled liquid only — not the live drip, or wake would restart every tick. */
  settledLiquidZar: number
  nowMs: number
  zarTotal: number
  partsToggleLabel: string
}) {
  let runningCovered = 0
  const kinds: LegDisplayKind[] = legs.map((leg) => {
    runningCovered += Math.max(0, Number(leg.amountZar) || 0)
    const coveredThroughLeg = zarLiquid + 0.02 >= runningCovered
    return legDisplayKind({
      confidence: String(leg.confidence || ''),
      channel: leg.channel,
      landsAtMs: leg.landsAtMs,
      nowMs,
      coveredThroughLeg,
    })
  })

  let nextEstimatedIdx = -1
  for (let i = 0; i < kinds.length; i++) {
    if (kinds[i] === 'estimated') {
      nextEstimatedIdx = i
      break
    }
  }
  const nextLeg = nextEstimatedIdx >= 0 ? legs[nextEstimatedIdx] : null
  // Wake on open, real liquid land, or next-slice plan change — never on drip ticks.
  const wakeKey =
    nextLeg == null
      ? 'none'
      : [
          nextEstimatedIdx,
          Math.round(settledLiquidZar * 100),
          nextLeg.landsAtMs ?? 0,
          String(nextLeg.confidence || ''),
          Math.round(Number(nextLeg.amountZar) || 0),
        ].join(':')

  const [burstId, setBurstId] = useState(0)
  const [working, setWorking] = useState(true)
  const [thinkTick, setThinkTick] = useState(0)
  const lastWakeKeyRef = useRef<string | null>(null)

  useEffect(() => {
    if (nextEstimatedIdx < 0) {
      lastWakeKeyRef.current = wakeKey
      setWorking(false)
      return
    }
    if (lastWakeKeyRef.current === wakeKey) return
    lastWakeKeyRef.current = wakeKey
    setWorking(true)
    setThinkTick(0)
    setBurstId((n) => n + 1)
  }, [wakeKey, nextEstimatedIdx])

  useEffect(() => {
    if (!working || nextEstimatedIdx < 0) return
    const lineId = window.setInterval(() => setThinkTick((t) => t + 1), THINK_LINE_MS)
    const endId = window.setTimeout(() => setWorking(false), THINK_BURST_MS)
    return () => {
      window.clearInterval(lineId)
      window.clearTimeout(endId)
    }
  }, [working, burstId, nextEstimatedIdx])

  return (
    <>
      <section className={styles.when} aria-label={partsToggleLabel}>
        <ul className={styles.whenList}>
          {legs.map((leg, i) => {
            const kind = kinds[i] || 'estimated'
            const isNext = kind === 'estimated' && i === nextEstimatedIdx
            const showWorking = isNext && working
            const status =
              kind === 'ready'
                ? 'Ready'
                : kind === 'early'
                  ? 'Landed early'
                  : kind === 'booked'
                    ? 'Booked'
                    : showWorking
                      ? null
                      : 'Estimated'
            return (
              <li
                key={`${leg.whenLabel}-${leg.amountZar}-${i}`}
                className={styles.whenRow}
              >
                <LegIcon kind={kind} working={showWorking} />
                <div className={styles.whenBody}>
                  <div className={styles.whenTop}>
                    <span className={styles.whenWhen}>{leg.whenLabel}</span>
                    <span className={styles.whenAmt}>
                      {formatDeskMinorZar(leg.amountZar)}
                    </span>
                  </div>
                  {status ? (
                    <div className={styles.whenSub}>{status}</div>
                  ) : (
                    <RoutingThinkSub tick={thinkTick} />
                  )}
                </div>
              </li>
            )
          })}
        </ul>
        <div className={styles.whenTotal}>
          <span>Total</span>
          <span>{formatDeskMinorZar(zarTotal)}</span>
        </div>
      </section>
      <p className={styles.note}>
        Each part pays out as it lands. Times can move earlier as the desk clears
        capacity — we&apos;ll update this live.
      </p>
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
  const [partsOpen, setPartsOpen] = useState(false)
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
                : `${pct}% of ${formatDeskMinorZar(zarTotal)}`}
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
        </section>
      </div>

      {legs.length ? (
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
              zarLiquid={zarLiquid}
              settledLiquidZar={alreadyLiquidZar}
              nowMs={nowMs}
              zarTotal={zarTotal}
              partsToggleLabel={partsToggleLabel}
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
