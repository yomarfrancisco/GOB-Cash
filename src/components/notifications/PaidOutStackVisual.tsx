'use client'

import { useEffect, useState } from 'react'
import type { ActivityItem } from '@/store/activity'
import {
  formatDeskMajorMzn,
  formatDeskMajorZar,
  parseDeskMoneyToken,
} from '@/lib/desk/deskMoneyFormat'
import { formatRelativeShort } from '@/lib/formatRelativeTime'
import { bankTileForBankName } from '@/lib/activity/bankTiles'
import { shortBankLabel } from '@/lib/notifications/mznReceivedRowStates'
import {
  getPayoutCelebrationState,
  onPayoutCelebrationChange,
} from '@/lib/notifications/payoutCelebration'
import { CountryFlag, FLAG_ZA } from '@/components/notifications/DeskCorridorFlags'
import styles from './PaidOutStackVisual.module.css'

const MOZA_TILE = '/assets/banks/bank-moza.png'
const NBSP = '\u00a0'

function formatAfterArrived(ms: number): string {
  const totalMin = Math.round(Math.max(0, ms) / 60_000)
  if (totalMin < 60) return `${Math.max(1, totalMin)} min`
  const hours = Math.max(1, Math.round(totalMin / 60))
  return `${hours}${NBSP}h`
}

function resolvePaidOutFigures(item: ActivityItem): {
  zarPaid: number
  mznLeft: number
  bankTag: string
  bankShort: string
  receivedClock: string
  elapsedLabel: string | null
} {
  const rows = item.deskLedgerRows || []
  const paid =
    (typeof item.amount?.value === 'number' && item.amount.value > 0
      ? Math.abs(item.amount.value)
      : null) ??
    parseDeskMoneyToken(rows.find((row) => /^paid$/i.test(row.label))?.value) ??
    0
  const mznPipe = item.deskPipes?.find((pipe) => pipe.tone === 'mzn' || pipe.id === 'mzn')
  const mznLeft = parseDeskMoneyToken(mznPipe?.title) ?? 0
  const toRow = rows.find((row) => /^to$/i.test(row.label))?.value?.trim()
  const bankPipe = item.deskPipes?.find((pipe) => pipe.tone === 'bank' || pipe.id === 'bank')
  const bankTag =
    String(item.payoutBankTag || '').trim() ||
    toRow ||
    bankPipe?.title?.trim() ||
    'Your bank'
  const bankShort = shortBankLabel(bankTag.split(/\s+/)[0] || bankTag)
  const receivedClock = formatRelativeShort(item.createdAt)
  const arrivedAtMs =
    typeof (item as { payoutArrivedAtMs?: number }).payoutArrivedAtMs === 'number'
      ? (item as { payoutArrivedAtMs?: number }).payoutArrivedAtMs!
      : typeof (item as { firstPayoutMznLandedAtMs?: number }).firstPayoutMznLandedAtMs === 'number'
        ? (item as { firstPayoutMznLandedAtMs?: number }).firstPayoutMznLandedAtMs!
        : 0
  const paidAtMs =
    typeof item.payoutPaidAtMs === 'number' && item.payoutPaidAtMs > 0
      ? item.payoutPaidAtMs
      : typeof item.createdAt === 'number'
        ? item.createdAt
        : Date.now()
  const elapsedLabel =
    arrivedAtMs > 0 ? formatAfterArrived(Math.max(60_000, paidAtMs - arrivedAtMs)) : null
  return { zarPaid: paid, mznLeft, bankTag, bankShort, receivedClock, elapsedLabel }
}

/**
 * Overlapped inventory stack for Paid out:
 * MZN residual peek → empty ZAR peek → white bank receipt card on top.
 */
export function PaidOutStackVisual({ item }: { item: ActivityItem }) {
  const { zarPaid, mznLeft, bankTag, bankShort, receivedClock } = resolvePaidOutFigures(item)
  const payoutTile = bankTileForBankName(bankShort)
  const [stamp, setStamp] = useState(() => {
    const s = getPayoutCelebrationState()
    return s.active && s.mode === 'confetti' && s.payoutId === item.id
  })
  const [stampReduced, setStampReduced] = useState(() => getPayoutCelebrationState().reduced)

  useEffect(() => {
    return onPayoutCelebrationChange(() => {
      const s = getPayoutCelebrationState()
      if (s.active && s.mode === 'confetti' && s.payoutId === item.id) {
        setStamp(true)
        setStampReduced(s.reduced)
      }
    })
  }, [item.id])

  return (
    <div className={styles.root} aria-label="Payout complete">
      <div className={styles.stack}>
        <div className={[styles.peek, styles.peekMzn].join(' ')} aria-hidden>
          <span className={styles.peekLane}>MZN</span>
          <span className={styles.peekValue}>{formatDeskMajorMzn(mznLeft)}</span>
        </div>
        <div className={[styles.peek, styles.peekZar].join(' ')} aria-hidden>
          <span className={styles.peekLane}>ZAR</span>
          <span className={styles.peekValue}>R 0 · all paid out</span>
        </div>
        <div className={styles.front}>
          <div className={styles.frontLane}>Your bank</div>
          <div className={styles.frontAmt}>{formatDeskMajorZar(zarPaid)}</div>
          <div className={styles.frontSub}>
            received{receivedClock ? ` · ${receivedClock}` : ''}
          </div>
          <span
            className={[
              styles.check,
              stamp ? styles.checkStamp : '',
              stamp && stampReduced ? styles.checkStampReduced : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-hidden
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
              <path
                className={stamp ? styles.checkTick : undefined}
                d="M5 12l5 5 9-10"
                stroke="currentColor"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </div>
      </div>

      {/* Board 52.6 — route line under the stack */}
      <div className={styles.routeStub} aria-label="Paid route">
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
        ) : null}
        <span className={styles.routeLabel}>Paid to {bankTag}</span>
      </div>
    </div>
  )
}

/** Copy for the 52.9 takeover line: amount · bank ··mask · elapsed. */
export function paidOutCelebrationCopy(item: ActivityItem): {
  amountLabel: string
  bankShort: string
  accountMask: string
  elapsedLabel: string
} {
  const { zarPaid, bankTag, bankShort, elapsedLabel } = resolvePaidOutFigures(item)
  const maskMatch = bankTag.match(/··\d{2,4}|\*{2,}\d{2,4}/)
  const accountMask = maskMatch ? maskMatch[0].replace(/\*/g, '·') : ''
  return {
    amountLabel: zarPaid > 0 ? formatDeskMajorZar(zarPaid) : 'Paid',
    bankShort,
    accountMask,
    elapsedLabel: elapsedLabel || '',
  }
}

export function paidOutDisplayTitle(item: ActivityItem): string {
  const zar =
    (typeof item.amount?.value === 'number' && item.amount.value > 0
      ? Math.abs(item.amount.value)
      : null) ??
    parseDeskMoneyToken(item.deskLedgerRows?.find((row) => /^paid$/i.test(row.label))?.value)
  if (zar != null && zar > 0) return `${formatDeskMajorZar(zar)} paid out.`
  return displayDeskPaidTitle(item.title)
}

function displayDeskPaidTitle(title: string | undefined): string {
  const t = String(title || '').trim()
  return t || 'Paid out'
}

/** True for the earliest Paid out in the feed — only that one gets the auto-payout promise. */
export function isFirstPaidOutMessage(
  item: ActivityItem,
  paidOutItems?: ActivityItem[]
): boolean {
  if (!paidOutItems?.length) return true
  const myMs = typeof item.createdAt === 'number' ? item.createdAt : Number.POSITIVE_INFINITY
  for (const other of paidOutItems) {
    if (other.id === item.id) continue
    const otherMs = typeof other.createdAt === 'number' ? other.createdAt : Number.POSITIVE_INFINITY
    if (otherMs < myMs) return false
    if (otherMs === myMs && String(other.id || '') < String(item.id || '')) return false
  }
  return true
}

export function paidOutDisplaySentence(
  item: ActivityItem,
  opts?: { isFirstPaidOut?: boolean }
): string {
  if (opts?.isFirstPaidOut === false) return ''
  const { bankTag, elapsedLabel } = resolvePaidOutFigures(item)
  if (bankTag && elapsedLabel) {
    return `In South Africa, ${bankTag} — ${elapsedLabel} after it arrived. From now on we pay out automatically.`
  }
  if (bankTag) {
    return `In South Africa, ${bankTag}. From now on we pay out automatically.`
  }
  return item.deskSentence || item.body || ''
}

/** Board 52.6 — country flag + bank tag + real elapsed. */
export function PaidOutSentence({
  item,
  isFirstPaidOut = true,
}: {
  item: ActivityItem
  isFirstPaidOut?: boolean
}) {
  if (!isFirstPaidOut) return null
  const { bankTag, elapsedLabel } = resolvePaidOutFigures(item)
  if (!bankTag) {
    const fallback = item.deskSentence || item.body
    return fallback ? <p className={styles.sentence}>{fallback}</p> : null
  }
  return (
    <p className={styles.sentence}>
      In <CountryFlag src={FLAG_ZA} label="South Africa" size={16} /> <strong>South Africa</strong>,{' '}
      <strong>{bankTag}</strong>
      {elapsedLabel ? (
        <>
          {' '}
          — {elapsedLabel} after it arrived
        </>
      ) : null}
      . From now on we pay out automatically.
    </p>
  )
}
