'use client'

import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import {
  displayRiskOutcomes,
  formatRiskPct,
  type CycleRiskDriver,
  type CycleRiskModel,
  type DeliveryRiskSplit,
} from '@/lib/vault/cycleRisk'
import styles from './DeliveryRiskSheet.module.css'

function RiskBar({ risk }: { risk: DeliveryRiskSplit }) {
  const parts = displayRiskOutcomes(risk).filter((p) => p.pct > 0)
  return (
    <div className={styles.riskBar} aria-hidden>
      {parts.map((p) => (
        <span
          key={p.key}
          className={styles.riskSeg}
          style={{ flexGrow: p.pct, background: p.color }}
        />
      ))}
    </div>
  )
}

function DriverRow({ driver }: { driver: CycleRiskDriver }) {
  return (
    <div className={styles.driverRow}>
      <div className={styles.driverText}>
        <div className={styles.driverName}>{driver.name}</div>
        <div className={styles.driverDesc}>{driver.description}</div>
      </div>
      <span
        className={[
          styles.chip,
          driver.ok ? styles.chipOk : styles.chipWarn,
        ].join(' ')}
      >
        {driver.status}
      </span>
    </div>
  )
}

function ShieldIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M8 1.5 13 3.5v4.2c0 3.1-2.1 5.5-5 6.3-2.9-.8-5-3.2-5-6.3V3.5L8 1.5Z" />
    </svg>
  )
}

function formatBufferAmount(amount: number): string {
  const n = Math.max(0, Math.round(Number(amount) || 0))
  return `$${n.toLocaleString('en-US').replace(/,/g, ' ')}`
}

export function DeliveryRiskSheet({
  model,
  open,
  onClose,
}: {
  model: CycleRiskModel
  open: boolean
  onClose: () => void
}) {
  const outcomes = useMemo(() => displayRiskOutcomes(model.risk), [model.risk])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div className={styles.scrim} role="presentation" onClick={onClose}>
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label="Delivery risk"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.handle} aria-hidden />

        <div className={styles.head}>
          <h2 className={styles.title}>Delivery risk</h2>
          <span className={styles.level}>{model.levelLabel}</span>
        </div>

        <p className={styles.chance}>Chance that today&apos;s USDC comes back:</p>
        <RiskBar risk={model.risk} />

        <ul className={styles.outcomes}>
          {outcomes.map((o) => (
            <li key={o.key} className={styles.outcomeRow}>
              <span className={styles.outcomeLeft}>
                <span
                  className={styles.outcomeDot}
                  style={{ background: o.color }}
                  aria-hidden
                />
                <span className={styles.outcomeCopy}>
                  <span className={styles.outcomeLabel}>{o.label}</span>
                  <span className={styles.outcomeWindow}>{o.window}</span>
                </span>
              </span>
              <span className={styles.outcomePct}>{formatRiskPct(o.pct)}</span>
            </li>
          ))}
        </ul>

        <div className={styles.bufferBox} role="note">
          <span className={styles.bufferIcon}>
            <ShieldIcon />
          </span>
          <p className={styles.bufferText}>
            First-loss buffer covers the first{' '}
            <span className={styles.bufferStrong}>
              {formatBufferAmount(model.buffer.amount)}
            </span>{' '}
            of any loss.
          </p>
        </div>

        <h3 className={styles.driversTitle}>What drives it</h3>
        <div className={styles.drivers}>
          {model.drivers.map((d) => (
            <DriverRow key={d.key} driver={d} />
          ))}
        </div>

        <p className={styles.foot}>
          Higher risk raises the daily return. Your agent sees the full detail.
        </p>
      </div>
    </div>,
    document.body
  )
}

export function DeliveryRiskMiniBar({ risk }: { risk: DeliveryRiskSplit }) {
  const parts = displayRiskOutcomes(risk).filter((p) => p.pct > 0)
  return (
    <span className={styles.miniBar} aria-hidden>
      {parts.map((p) => (
        <span
          key={p.key}
          className={styles.miniSeg}
          style={{ flexGrow: p.pct, background: p.color }}
        />
      ))}
    </span>
  )
}
