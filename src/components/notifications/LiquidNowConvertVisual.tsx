'use client'

import { useEffect, useState } from 'react'
import type { ActivityItem } from '@/store/activity'
import {
  formatDeskMajorMzn,
  formatDeskMajorZar,
  formatDeskRateMtPerZar,
  parseDeskMoneyToken,
} from '@/lib/desk/deskMoneyFormat'
import { bankTileForBankName } from '@/lib/activity/bankTiles'
import { CountryFlag, FLAG_ZA } from '@/components/notifications/DeskCorridorFlags'
import { nextSettleAt09hSastExclusive } from '@/lib/fx/transitDayClock'
import { sastParts } from '@/lib/routing/routingTime'
import styles from './LiquidNowConvertVisual.module.css'

const LAND_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const LAND_MONTHS = [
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

const MOZA_TILE = '/assets/banks/bank-moza.png'

/** Match routing-plan final label: "Tue 17 Nov 09:00". */
function formatRestLandsByLabel(ms: number): string {
  const p = sastParts(ms)
  const hh = String(p.hour).padStart(2, '0')
  const mm = String(p.minute).padStart(2, '0')
  return `${LAND_WEEKDAYS[p.weekday]} ${p.day} ${LAND_MONTHS[p.month - 1]} ${hh}:${mm}`
}

function resolveRestLandsByLabel(item: ActivityItem): string {
  const plan = item.routingPlan
  const stored = String(plan?.fullLiquidLabel || '')
    .trim()
    .replace(/\s*·\s*/g, ' ')
  if (stored && stored !== '—') return stored

  const landTimes = (plan?.legs || [])
    .map((leg) => leg.landsAtMs)
    .filter((t): t is number => typeof t === 'number' && t > 0)
  const fromMs =
    typeof plan?.fullLiquidAtMs === 'number' && plan.fullLiquidAtMs > 0
      ? plan.fullLiquidAtMs
      : landTimes.length
        ? Math.max(...landTimes)
        : null
  if (fromMs != null) return formatRestLandsByLabel(fromMs)

  const lastWhen = [...(plan?.legs || [])]
    .sort((a, b) => (a.landsAtMs || 0) - (b.landsAtMs || 0))
    .at(-1)
    ?.whenLabel?.trim()
  if (lastWhen) {
    return lastWhen.replace(/\s*·\s*by\s*/i, ' ').replace(/\s*·\s*/g, ' ')
  }

  return formatRestLandsByLabel(nextSettleAt09hSastExclusive(Date.now()))
}

const ANIM_MS = 2200

function parseMajor(raw: string | undefined | null): number | null {
  return parseDeskMoneyToken(raw)
}

type LiquidMode = 'full' | 'partial' | 'none'

function resolveLiquidNowFigures(item: ActivityItem): {
  mznIn: number
  zarOut: number
  mznResidual: number
  rate: number
  mode: LiquidMode
  fillPct: number
  caption: string
} {
  const rows = item.deskLedgerRows || []
  const received =
    parseMajor(rows.find((row) => /^received$/i.test(row.label))?.value) ??
    parseMajor(item.deskPipes?.find((pipe) => pipe.tone === 'mzn')?.subtitle) ??
    null
  const liquid =
    parseMajor(rows.find((row) => /liquid\s*zar/i.test(row.label))?.value) ??
    (typeof item.amount?.value === 'number' ? item.amount.value : null) ??
    parseMajor(item.deskPipes?.find((pipe) => pipe.tone === 'zar')?.title) ??
    null
  const queued =
    parseMajor(rows.find((row) => /^queued$/i.test(row.label))?.value) ??
    (typeof (item as { mznResidual?: number }).mznResidual === 'number'
      ? (item as { mznResidual?: number }).mznResidual!
      : null)
  const rateFromRow = parseMajor(rows.find((row) => /^rate$/i.test(row.label))?.value)
  const rate =
    rateFromRow && rateFromRow > 0
      ? rateFromRow
      : received && liquid && liquid > 0
        ? received / liquid
        : 4.47
  const mznIn =
    received && received > 0
      ? received
      : liquid && rate > 0
        ? Math.round(liquid * rate * 100) / 100
        : 90_000
  const zarOut = liquid && liquid > 0 ? liquid : 0
  const mznResidual =
    queued != null && queued >= 0
      ? queued
      : zarOut > 0.005 && rate > 0
        ? Math.max(0, Math.round((mznIn - zarOut * rate) * 100) / 100)
        : mznIn
  const explicitMode = (item as { liquidNowMode?: LiquidMode }).liquidNowMode
  const mode: LiquidMode =
    explicitMode === 'full' || explicitMode === 'partial' || explicitMode === 'none'
      ? explicitMode
      : zarOut <= 0.005
        ? 'none'
        : mznResidual > 0.005
          ? 'partial'
          : 'full'
  const wantZar = rate > 0 ? mznIn / rate : 0
  const fillPct =
    mode === 'full'
      ? 100
      : mode === 'none'
        ? 0
        : wantZar > 0
          ? Math.max(0, Math.min(100, (zarOut / wantZar) * 100))
          : 0
  const rateLabel = formatDeskRateMtPerZar(rate)
  // Board 52.2 — always use major Mt + Mt/R (ignore legacy "10,000.00 MZN / 4.2266" captions).
  const caption =
    mode === 'full'
      ? `${formatDeskMajorMzn(mznIn)} converted at ${rateLabel}. Full green bar: everything you sent is liquid.`
      : mode === 'partial'
        ? `${formatDeskMajorMzn(mznIn - mznResidual)} → ${formatDeskMajorZar(zarOut)} at ${rateLabel}. Green bar: liquid share today. ${formatDeskMajorMzn(mznResidual)} ready 09:00 tomorrow.`
        : `No instant convert today. ${formatDeskMajorMzn(mznResidual)} joins the liquidity queue for 09:00 tomorrow.`
  void item.deskPipeCaption
  return { mznIn, zarOut, mznResidual, rate, mode, fillPct, caption }
}

export function liquidNowDisplayTitle(item: ActivityItem): string {
  const { zarOut } = resolveLiquidNowFigures(item)
  return `${formatDeskMajorZar(zarOut)} liquid now.`
}

export function liquidNowDisplaySentence(item: ActivityItem): string {
  const { mode, mznResidual } = resolveLiquidNowFigures(item)
  if (mode === 'full' || !(mznResidual > 0.005)) {
    return 'All of it is in Rand, ready for South Africa. Where should we pay?'
  }
  // Board 54.1 — daily parts; 18 h stays on the Send post only.
  const fromDay = (() => {
    const legs = item.routingPlan?.legs || []
    const next = legs.find(
      (leg) => leg.channel !== 'instant' && typeof leg.landsAtMs === 'number' && leg.landsAtMs > 0
    )
    if (typeof next?.landsAtMs === 'number') {
      return LAND_WEEKDAYS[sastParts(next.landsAtMs).weekday]
    }
    const label = resolveRestLandsByLabel(item)
    const m = label.match(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b/i)
    return m ? m[1] : null
  })()
  return fromDay
    ? `The rest follows daily from ${fromDay}. Where should we pay?`
    : 'The rest follows daily. Where should we pay?'
}

function isLiquidNowSaved(item: ActivityItem): boolean {
  return (
    Boolean(item.userReply) ||
    /^Payout account saved$/i.test(String(item.deskStatusChip || '')) ||
    Boolean(item.payoutBankTag)
  )
}

/** Board 52.2 ask / 52.4 after save — SA flag in the message. */
export function LiquidNowSentence({ item }: { item: ActivityItem }) {
  if (isLiquidNowSaved(item)) {
    return (
      <p className={styles.sentence}>
        Paying out to <CountryFlag src={FLAG_ZA} label="South Africa" size={16} />{' '}
        <strong>South Africa</strong> now.
      </p>
    )
  }
  const { mode, mznResidual } = resolveLiquidNowFigures(item)
  if (mode === 'full' || !(mznResidual > 0.005)) {
    return (
      <p className={styles.sentence}>
        All of it is in Rand, ready for{' '}
        <CountryFlag src={FLAG_ZA} label="South Africa" size={16} />{' '}
        <strong>South Africa</strong>. Where should we pay?
      </p>
    )
  }
  const fromDay = (() => {
    const legs = item.routingPlan?.legs || []
    const next = legs.find(
      (leg) => leg.channel !== 'instant' && typeof leg.landsAtMs === 'number' && leg.landsAtMs > 0
    )
    if (typeof next?.landsAtMs === 'number') {
      return LAND_WEEKDAYS[sastParts(next.landsAtMs).weekday]
    }
    const label = resolveRestLandsByLabel(item)
    const m = label.match(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b/i)
    return m ? m[1] : null
  })()
  return (
    <p className={styles.sentence}>
      The rest follows daily{fromDay ? <> from <strong>{fromDay}</strong></> : null}. Where should
      we pay?
    </p>
  )
}

function payoutBankShort(tag: string | undefined | null): string {
  const raw = String(tag || '').trim()
  if (!raw) return ''
  return raw.split(/\s+/)[0] || raw
}

/**
 * Cascading Liquid now stack (Paid out / Liquidity open language):
 * narrower MZN peek behind a full-size ZAR card + slim green liquidity track.
 * full → MZN drains to 0, ZAR fills; partial → MZN ends on residual; none → ZAR stays R0.
 */
export function LiquidNowConvertVisual({ item }: { item: ActivityItem }) {
  const { mznIn, zarOut, mznResidual, mode, fillPct, caption } = resolveLiquidNowFigures(item)
  const [progress, setProgress] = useState(0)
  const payoutTag = String(item.payoutBankTag || '').trim()
  const payoutTile = payoutTag ? bankTileForBankName(payoutBankShort(payoutTag)) : null
  const payoutLabel = payoutTile?.label || payoutBankShort(payoutTag)

  useEffect(() => {
    let frame = 0
    const started = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / ANIM_MS)
      const eased = 1 - Math.pow(1 - t, 3)
      setProgress(eased)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [item.id, mznIn, zarOut, mznResidual, mode])

  const mznEnd = mode === 'full' ? 0 : mznResidual
  const mznNow = mznIn + (mznEnd - mznIn) * progress
  const zarNow = zarOut * progress
  const zarFillNow = fillPct * progress
  const mznLaneLabel =
    mode === 'full'
      ? `${formatDeskMajorMzn(mznNow)} · all converted`
      : mode === 'partial'
        ? `${formatDeskMajorMzn(mznNow)} · residual queued`
        : `${formatDeskMajorMzn(mznNow)} · waiting for liquidity`
  const zarTotal =
    typeof item.routingPlan?.zarTotal === 'number' && item.routingPlan.zarTotal > 0
      ? item.routingPlan.zarTotal
      : zarOut > 0 && fillPct > 0
        ? zarOut / (fillPct / 100)
        : 0
  const zarSub =
    mode === 'none'
      ? 'nothing instant today · queued 09:00'
      : mode === 'partial' && zarTotal > 0.005
        ? `${Math.round(fillPct)}% of ${formatDeskMajorZar(zarTotal)}`
        : 'liquid · ready to pay out'

  return (
    <div
      className={styles.root}
      aria-label={
        mode === 'none'
          ? 'Queued for next liquidity window'
          : mode === 'partial'
            ? 'Partial conversion to liquid ZAR'
            : 'Conversion to liquid ZAR'
      }
    >
      <div className={styles.stack}>
        <div className={[styles.peek, styles.peekMzn].join(' ')} aria-hidden>
          <span className={styles.peekLane}>MZN</span>
          <span className={styles.peekValue}>{mznLaneLabel}</span>
        </div>

        <div className={styles.front}>
          <div className={styles.frontLane}>ZAR</div>
          <div className={styles.frontAmt}>{formatDeskMajorZar(zarNow)}</div>
          <div className={styles.frontSub}>{zarSub}</div>
          <span className={styles.liqTrack} aria-hidden title="Liquidity bar">
            <span className={styles.liqFill} style={{ width: `${zarFillNow}%` }} />
          </span>
        </div>
      </div>

      <p className={styles.caption}>{caption}</p>

      {/* Board 52.2 — route stub: Moza › ? / saved bank */}
      <div className={styles.routeStub} aria-label="Payout route">
        <img className={styles.routeTile} src={MOZA_TILE} alt="" width={22} height={22} draggable={false} />
        <span className={styles.routeChevron} aria-hidden>
          ›
        </span>
        {payoutTile ? (
          <img
            className={styles.routeTile}
            src={payoutTile.src}
            alt=""
            width={22}
            height={22}
            draggable={false}
          />
        ) : (
          <span className={styles.routePlaceholder} aria-hidden>
            ?
          </span>
        )}
        <span className={styles.routeLabel}>
          {payoutTile ? `Route set · Moza › ${payoutLabel}` : 'Your bank goes here'}
        </span>
      </div>
    </div>
  )
}
