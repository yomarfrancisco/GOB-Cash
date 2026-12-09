'use client'

import { useState } from 'react'
import styles from './DeskCorridorFlags.module.css'

export const FLAG_MZ = '/assets/mozambique.png'
export const FLAG_ZA = '/assets/south-africa.png'
export const ICON_USDC = '/assets/usdc.webp'

export function CountryFlag({
  src,
  label,
  size = 16,
}: {
  src: string
  label: string
  size?: number
}) {
  const [broken, setBroken] = useState(false)
  if (broken) {
    return (
      <span
        className={styles.flagFallback}
        title={label}
        style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.45)) }}
      >
        {label}
      </span>
    )
  }
  return (
    <img
      className={styles.flag}
      src={src}
      alt=""
      width={size}
      height={size}
      draggable={false}
      aria-hidden
      title={label}
      style={{ width: size, height: size }}
      onError={() => setBroken(true)}
    />
  )
}

/** Board 52.0 — light corridor under Send MZN: MZ → ZA. */
export function CorridorMzToZa({ className }: { className?: string }) {
  return (
    <div
      className={[styles.corridor, className].filter(Boolean).join(' ')}
      aria-label="Mozambique to South Africa"
    >
      <span className={styles.corridorSide}>
        <CountryFlag src={FLAG_MZ} label="Mozambique" />
        <span className={styles.corridorName}>Mozambique</span>
      </span>
      <span className={styles.corridorArrow} aria-hidden>
        →
      </span>
      <span className={styles.corridorSide}>
        <CountryFlag src={FLAG_ZA} label="South Africa" />
        <span className={styles.corridorName}>South Africa</span>
      </span>
    </div>
  )
}
