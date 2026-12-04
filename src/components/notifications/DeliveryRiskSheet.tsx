'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  displayRiskOutcomes,
  formatRiskPct,
  type CycleRiskDriver,
  type CycleRiskModel,
  type DeliveryRiskSplit,
} from '@/lib/vault/cycleRisk'
import styles from './DeliveryRiskSheet.module.css'

function RiskBar({ risk, tall }: { risk: DeliveryRiskSplit; tall?: boolean }) {
  const parts = displayRiskOutcomes(risk).filter((p) => p.pct > 0)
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

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {open ? <path d="m4 10 4-4 4 4" /> : <path d="m4 6 4 4 4-4" />}
    </svg>
  )
}

function ShieldIcon() {
  return (
    <svg
      width="14"
      height="14"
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
  const [driversOpen, setDriversOpen] = useState(false)
  const outcomes = useMemo(() => displayRiskOutcomes(model.risk), [model.risk])
  const amberDrivers = useMemo(
    () => model.drivers.filter((d) => !d.ok),
    [model.drivers]
  )
  const normalDrivers = useMemo(
    () => model.drivers.filter((d) => d.ok),
    [model.drivers]
  )
  const allClear = amberDrivers.length === 0

  useEffect(() => {
    if (!open) setDriversOpen(false)
  }, [open])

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
          <h2 className={styles.title}>
            Delivery risk
            {model.sampleData ? (
              <span className={styles.sampleTag}>Sample data</span>
            ) : null}
          </h2>
          <span className={styles.level}>{model.levelLabel}</span>
        </div>
        <p className={styles.chance}>Chance that today&apos;s USDC comes back:</p>
        <RiskBar risk={model.risk} tall />
        <ul className={styles.outcomes}>
          {outcomes.map((o) => (
            <li key={o.key} className={styles.outcomeRow}>
              <span className={styles.outcomeLeft}>
                <span
                  className={styles.outcomeDot}
                  style={{ background: o.color }}
                  aria-hidden
                />
                <span className={styles.outcomeLabel}>
                  {o.label}
                  {o.detail ? (
                    <span className={styles.outcomeDetail}> · {o.detail}</span>
                  ) : null}
                </span>
              </span>
              <span className={styles.outcomePct}>{formatRiskPct(o.pct)}</span>
            </li>
          ))}
        </ul>

        {allClear ? (
          <div className={styles.driversBlock}>
            <button
              type="button"
              className={styles.driversToggle}
              aria-expanded={driversOpen}
              onClick={() => setDriversOpen((v) => !v)}
            >
              <span className={styles.driversToggleText}>
                <span className={styles.driversTitleInline}>What drives it</span>
                <span className={styles.driversSub}>
                  · All {model.drivers.length} drivers normal
                </span>
              </span>
              <span className={styles.driversToggleRight}>
                <span className={[styles.chip, styles.chipOk].join(' ')}>All clear</span>
                <Chevron open={driversOpen} />
              </span>
            </button>
            {driversOpen ? (
              <div className={styles.drivers}>
                {model.drivers.map((d) => (
                  <DriverRow key={d.key} driver={d} />
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className={styles.driversBlock}>
            <h3 className={styles.driversTitle}>What&apos;s pushing it up</h3>
            <div className={styles.drivers}>
              {amberDrivers.map((d) => (
                <DriverRow key={d.key} driver={d} />
              ))}
            </div>
            {normalDrivers.length > 0 ? (
              <>
                <button
                  type="button"
                  className={styles.moreNormal}
                  aria-expanded={driversOpen}
                  onClick={() => setDriversOpen((v) => !v)}
                >
                  <span>
                    {normalDrivers.length} more normal
                  </span>
                  <Chevron open={driversOpen} />
                </button>
                {driversOpen ? (
                  <div className={styles.drivers}>
                    {normalDrivers.map((d) => (
                      <DriverRow key={d.key} driver={d} />
                    ))}
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        )}

        <p className={styles.bufferLine}>
          <span className={styles.bufferIcon}>
            <ShieldIcon />
          </span>
          If something is lost, a first-loss buffer covers the first{' '}
          {formatBufferAmount(model.buffer.amount)}.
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
