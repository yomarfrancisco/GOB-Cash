'use client'

import { createPortal } from 'react-dom'
import {
  DELIVERY_RISK_COLORS,
  type CycleRiskDriver,
  type CycleRiskModel,
  type DeliveryRiskSplit,
} from '@/lib/vault/cycleRisk'
import styles from './DeliveryRiskSheet.module.css'

const OUTCOMES: Array<{
  key: keyof DeliveryRiskSplit
  label: string
  window: string
  color: string
}> = [
  {
    key: 'early',
    label: 'Early',
    window: 'before 06:00',
    color: DELIVERY_RISK_COLORS.early,
  },
  {
    key: 'onTime',
    label: 'On time',
    window: '06:00–09:00',
    color: DELIVERY_RISK_COLORS.onTime,
  },
  {
    key: 'late',
    label: 'Late',
    window: 'by 12:00',
    color: DELIVERY_RISK_COLORS.late,
  },
  {
    key: 'severe',
    label: 'Severely late',
    window: 'after 12:00',
    color: DELIVERY_RISK_COLORS.severe,
  },
]

function pctLabel(p: number): string {
  return `${Math.round(p * 100)}%`
}

function RiskBar({ risk, tall }: { risk: DeliveryRiskSplit; tall?: boolean }) {
  const parts = OUTCOMES.map((o) => ({
    ...o,
    pct: Math.max(0, Number(risk[o.key]) || 0),
  })).filter((p) => p.pct > 0)
  return (
    <div
      className={[styles.riskBar, tall ? styles.riskBarTall : ''].filter(Boolean).join(' ')}
      aria-hidden
    >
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

export function DeliveryRiskSheet({
  model,
  open,
  onClose,
}: {
  model: CycleRiskModel
  open: boolean
  onClose: () => void
}) {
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
        <RiskBar risk={model.risk} tall />
        <ul className={styles.outcomes}>
          {OUTCOMES.map((o) => (
            <li key={o.key} className={styles.outcomeRow}>
              <span className={styles.outcomeLeft}>
                <span
                  className={styles.outcomeDot}
                  style={{ background: o.color }}
                  aria-hidden
                />
                <span className={styles.outcomeLabel}>
                  {o.label} · {o.window}
                </span>
              </span>
              <span className={styles.outcomePct}>{pctLabel(model.risk[o.key])}</span>
            </li>
          ))}
        </ul>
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
  const parts = OUTCOMES.map((o) => ({
    key: o.key,
    color: o.color,
    pct: Math.max(0, Number(risk[o.key]) || 0),
  })).filter((p) => p.pct > 0)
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
