'use client'

import { useEffect, useState } from 'react'
import { CountryFlag, FLAG_ZA } from '@/components/notifications/DeskCorridorFlags'
import {
  getPayoutCelebrationState,
  onPayoutCelebrationChange,
  type PayoutCelebrationState,
} from '@/lib/notifications/payoutCelebration'
import styles from './PayoutCelebrationLayer.module.css'

function TickSvg({ size = 44, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        className={className}
        d="M5 12l5 5 9-10"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * Full-sheet white paid-out takeover. Mount inside the desk sheet.
 */
export function PayoutCelebrationLayer() {
  const [snap, setSnap] = useState<PayoutCelebrationState>(() => getPayoutCelebrationState())

  useEffect(() => onPayoutCelebrationChange(() => setSnap(getPayoutCelebrationState())), [])

  if (!snap.active || snap.mode !== 'takeover') return null

  const mask = snap.accountMask ? ` ${snap.accountMask}` : ''
  return (
    <div className={styles.layer} aria-live="polite" aria-label="Paid out">
      <div
        className={[styles.takeover, snap.reduced ? styles.takeoverReduced : ''].filter(Boolean).join(' ')}
      >
        <div className={styles.halo}>
          <div className={styles.circle}>
            <span style={{ color: '#fff', display: 'flex' }}>
              <TickSvg className={styles.tickPath} />
            </span>
          </div>
        </div>
        <div className={styles.copy}>
          <p className={styles.headline}>Paid out</p>
          <p className={styles.detail}>
            <span>{snap.amountLabel}</span>
            <span className={styles.dot} aria-hidden>
              ·
            </span>
            <CountryFlag src={FLAG_ZA} label="South Africa" size={20} />
            <span>
              {snap.bankShort}
              {mask}
            </span>
            {snap.elapsedLabel ? (
              <>
                <span className={styles.dot} aria-hidden>
                  ·
                </span>
                <span>{snap.elapsedLabel}</span>
              </>
            ) : null}
          </p>
        </div>
      </div>
    </div>
  )
}
