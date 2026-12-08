'use client'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { CountryFlag, FLAG_ZA } from '@/components/notifications/DeskCorridorFlags'
import {
  getPayoutCelebrationState,
  onPayoutCelebrationChange,
  type PayoutCelebrationState,
} from '@/lib/notifications/payoutCelebration'
import styles from './PayoutCelebrationLayer.module.css'

const BRAND_COLORS = ['#AB9FF2', '#9BDBC1', '#2F9E6B', '#F2C14E', '#C8442F', '#18181B', '#E4E0FB']

type Piece = {
  left: number
  width: number
  height: number
  radius: string
  color: string
  dx: string
  rot: string
  delay: string
}

function buildPieces(seed: string): Piece[] {
  // Deterministic-ish scatter from payout id so remounts don't reshuffle mid-burst.
  let n = 0
  for (let i = 0; i < seed.length; i += 1) n = (n * 31 + seed.charCodeAt(i)) >>> 0
  const rand = () => {
    n = (n * 1664525 + 1013904223) >>> 0
    return n / 0xffffffff
  }
  const pieces: Piece[] = []
  for (let i = 0; i < 42; i += 1) {
    const round = rand() > 0.55
    pieces.push({
      left: Math.round(rand() * 380),
      width: 6 + Math.round(rand() * 4),
      height: 6 + Math.round(rand() * 8),
      radius: round ? '50%' : '2px',
      color: BRAND_COLORS[Math.floor(rand() * BRAND_COLORS.length)]!,
      dx: `${Math.round((rand() - 0.5) * 80)}px`,
      rot: `${Math.round((rand() - 0.5) * 400)}deg`,
      delay: `${(rand() * 0.6).toFixed(2)}s`,
    })
  }
  return pieces
}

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
 * Full-sheet overlay for payout celebrations. Mount inside the desk sheet.
 */
export function PayoutCelebrationLayer() {
  const [snap, setSnap] = useState<PayoutCelebrationState>(() => getPayoutCelebrationState())

  useEffect(() => onPayoutCelebrationChange(() => setSnap(getPayoutCelebrationState())), [])

  const pieces = useMemo(
    () => (snap.active && snap.mode === 'confetti' && snap.payoutId ? buildPieces(snap.payoutId) : []),
    [snap.active, snap.mode, snap.payoutId]
  )

  if (!snap.active || !snap.mode) return null

  if (snap.mode === 'takeover') {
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
              <CountryFlag src={FLAG_ZA} label="South Africa" size={16} />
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

  // Confetti — reduced motion skips the burst (card stamp still runs on the post).
  if (snap.reduced) return null

  return (
    <div className={styles.layer} aria-hidden>
      <div className={styles.confetti}>
        {pieces.map((piece, i) => (
          <span
            key={i}
            className={styles.piece}
            style={
              {
                left: piece.left,
                width: piece.width,
                height: piece.height,
                borderRadius: piece.radius,
                background: piece.color,
                ['--dx' as string]: piece.dx,
                ['--rot' as string]: piece.rot,
                animationDelay: piece.delay,
              } as CSSProperties
            }
          />
        ))}
      </div>
    </div>
  )
}
