'use client'

import { useEffect, useMemo, useState } from 'react'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { getFirebaseApp } from '@/lib/firebase'
import {
  buildRatePanelModel,
  earnOnBase,
  formatApproxUsd,
  formatApproxZar,
  formatEstimateBaseLabel,
  formatEstimateBaseLabelZar,
  formatRatePct,
  smoothHistoryFor30dChart,
  type RatePanelModel,
} from '@/lib/vault/ratePanel'
import { useFxRates } from '@/lib/exchangeRates/useFxRates'
import { usdToZar } from '@/lib/mznZar'
import { usePhantomSaLocale } from '@/lib/vault/phantomSaLocale'
import {
  CYCLE_TARGET_HOURS,
  formatCycleDuration,
  type CycleRiskModel,
} from '@/lib/vault/cycleRisk'
import { useCycleRisk } from '@/hooks/useCycleRisk'
import { useVaultStore } from '@/store/vault'
import { DeliveryRiskMiniBar } from './DeliveryRiskSheet'
import styles from './EarnVaultRatePanel.module.css'

type Tab = 'today' | '30d' | 'cycle'

type MetricsCycle = {
  cycleDay?: string
  status?: string
  atMs?: number
  cycleReturnPct?: number
  id?: string
}

type RawHistoryDay = {
  cycleDay: string
  atMs: number
  cycleReturnPct: number
}

function mapHistory(raw: unknown): {
  history: RawHistoryDay[]
  deskCycles: MetricsCycle[]
} {
  const obj = (raw || {}) as {
    rateSnapshots?: MetricsCycle[]
    recentCycles?: MetricsCycle[]
    opportunity?: { cycleDay?: string; status?: string; atMs?: number; cycleReturnPct?: number }
  }
  const snaps = Array.isArray(obj.rateSnapshots) ? obj.rateSnapshots : []
  const recent = Array.isArray(obj.recentCycles) ? obj.recentCycles : []
  const history: RawHistoryDay[] = []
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
  const seen = new Set<string>()
  const deduped: RawHistoryDay[] = []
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
  const h = 136
  const padX = 4
  const padY = 10
  const innerW = w - padX * 2
  const innerH = h - padY * 2
  const rates = model.stepPoints.map((p) => p.ratePct)
  const uses = model.stepPoints.map((p) => p.usePct)
  const minR = Math.min(...rates, model.dailyReturnPct) - 0.15
  const maxR = Math.max(...rates, model.dailyReturnPct) + 0.15
  const spanR = Math.max(0.2, maxR - minR)
  const minU = Math.min(...uses, model.vaultInUsePct, 10)
  const maxU = Math.max(...uses, model.vaultInUsePct, 90)
  const spanU = Math.max(20, maxU - minU)
  const xAt = (t: number) => padX + t * innerW
  const yRate = (rate: number) => padY + (1 - (rate - minR) / spanR) * innerH
  const yUse = (usePct: number) => padY + (1 - (usePct - minU) / spanU) * innerH
  const nowT = 0.5
  const pts = model.stepPoints
  const pathFor = (
    fromT: number,
    toT: number,
    valueOf: (p: (typeof pts)[number]) => number,
    yAt: (v: number) => number
  ) => {
    const seg = pts.filter((p) => p.t >= fromT - 1e-6 && p.t <= toT + 1e-6)
    if (seg.length < 2) {
      const a = pts[0]
      const b = pts[pts.length - 1]
      if (!a || !b) return ''
      return `M ${xAt(fromT)} ${yAt(valueOf(a))} L ${xAt(toT)} ${yAt(valueOf(b))}`
    }
    let d = `M ${xAt(Math.max(seg[0].t, fromT))} ${yAt(valueOf(seg[0]))}`
    for (let i = 1; i < seg.length; i++) {
      const prev = seg[i - 1]
      const cur = seg[i]
      d += ` L ${xAt(cur.t)} ${yAt(valueOf(prev))} L ${xAt(cur.t)} ${yAt(valueOf(cur))}`
    }
    return d
  }

  const pastEnd = Math.max(pts[0]?.t ?? 0, Math.min(nowT, 1))
  const pastRatePath = pathFor(0, pastEnd, (p) => p.ratePct, yRate)
  const futureRatePath = pathFor(pastEnd, 1, (p) => p.ratePct, yRate)
  const pastUsePath = pathFor(0, pastEnd, (p) => p.usePct, yUse)
  const futureUsePath = pathFor(pastEnd, 1, (p) => p.usePct, yUse)
  const nowRate = model.dailyReturnPct
  const nowX = xAt(nowT)
  const nowY = yRate(nowRate)
  const baseY = padY + innerH
  // Darker vault-use shade sits under the rate shade.
  const usePastFill =
    pastUsePath && `${pastUsePath} L ${nowX} ${baseY} L ${xAt(0)} ${baseY} Z`
  const useForecastFill =
    futureUsePath && `${futureUsePath} L ${xAt(1)} ${baseY} L ${nowX} ${baseY} Z`
  const ratePastFill =
    pastRatePath && `${pastRatePath} L ${nowX} ${baseY} L ${xAt(0)} ${baseY} Z`

  const strokeNow = delayed ? '#9A5B0C' : '#AB9FF2'
  const pastStroke = '#18181B'
  const futureStroke = '#C4C4C8'
  const markers = model.axisMarkers || []

  return (
    <div className={styles.chartStage}>
      <div className={styles.chartPlot}>
        <svg
          className={styles.chart}
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="none"
          role="img"
          aria-hidden
        >
          {usePastFill ? (
            <path d={usePastFill} fill="rgba(24, 24, 27, 0.16)" stroke="none" />
          ) : null}
          {useForecastFill ? (
            <path d={useForecastFill} fill="rgba(24, 24, 27, 0.09)" stroke="none" />
          ) : null}
          {ratePastFill ? (
            <path d={ratePastFill} fill="rgba(171, 159, 242, 0.28)" stroke="none" />
          ) : null}
          {pastRatePath ? (
            <path
              d={pastRatePath}
              fill="none"
              stroke={pastStroke}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}
          {futureRatePath ? (
            <path
              d={futureRatePath}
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
          <line
            x1={nowX}
            x2={nowX}
            y1={padY}
            y2={padY + innerH}
            stroke={delayed ? '#9A5B0C' : '#AB9FF2'}
            strokeWidth="1.25"
            strokeDasharray="3 3"
            opacity="0.75"
          />
          <circle cx={nowX} cy={nowY} r="5" fill={strokeNow} />
        </svg>
      </div>
      <div className={styles.axisRow} aria-hidden>
        <span>{model.axisLabels.start}</span>
        <span className={styles.axisNow}>{model.axisLabels.mid}</span>
        <span>{model.axisLabels.end}</span>
      </div>
    </div>
  )
}

function RateVaultLegend({
  vaultUseText,
  vaultUseStrong,
}: {
  vaultUseText: string
  vaultUseStrong: string
}) {
  return (
    <div className={styles.chartLegend} aria-hidden>
      <span className={styles.legendRate}>
        <span className={styles.legendRateLine} />
        Rate
      </span>
      <span className={styles.legendForecast}>
        <span className={styles.legendForecastSwatch} />
        {vaultUseText}{' '}
        <span className={styles.legendUsePct}>{vaultUseStrong}</span>
      </span>
    </div>
  )
}

function Days30Chart({ model }: { model: RatePanelModel }) {
  const days = smoothHistoryFor30dChart(
    [...model.history].sort((a, b) => a.atMs - b.atMs)
  )
  if (days.length < 2) return null
  const w = 320
  const h = 136
  const padX = 8
  const padY = 12
  const innerW = w - padX * 2
  const innerH = h - padY * 2
  const rates = days.map((d) => d.cycleReturnPct)
  const uses = days.map((d) => d.usePct)
  const minR = Math.min(...rates) - 0.08
  const maxR = Math.max(...rates) + 0.08
  const spanR = Math.max(0.16, maxR - minR)
  const minU = Math.min(...uses)
  const maxU = Math.max(...uses)
  const spanU = Math.max(1, maxU - minU)
  const xAt = (i: number) => padX + (i / Math.max(1, days.length - 1)) * innerW
  const yRate = (rate: number) => padY + (1 - (rate - minR) / spanR) * innerH
  // Same rate axis: map use into [minR, rate) so the grey area stays under the line.
  const yUseAt = (i: number) => {
    const rate = days[i].cycleReturnPct
    const t = Math.max(0, Math.min(1, (days[i].usePct - minU) / spanU))
    const headroom = Math.max(0.05, (rate - minR) * 0.28)
    const top = Math.max(minR, rate - headroom)
    return yRate(minR + t * (top - minR) * 0.92)
  }
  let rateLine = `M ${xAt(0)} ${yRate(days[0].cycleReturnPct)}`
  let useLine = `M ${xAt(0)} ${yUseAt(0)}`
  for (let i = 1; i < days.length; i++) {
    rateLine += ` L ${xAt(i)} ${yRate(days[i].cycleReturnPct)}`
    useLine += ` L ${xAt(i)} ${yUseAt(i)}`
  }
  const useArea = `${useLine} L ${xAt(days.length - 1)} ${padY + innerH} L ${xAt(0)} ${padY + innerH} Z`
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
    <div className={styles.chartStage}>
      <div className={styles.chartPlot}>
        <svg
          className={styles.chart}
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="none"
          role="img"
          aria-hidden
        >
          <path d={useArea} fill="rgba(24, 24, 27, 0.14)" stroke="none" />
          <path
            d={rateLine}
            fill="none"
            stroke="#18181B"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle
            cx={xAt(days.length - 1)}
            cy={yRate(last.cycleReturnPct)}
            r="5"
            fill="#AB9FF2"
          />
        </svg>
      </div>
      <div className={styles.axisRow} aria-hidden>
        <span>{labelFor(first.atMs, first.cycleDay)}</span>
        <span>{labelFor(mid.atMs, mid.cycleDay)}</span>
        <span>Today</span>
      </div>
    </div>
  )
}

function CycleChart({ cycle }: { cycle: CycleRiskModel }) {
  const completed = cycle.cycles
  const n = completed.length
  const w = 320
  const h = 136
  const padL = 6
  const padR = 28
  const padY = 10
  const innerW = w - padL - padR
  const innerH = h - padY * 2
  const maxH = Math.max(
    CYCLE_TARGET_HOURS * 1.15,
    ...completed.map((c) => c.hours),
    cycle.live.elapsedHours
  )
  const barCount = n + 1
  const gap = 2
  const barW = Math.max(2.5, (innerW - gap * (barCount - 1)) / barCount)
  const yAt = (hours: number) => padY + innerH - (hours / maxH) * innerH
  const targetY = yAt(CYCLE_TARGET_HOURS)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const labelFor = (date: string, atMs: number) => {
    if (atMs > 0) {
      const sast = new Date(atMs + 2 * 3600_000)
      return `${sast.getUTCDate()} ${months[sast.getUTCMonth()]}`
    }
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
    if (!m) return date
    return `${Number(m[3])} ${months[Number(m[2]) - 1]}`
  }
  const first = completed[0]
  const mid = completed[Math.floor(Math.max(0, n - 1) / 2)]
  const liveX = padL + n * (barW + gap)
  const liveFillH = (cycle.live.elapsedHours / maxH) * innerH
  const liveTrackH = (CYCLE_TARGET_HOURS / maxH) * innerH

  return (
    <div className={styles.chartStage}>
      <div className={styles.chartPlot}>
        <svg
          className={styles.chart}
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="none"
          role="img"
          aria-hidden
        >
          <line
            x1={padL}
            x2={padL + innerW}
            y1={targetY}
            y2={targetY}
            stroke="#C4C4C8"
            strokeWidth="1.25"
            strokeDasharray="4 4"
          />
          <text
            x={w - 4}
            y={targetY + 3}
            textAnchor="end"
            fill="#A1A1AA"
            fontSize="9"
            fontWeight="500"
          >
            24 h
          </text>
          {completed.map((c, i) => {
            const x = padL + i * (barW + gap)
            const bh = Math.max(1, (c.hours / maxH) * innerH)
            const y = padY + innerH - bh
            const isLast = i === n - 1
            const fill = !c.onTime ? '#D98A1F' : isLast ? '#18181B' : '#CFCAD9'
            return (
              <rect
                key={c.date}
                x={x}
                y={y}
                width={barW}
                height={bh}
                rx={1.5}
                fill={fill}
              />
            )
          })}
          {/* Live track up to 24 h */}
          <rect
            x={liveX}
            y={padY + innerH - liveTrackH}
            width={barW}
            height={Math.max(1, liveTrackH)}
            rx={1.5}
            fill="rgba(171, 159, 242, 0.25)"
          />
          <rect
            x={liveX}
            y={padY + innerH - liveFillH}
            width={barW}
            height={Math.max(cycle.live.elapsedHours > 0 ? 2 : 0, liveFillH)}
            rx={1.5}
            fill="#AB9FF2"
          />
        </svg>
      </div>
      <div className={styles.cycleAxis} aria-hidden>
        {first ? (
          <span className={`${styles.cycleAxisLabel} ${styles.cycleAxisLabelStart}`}>
            {labelFor(first.date, first.atMs)}
          </span>
        ) : null}
        {mid ? (
          <span
            className={styles.cycleAxisLabel}
            style={{ left: `${((Math.floor((n - 1) / 2) + 0.5) / barCount) * 100}%` }}
          >
            {labelFor(mid.date, mid.atMs)}
          </span>
        ) : null}
        <span className={`${styles.cycleAxisLabel} ${styles.cycleAxisLabelEnd}`}>Now</span>
      </div>
    </div>
  )
}

export function EarnVaultRatePanel({
  onOpenDeliveryRisk,
}: {
  onOpenDeliveryRisk?: (meta?: {
    delayed?: boolean
    hoursLate?: number | null
  }) => void
} = {}) {
  const position = useVaultStore((s) => s.position)
  const [tab, setTab] = useState<Tab>('today')
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [history, setHistory] = useState<RawHistoryDay[]>([])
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
  const cycle = useCycleRisk(nowMs, {
    delayed: model.delayed,
    hoursLate: model.hoursLate,
  })
  const phantomSaLocale = usePhantomSaLocale()
  const { rates: fxRates } = useFxRates(['USD'], { refreshMs: 60_000 })
  const liveUsdPerZar =
    typeof fxRates?.rates?.USD === 'number' && fxRates.rates.USD > 0
      ? fxRates.rates.USD
      : 0

  const earn24 = earnOnBase(model.estimateBaseUsdc, model.dailyReturnPct)
  const earn30 =
    model.total30dPct != null
      ? earnOnBase(model.estimateBaseUsdc, model.total30dPct)
      : null
  const baseLabel = phantomSaLocale
    ? formatEstimateBaseLabelZar(
        usdToZar(model.estimateBaseUsdc, liveUsdPerZar),
        model.usingMinBaseline
      )
    : formatEstimateBaseLabel(model.estimateBaseUsdc, model.usingMinBaseline)
  const earn24Label = phantomSaLocale
    ? formatApproxZar(usdToZar(earn24, liveUsdPerZar))
    : formatApproxUsd(earn24)
  const earn30Label =
    earn30 == null
      ? null
      : phantomSaLocale
        ? formatApproxZar(usdToZar(earn30, liveUsdPerZar))
        : formatApproxUsd(earn30)
  const lastCycleLabel =
    cycle.lastCycleHours != null ? formatCycleDuration(cycle.lastCycleHours) : '—'
  const cycleOnTimeLine = `${cycle.onTimeCount} of ${cycle.onTimeTotal || 30} on time this month`
  const bestLowestLabel =
    model.bestDayPct != null && model.lowestDayPct != null
      ? `${formatRatePct(model.bestDayPct)} · ${formatRatePct(model.lowestDayPct)}`
      : '—'
  const avgVaultUsePct30d = useMemo(() => {
    const smoothed = smoothHistoryFor30dChart(model.history)
    if (!smoothed.length) return null
    return Math.round(smoothed.reduce((s, h) => s + h.usePct, 0) / smoothed.length)
  }, [model.history])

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
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'cycle'}
              className={[styles.tab, tab === 'cycle' ? styles.tabActive : ''].filter(Boolean).join(' ')}
              onClick={() => setTab('cycle')}
            >
              Cycle
            </button>
          </div>
          <button
            type="button"
            className={[styles.pill, model.delayed ? styles.pillLate : styles.pillOk].join(' ')}
            onClick={() => setTab('cycle')}
            aria-label={model.delayed ? 'Delayed — view Cycle' : 'On time — view Cycle'}
          >
            <span className={styles.pillDot} aria-hidden />
            {model.delayed ? 'Delayed' : 'On time'}
          </button>
        </div>

        <div className={styles.panelBody}>
          {tab === 'today' ? (
            <div className={styles.tabPane}>
              <div className={styles.statBlock}>
                <p className={styles.statLabel}>Daily return</p>
                <div className={styles.statValueRow}>
                  <p className={styles.statValue}>{formatRatePct(model.dailyReturnPct)}</p>
                  <RateVaultLegend
                    vaultUseText="Vault use"
                    vaultUseStrong={`${model.vaultInUsePct}%`}
                  />
                </div>
                {model.delayed ? (
                  <p className={styles.lateLine}>
                    Up from {formatRatePct(model.onTimeRatePct)}. Deliveries are running late.
                  </p>
                ) : null}
              </div>
              <TodayChart model={model} delayed={model.delayed} />
            </div>
          ) : null}

          {tab === '30d' ? (
            <div className={styles.tabPane}>
              <div className={styles.statBlock}>
                <p className={styles.statLabel}>Last 30 days</p>
                <div className={styles.statValueRow}>
                  <p className={styles.statValue}>
                    {model.total30dPct != null ? formatRatePct(model.total30dPct) : '—'}
                  </p>
                  {avgVaultUsePct30d != null ? (
                    <RateVaultLegend
                      vaultUseText="Vault use"
                      vaultUseStrong={`${avgVaultUsePct30d}% avg`}
                    />
                  ) : null}
                </div>
              </div>
              <Days30Chart model={model} />
            </div>
          ) : null}

          {tab === 'cycle' ? (
            <div className={styles.tabPane}>
              <div className={styles.statBlock}>
                <p className={styles.statLabel}>Last cycle</p>
                <p className={styles.statValue}>{lastCycleLabel}</p>
                <p className={styles.statSub}>{cycleOnTimeLine}</p>
              </div>
              <CycleChart cycle={cycle} />
            </div>
          ) : null}
        </div>

        <div className={styles.panelRows}>
          {tab === 'today' ? (
            <>
              <div className={styles.tileRow}>
                <span className={styles.rowLabel}>{baseLabel} · 24 h</span>
                <span className={styles.rowValue}>{earn24Label}</span>
              </div>
              <div className={styles.tileRow}>
                <span className={styles.rowLabel}>Matures</span>
                <span
                  className={[
                    styles.rowValue,
                    cycle.maturesLate ? styles.maturesLate : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {cycle.maturesLabel}
                </span>
              </div>
            </>
          ) : null}

          {tab === '30d' ? (
            <>
              <div className={styles.tileRow}>
                <span className={styles.rowLabel}>{baseLabel} · 30 days</span>
                <span className={styles.rowValue}>{earn30Label ?? '—'}</span>
              </div>
              <div className={styles.tileRow}>
                <span className={styles.rowLabel}>Best · lowest day</span>
                <span className={styles.rowValue}>{bestLowestLabel}</span>
              </div>
            </>
          ) : null}

          {tab === 'cycle' ? (
            <>
              <div className={styles.tileRow}>
                <span className={styles.rowLabel}>Matures</span>
                <span
                  className={[
                    styles.rowValue,
                    cycle.maturesLate ? styles.maturesLate : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {cycle.maturesLabel}
                </span>
              </div>
              <div className={styles.tileRow}>
                <span className={styles.riskLabel}>
                  Delivery risk
                  <button
                    type="button"
                    className={styles.infoBtn}
                    aria-label="Delivery risk details"
                    onClick={() =>
                      onOpenDeliveryRisk?.({
                        delayed: model.delayed,
                        hoursLate: model.hoursLate,
                      })
                    }
                  >
                    <span className={styles.infoGlyph} aria-hidden>
                      i
                    </span>
                  </button>
                </span>
                <button
                  type="button"
                  className={styles.riskValueBtn}
                  onClick={() =>
                    onOpenDeliveryRisk?.({
                      delayed: model.delayed,
                      hoursLate: model.hoursLate,
                    })
                  }
                  aria-label={`Delivery risk ${cycle.levelLabel}`}
                >
                  <DeliveryRiskMiniBar risk={cycle.risk} />
                  {cycle.levelLabel}
                </button>
              </div>
            </>
          ) : null}
        </div>
      </section>
    </div>
  )
}
