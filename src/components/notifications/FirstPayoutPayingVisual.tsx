'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { ActivityItem } from '@/store/activity'
import { formatDeskMajorZar, parseDeskMoneyToken } from '@/lib/desk/deskMoneyFormat'
import { bankTileForBankName } from '@/lib/activity/bankTiles'
import {
  formatSentClock,
  prefersReducedMotion,
  shortBankLabel,
} from '@/lib/notifications/mznReceivedRowStates'
import {
  isFirstPayoutRoutingDone,
  markFirstPayoutRoutingDone,
  markFirstPayoutRoutingStarted,
} from '@/lib/notifications/firstPayoutRoutingGate'
import {
  holdPayoutSequence,
  isPayoutCelebrationActive,
  markPayoutCelebrationFinished,
  releasePayoutSequenceHold,
  startPayoutCelebration,
} from '@/lib/notifications/payoutCelebration'
import { paidOutCelebrationCopy } from '@/components/notifications/PaidOutStackVisual'
import { getFirebaseAuth } from '@/lib/firebase'
import styles from './FirstPayoutPayingVisual.module.css'

const MOZA_TILE = '/assets/banks/bank-moza.png'
const INSTRUCT_MS = 2_200
const WAIT_PROOF_MS = 3_200

type PayingPhase = 'instructing' | 'waiting_proof' | 'done'

function payoutBankName(item: ActivityItem): string {
  const tag = String(item.payoutBankTag || '').trim()
  if (tag) return tag.split(/\s+/)[0] || tag
  const to = item.deskLedgerRows?.find((row) => /^to$/i.test(row.label))?.value?.trim()
  if (to) return to.split(/\s+/)[0] || to
  return 'FNB'
}

function payoutMask(item: ActivityItem): string {
  const tag = String(item.payoutBankTag || '').trim()
  const m = tag.match(/··\d{2,4}|\*{2,}\d{2,4}/)
  if (m) return m[0].replace(/\*/g, '·')
  const to = item.deskLedgerRows?.find((row) => /^to$/i.test(row.label))?.value || ''
  const m2 = String(to).match(/··\d{2,4}/)
  return m2 ? m2[0] : ''
}

/**
 * Board 52.5 — SA Bank Liaison Paying row before paid-out.
 * Runs once; marks gate done so the same post can settle into 52.6.
 */
export function FirstPayoutPayingVisual({
  item,
  gateId,
}: {
  item: ActivityItem
  /** liquid_now ask id used by the hold gate (preferred). */
  gateId?: string
}) {
  const key = gateId || item.id
  const settledOnMount = useRef(isFirstPayoutRoutingDone(key))
  const amountZar =
    (typeof item.amount?.value === 'number' && item.amount.value > 0
      ? Math.abs(item.amount.value)
      : 0) || 0
  const bankName = payoutBankName(item)
  const bankTile = useMemo(() => bankTileForBankName(bankName), [bankName])
  const bankShort = shortBankLabel(bankName)

  const [phase, setPhase] = useState<PayingPhase>(() =>
    settledOnMount.current ? 'done' : 'instructing'
  )
  const [sentAtMs] = useState(() => Date.now())
  const [nowMs, setNowMs] = useState(() => Date.now())
  const timersRef = useRef<number[]>([])

  useEffect(() => {
    if (phase === 'done') return
    const id = window.setInterval(() => setNowMs(Date.now()), 200)
    return () => window.clearInterval(id)
  }, [phase])

  useEffect(() => {
    if (settledOnMount.current) {
      markFirstPayoutRoutingDone(key)
      return
    }
    markFirstPayoutRoutingStarted(key)
    holdPayoutSequence()
    const reduced = prefersReducedMotion()
    const clear = () => {
      for (const id of timersRef.current) window.clearTimeout(id)
      timersRef.current = []
    }
    clear()
    const instructWait = reduced ? 200 : INSTRUCT_MS
    const proofWait = reduced ? 300 : WAIT_PROOF_MS
    timersRef.current.push(
      window.setTimeout(() => setPhase('waiting_proof'), instructWait)
    )
    timersRef.current.push(
      window.setTimeout(() => {
        setPhase('done')
        markFirstPayoutRoutingDone(key)
        const copy = paidOutCelebrationCopy(item)
        const mznPipe = item.deskPipes?.find((p) => p.tone === 'mzn' || p.id === 'mzn')
        const residualMzn =
          typeof item.mznResidual === 'number'
            ? item.mznResidual
            : parseDeskMoneyToken(mznPipe?.title) ?? 0
        // First desk-cap slice of a larger fund → white takeover (not confetti).
        const largeFundInstantSlice =
          item.routingAction === 'payout_confirmed' && residualMzn > 0.005
        const started = startPayoutCelebration({
          payoutId: item.id,
          amountLabel: copy.amountLabel,
          bankShort: copy.bankShort,
          accountMask: copy.accountMask || payoutMask(item),
          elapsedLabel: copy.elapsedLabel,
          uid: getFirebaseAuth().currentUser?.uid ?? null,
          largeFundInstantSlice,
        })
        if (!started) {
          markPayoutCelebrationFinished(item.id)
          releasePayoutSequenceHold()
        }
      }, instructWait + proofWait)
    )
    return () => {
      clear()
      // Desk closed mid-Paying — drop the hold unless celebration already owns it.
      if (!isPayoutCelebrationActive()) releasePayoutSequenceHold()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  if (!(amountZar > 0) || phase === 'done') return null

  const elapsed = nowMs - sentAtMs
  const progressPct =
    phase === 'instructing'
      ? Math.min(42, 12 + (elapsed / INSTRUCT_MS) * 30)
      : Math.min(92, 42 + ((elapsed - INSTRUCT_MS) / WAIT_PROOF_MS) * 50)

  const phaseLine =
    phase === 'instructing'
      ? `Sent ${formatSentClock(sentAtMs)} · instructing ${bankShort}…`
      : `Sent ${formatSentClock(sentAtMs)} · waiting for ${bankShort} proof`

  return (
    <div className={styles.root} aria-label="Paying out">
      <section className={styles.box}>
        <ul className={styles.list}>
          <li className={styles.row}>
            <span className={styles.iconTransit} aria-hidden>
              <svg viewBox="0 0 18 18" width="18" height="18">
                <circle
                  cx="9"
                  cy="9"
                  r="6.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M9 5.5 V9.2 L11.6 11"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <div className={styles.body}>
              <div className={styles.top}>
                <span className={styles.when}>Now</span>
                <span className={styles.amt}>
                  {`R${String(Math.round(amountZar)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}`}
                </span>
              </div>
              <div className={styles.meta}>
                <div className={styles.route} aria-label="Bank route">
                  <img
                    className={styles.tile}
                    src={MOZA_TILE}
                    alt=""
                    width={22}
                    height={22}
                    draggable={false}
                  />
                  <span className={styles.chevron} aria-hidden>
                    ›
                  </span>
                  {bankTile ? (
                    <img
                      className={[styles.tile, styles.tilePulse].join(' ')}
                      src={bankTile.src}
                      alt=""
                      width={22}
                      height={22}
                      draggable={false}
                    />
                  ) : (
                    <span className={styles.tilePlaceholder}>{bankShort.slice(0, 1)}</span>
                  )}
                </div>
                <span className={styles.statusRouting}>In transit</span>
              </div>
              <div className={styles.transitBlock}>
                <div className={styles.progressTrack} aria-hidden>
                  <div className={styles.progressFill} style={{ width: `${progressPct}%` }} />
                </div>
                <p className={styles.transitNote}>{phaseLine}</p>
              </div>
            </div>
          </li>
        </ul>
      </section>
    </div>
  )
}

export function payingDisplayTitle(item: ActivityItem): string {
  const zar =
    typeof item.amount?.value === 'number' && item.amount.value > 0
      ? Math.abs(item.amount.value)
      : 0
  if (zar > 0) return `Paying ${formatDeskMajorZar(zar)}…`
  return 'Paying…'
}

export function payingDisplayBankTag(item: ActivityItem): string {
  const name = shortBankLabel(payoutBankName(item))
  const mask = payoutMask(item)
  return mask ? `${name} ${mask}` : name
}
