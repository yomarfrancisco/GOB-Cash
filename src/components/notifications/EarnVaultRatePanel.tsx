'use client'

import { useEffect, useMemo, useState } from 'react'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { getFirebaseApp } from '@/lib/firebase'
import {
  apyEquivalentPct,
  buildRatePanelModel,
  earnOnBase,
  formatApproxUsd,
  formatEstimateBaseLabel,
  formatOpenedFooter,
  formatRatePct,
  formatTodayCountdown,
  type RatePanelHistoryDay,
  type RatePanelModel,
} from '@/lib/vault/ratePanel'
import { useVaultStore } from '@/store/vault'
import styles from './EarnVaultRatePanel.module.css'

type Tab = 'today' | '30d'

type MetricsCycle = {
  cycleDay?: string
  status?: string
  atMs?: number
  cycleReturnPct?: number
  id?: string
}

function mapHistory(raw: unknown): {
  history: RatePanelHistoryDay[]
  deskCycles: MetricsCycle[]
} {
  const obj = (raw || {}) as {
    rateSnapshots?: MetricsCycle[]
    recentCycles?: MetricsCycle[]
    opportunity?: { cycleDay?: string; status?: string; atMs?: number; cycleReturnPct?: number }
  }
  const snaps = Array.isArray(obj.rateSnapshots) ? obj.rateSnapshots : []
  const recent = Array.isArray(obj.recentCycles) ? obj.recentCycles : []
  const history: RatePanelHistoryDay[] = []
  for (const s of snaps) {
    const pct = Number(s.cycleReturnPct)
    if (!Number.isFinite(pct) || pct <= 0) continue
    const cycleDay = String(s.cycleDay || s.id || '')
    if (!cycleDay) continue
    history.push({
      cycleDay,
      atMs: Number(s.atMs) || 0,
      cycleReturnPct: pct,
    })
  }
  // Prefer newest-first unique cycle days, max 30.
  const seen = new Set<string>()
  const deduped: RatePanelHistoryDay[] = []
  for (const h of history.sort((a, b) => b.atMs - a.atMs)) {
    if (seen.has(h.cycleDay)) continue
    seen.add(h.cycleDay)
    deduped.push(h)
    if (deduped.length >= 30) break
  }
  const deskCycles: MetricsCycle[] = [
    ...recent,
    ...(obj.opportunity ? [obj.opportunity] : []),
  ]
  return { history: deduped, deskCycles }
}

function TodayChart({ model, delayed }: { model: RatePanelModel; delayed: boolean }) {
  const w = 320
  const h = 88
  const padX = 4
  const padY = 10
  const innerW = w - padX * 2
  const innerH = h - padY * 2
  const rates = model.stepPoints.map((p) => p.ratePct)
  const minR = Math.min(...rates, model.dailyReturnPct) - 0.15
  const maxR = Math.max(...rates, model.dailyReturnPct) + 0.15
  const spanR = Math.max(0.2, maxR - minR)
  const xAt = (t: number) => padX + t * innerW
  const yAt = (rate: number) => padY + (1 - (rate - minR) / spanR) * innerH
  const nowT = model.nowProgress
  const pts = model.stepPoints
  const pathFor = (fromT: number, toT: number) => {
    const seg = pts.filter((p) => p.t >= fromT - 1e-6 && p.t <= toT + 1e-6)
    if (seg.length < 2) {
      const a = pts[0]
      const b = pts[pts.length - 1]
      if (!a || !b) return ''
      return `M ${xAt(fromT)} ${yAt(a.ratePct)} L ${xAt(toT)} ${yAt(b.ratePct)}`
    }
    let d = `M ${xAt(Math.max(seg[0].t, fromT))} ${yAt(seg[0].ratePct)}`
    for (let i = 1; i < seg.length; i++) {
      const prev = seg[i - 1]
      const cur = seg[i]
      d += ` L ${xAt(cur.t)} ${yAt(prev.ratePct)} L ${xAt(cur.t)} ${yAt(cur.ratePct)}`
    }
    return d
  }

  const pastEnd = Math.max(pts[0]?.t ?? 0, Math.min(nowT, 1))
  const pastPath = pathFor(0, pastEnd)
  const futurePath = pathFor(pastEnd, 1)
  const nowRate = model.dailyReturnPct
  const nowX = xAt(nowT)
  const nowY = yAt(nowRate)
  const fillPath =
    pastPath &&
    `${pastPath} L ${nowX} ${padY + innerH} L ${xAt(0)} ${padY + innerH} Z`

  const strokeNow = delayed ? '#9A5B0C' : '#AB9FF2'
  const pastStroke = '#18181B'
  const futureStroke = '#C4C4C8'
  const markers = model.axisMarkers || []

  return (
    <>
      <svg className={styles.chart} viewBox={`0 0 ${w} ${h}`} role="img" aria-hidden>
        {fillPath ? (
          <path d={fillPath} fill="rgba(171, 159, 242, 0.22)" stroke="none" />
        ) : null}
        {pastPath ? (
          <path
            d={pastPath}
            fill="none"
            stroke={pastStroke}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}
        {futurePath ? (
          <path
            d={futurePath}
            fill="none"
            stroke={futureStroke}
            strokeWidth="2"
            strokeDasharray="4 4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}
        {markers.map((m) => (
          <line
            key={`${m.kind}-${m.label}`}
            x1={xAt(m.t)}
            x2={xAt(m.t)}
            y1={padY}
            y2={padY + innerH}
            stroke="#C4C4C8"
            strokeWidth="1"
            strokeDasharray="2 3"
            opacity="0.9"
          />
        ))}
        {delayed ? (
          <line
            x1={nowX}
            x2={nowX}
            y1={padY}
            y2={padY + innerH}
            stroke="#9A5B0C"
            strokeWidth="1.25"
            strokeDasharray="3 3"
            opacity="0.7"
          />
        ) : null}
        <circle cx={nowX} cy={nowY} r="5" fill={strokeNow} />
      </svg>
      <div className={styles.axisTrack} aria-hidden>
        {markers.map((m) => (
          <span
            key={`label-${m.kind}-${m.label}`}
            className={styles.axisMark}
            style={{ left: `${(padX + m.t * innerW) / w * 100}%` }}
          >
            {m.label}
          </span>
        ))}
      </div>
    </>
  )
}

function Days30Chart({ model }: { model: RatePanelModel }) {
  const days = [...model.history].sort((a, b) => a.atMs - b.atMs)
  if (days.length < 2) return null
  const w = 320
  const h = 88
  const padX = 8
  const padY = 12
  const innerW = w - padX * 2
  const innerH = h - padY * 2
  const rates = days.map((d) => d.cycleReturnPct)
  const minR = Math.min(...rates) - 0.1
  const maxR = Math.max(...rates) + 0.1
  const spanR = Math.max(0.2, maxR - minR)
  const avg = rates.reduce((a, b) => a + b, 0) / rates.length
  const xAt = (i: number) => padX + (i / Math.max(1, days.length - 1)) * innerW
  const yAt = (rate: number) => padY + (1 - (rate - minR) / spanR) * innerH
  let line = `M ${xAt(0)} ${yAt(days[0].cycleReturnPct)}`
  for (let i = 1; i < days.length; i++) {
    line += ` L ${xAt(i)} ${yAt(days[i].cycleReturnPct)}`
  }
  const area = `${line} L ${xAt(days.length - 1)} ${padY + innerH} L ${xAt(0)} ${padY + innerH} Z`
  const avgY = yAt(avg)
  const first = days[0]
  const mid = days[Math.floor(days.length / 2)]
  const last = days[days.length - 1]
  const labelFor = (atMs: number, fallback: string) => {
    if (!atMs) return fallback
    const sast = new Date(atMs + 2 * 3600_000)
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    return `${sast.getUTCDate()} ${months[sast.getUTCMonth()]}`
  }

  return (
    <>
      <svg className={styles.chart} viewBox={`0 0 ${w} ${h}`} role="img" aria-hidden>
        <path d={area} fill="rgba(171, 159, 242, 0.18)" stroke="none" />
        <line
          x1={padX}
          x2={padX + innerW}
          y1={avgY}
          y2={avgY}
          stroke="#C4C4C8"
          strokeWidth="1.25"
          strokeDasharray="4 4"
        />
        <path
          d={line}
          fill="none"
          stroke="#18181B"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle
          cx={xAt(days.length - 1)}
          cy={yAt(last.cycleReturnPct)}
          r="5"
          fill="#AB9FF2"
        />
      </svg>
      <div className={styles.axisRow} aria-hidden>
        <span>{labelFor(first.atMs, first.cycleDay)}</span>
        <span>{labelFor(mid.atMs, mid.cycleDay)}</span>
        <span>Today</span>
      </div>
    </>
  )
}

export function EarnVaultRatePanel() {
  const position = useVaultStore((s) => s.position)
  const [tab, setTab] = useState<Tab>('today')
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [history, setHistory] = useState<RatePanelHistoryDay[]>([])
  const [deskCycles, setDeskCycles] = useState<MetricsCycle[]>([])

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const fn = httpsCallable(
          getFunctions(getFirebaseApp(), 'us-central1'),
          'vault_capitalMetrics'
        )
        const res = await fn({})
        if (cancelled) return
        const mapped = mapHistory(res.data)
        setHistory(mapped.history)
        setDeskCycles(mapped.deskCycles)
      } catch {
        // Hide history-dependent rows when metrics aren't available.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const model = useMemo(
    () => buildRatePanelModel({ position, nowMs, history, deskCycles }),
    [position, nowMs, history, deskCycles]
  )

  const countdown = formatTodayCountdown(model, nowMs)
  const baseLabel = formatEstimateBaseLabel(model.estimateBaseUsdc, model.usingMinBaseline)
  const earn24 = earnOnBase(model.estimateBaseUsdc, model.dailyReturnPct)
  const earn30 =
    model.total30dPct != null
      ? earnOnBase(model.estimateBaseUsdc, model.total30dPct)
      : null
  const apy = apyEquivalentPct(model.dailyReturnPct)

  return (
    <div className={styles.wrap}>
      <section className={styles.panel} aria-label="Vault rate">
        <div className={styles.panelTop}>
          <div className={styles.tabs} role="tablist" aria-label="Rate range">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'today'}
              className={[styles.tab, tab === 'today' ? styles.tabActive : ''].filter(Boolean).join(' ')}
              onClick={() => setTab('today')}
            >
              Today
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === '30d'}
              className={[styles.tab, tab === '30d' ? styles.tabActive : ''].filter(Boolean).join(' ')}
              onClick={() => setTab('30d')}
            >
              30 days
            </button>
          </div>
          <div
            className={[styles.pill, model.delayed ? styles.pillLate : styles.pillOk].join(' ')}
            role="status"
          >
            <span className={styles.pillDot} aria-hidden />
            {model.delayed ? 'Delayed' : 'On time'}
          </div>
        </div>

        {tab === 'today' ? (
          <>
            <div className={styles.statBlock}>
              <p className={styles.statLabel}>Daily return</p>
              <p className={styles.statValue}>{formatRatePct(model.dailyReturnPct)}</p>
              {model.delayed ? (
                <p className={styles.lateLine}>
                  Up from {formatRatePct(model.onTimeRatePct)}. Deliveries are running late.
                </p>
              ) : null}
            </div>
            <TodayChart model={model} delayed={model.delayed} />
            <div className={styles.chartFoot}>
              <span>{formatOpenedFooter(model.openedRatePct, nowMs)}</span>
              {countdown ? (
                <span>
                  {countdown.text}
                  <span className={styles.chartFootStrong}>{countdown.strong}</span>
                </span>
              ) : (
                <span />
              )}
            </div>
          </>
        ) : (
          <>
            <div className={styles.statBlock}>
              <p className={styles.statLabel}>Last 30 days</p>
              <p className={styles.statValue}>
                {model.total30dPct != null ? formatRatePct(model.total30dPct) : '—'}
              </p>
            </div>
            <Days30Chart model={model} />
            <div className={styles.chartFoot}>
              <span>
                {model.bestDayPct != null ? `Best day ${formatRatePct(model.bestDayPct)}` : ''}
              </span>
              <span>
                {model.lowestDayPct != null ? `Lowest ${formatRatePct(model.lowestDayPct)}` : ''}
              </span>
            </div>
          </>
        )}
      </section>

      <section className={styles.details} aria-label="Vault details">
        <h2 className={styles.detailsTitle}>Details</h2>
        <div className={styles.row}>
          <span className={styles.rowLabel}>
            {tab === 'today' ? 'Daily return' : '30-day return'}
          </span>
          <span className={styles.rowValue}>
            {tab === 'today'
              ? formatRatePct(model.dailyReturnPct)
              : model.total30dPct != null
                ? formatRatePct(model.total30dPct)
                : '—'}
          </span>
        </div>
        <div className={styles.row}>
          <span className={styles.rowLabel}>Matures</span>
          <span className={styles.rowValue}>
            <span className={styles.maturesValue}>
              <span className={styles.maturesBar} aria-hidden>
                <span
                  className={[
                    styles.maturesBarFill,
                    model.maturesDelayed ? styles.maturesBarFillLate : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{ width: `${Math.max(0, Math.min(100, model.maturesBarPct))}%` }}
                />
              </span>
              {model.maturesLabel}
            </span>
          </span>
        </div>
        {tab === 'today' || earn30 != null ? (
          <div className={styles.row}>
            <span className={styles.rowLabel}>
              {tab === 'today' ? `${baseLabel} · 24 h` : `${baseLabel} · 30 days`}
            </span>
            <span className={styles.rowValue}>
              {tab === 'today' ? formatApproxUsd(earn24) : formatApproxUsd(earn30!)}
            </span>
          </div>
        ) : null}
        <div className={styles.row}>
          <span className={styles.rowLabel}>APY equivalent</span>
          <span className={styles.rowValue}>≈ {formatNotePct(apy)}</span>
        </div>
      </section>
    </div>
  )
}

function formatNotePct(pct: number): string {
  const n = Math.round(pct * 10) / 10
  return Number.isInteger(n) ? `${n}%` : `${n.toFixed(1)}%`
}
