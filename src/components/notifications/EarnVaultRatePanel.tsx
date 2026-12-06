'use client'

import { useEffect, useMemo, useState } from 'react'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { getFirebaseApp } from '@/lib/firebase'
import {
  buildRatePanelModel,
  earnOnBase,
  formatApproxUsd,
  formatApproxZar,
  formatEarnBalanceUsd,
  formatEarnBalanceZar,
  formatRatePct,
  type RatePanelModel,
} from '@/lib/vault/ratePanel'
import { thirtyDayChartTopPct } from '@/lib/vault/rateChartSeries'
import { DELIVERY_NOTE } from '@/lib/vault/deliveryNote'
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

type FloatSample = { atMs: number; usePct: number }

function mapHistory(raw: unknown): {
  history: RawHistoryDay[]
  deskCycles: MetricsCycle[]
  liveUseSamples: FloatSample[]
} {
  const obj = (raw || {}) as {
    rateSnapshots?: MetricsCycle[]
    recentCycles?: MetricsCycle[]
    opportunity?: { cycleDay?: string; status?: string; atMs?: number; cycleReturnPct?: number }
    floatSeries?: Array<{ atMs?: number; vaultInUsePct?: number }>
    floatLatest?: { atMs?: number; vaultInUsePct?: number }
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
  const liveUseSamples: FloatSample[] = []
  for (const s of Array.isArray(obj.floatSeries) ? obj.floatSeries : []) {
    const atMs = Number(s.atMs)
    const usePct = Number(s.vaultInUsePct)
    if (!Number.isFinite(atMs) || !Number.isFinite(usePct)) continue
    liveUseSamples.push({ atMs, usePct })
  }
  if (
    liveUseSamples.length === 0 &&
    obj.floatLatest &&
    Number.isFinite(Number(obj.floatLatest.atMs))
  ) {
    liveUseSamples.push({
      atMs: Number(obj.floatLatest.atMs),
      usePct: Number(obj.floatLatest.vaultInUsePct) || 0,
    })
  }
  return { history: deduped, deskCycles, liveUseSamples }
}

function TodayChart({ model, delayed }: { model: RatePanelModel; delayed: boolean }) {
  const w = 320
  const h = 160
  const padX = 0
  const padTop = 10
  const padBottom = 4
  const plotH = h - padTop - padBottom
  const chartTop = model.todayChartTopPct || 0.6
  const xAt = (t: number) => padX + t * w
  const yRate = (rate: number) => padTop + (1 - rate / chartTop) * plotH
  const yUse = (usePct: number) => padTop + (1 - usePct / 100) * plotH
  const nowT = 0.5
  const rates = model.stepPoints
  const uses = model.usePoints?.length ? model.usePoints : model.stepPoints
  const baseY = padTop + plotH
  // Board 43.7: line is your rate (claim × use/100) — declines when use declines.
  const yourPct = (p: { ratePct: number; usePct: number }) =>
    p.ratePct * (p.usePct / 100)

  const steppedRatePath = (fromT: number, toT: number) => {
    const seg = rates.filter((p) => p.t >= fromT - 1e-9 && p.t <= toT + 1e-9)
    if (seg.length < 1) return ''
    let d = `M ${xAt(Math.max(seg[0].t, fromT))} ${yRate(yourPct(seg[0]))}`
    for (let i = 1; i < seg.length; i++) {
      const prev = seg[i - 1]
      const cur = seg[i]
      d += ` L ${xAt(cur.t)} ${yRate(yourPct(prev))} L ${xAt(cur.t)} ${yRate(yourPct(cur))}`
    }
    return d
  }

  const useLinePath = () => {
    if (uses.length < 2) return ''
    let d = `M ${xAt(uses[0].t)} ${yUse(uses[0].usePct)}`
    for (let i = 1; i < uses.length; i++) {
      d += ` L ${xAt(uses[i].t)} ${yUse(uses[i].usePct)}`
    }
    return d
  }

  const pastEnd = Math.max(0, Math.min(nowT, 1))
  const pastRatePath = steppedRatePath(0, pastEnd)
  const futureRatePath = steppedRatePath(pastEnd, 1)
  const usePath = useLinePath()
  const useArea = usePath ? `${usePath} L ${xAt(1)} ${baseY} L ${xAt(0)} ${baseY} Z` : ''
  const ratePastFill = pastRatePath
    ? `${pastRatePath} L ${xAt(pastEnd)} ${baseY} L ${xAt(0)} ${baseY} Z`
    : ''
  const nowX = xAt(nowT)
  const nowY = yRate(model.yourDailyReturnPct)
  const nowFill = delayed ? '#9A5B0C' : '#AB9FF2'
  const cutoffT = model.cutoffT
  const cutoffX = cutoffT != null ? xAt(cutoffT) : null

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
          {useArea ? <path d={useArea} fill="#C9C5BB" stroke="none" /> : null}
          {ratePastFill ? (
            <path d={ratePastFill} fill="rgba(171, 159, 242, 0.22)" stroke="none" />
          ) : null}
          {pastRatePath ? (
            <path
              d={pastRatePath}
              fill="none"
              stroke="#18181B"
              strokeWidth="2.4"
              strokeLinejoin="miter"
              strokeLinecap="butt"
            />
          ) : null}
          {futureRatePath ? (
            <path
              d={futureRatePath}
              fill="none"
              stroke="#9A968F"
              strokeWidth="2.2"
              strokeDasharray="4 4"
              strokeLinejoin="miter"
              strokeLinecap="butt"
            />
          ) : null}
          {cutoffX != null ? (
            <line
              x1={cutoffX}
              x2={cutoffX}
              y1={padTop}
              y2={baseY}
              stroke="#C4C4C8"
              strokeWidth="1.1"
            />
          ) : null}
          <line
            x1={nowX}
            x2={nowX}
            y1={padTop}
            y2={baseY}
            stroke={nowFill}
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
          <circle
            cx={nowX}
            cy={nowY}
            r="6"
            fill={nowFill}
            stroke="#FFFFFF"
            strokeWidth="2.5"
          />
        </svg>
        {cutoffT != null ? (
          <span
            className={styles.cutoffMark}
            style={{ left: `${cutoffT * 100}%` }}
            aria-hidden
          >
            15:00 cut-off
          </span>
        ) : null}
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
  rateLabel = 'Your rate',
  vaultUseText,
  vaultUseStrong,
}: {
  rateLabel?: string
  vaultUseText: string
  vaultUseStrong: string
}) {
  return (
    <div className={styles.chartLegend} aria-hidden>
      <span className={styles.legendRate}>
        <span className={styles.legendRateLine} />
        {rateLabel}
      </span>
      <span className={styles.legendForecast}>
        <span className={styles.legendForecastSwatch} />
        {vaultUseText}{' '}
        <span className={styles.legendUsePct}>{vaultUseStrong}</span>
      </span>
    </div>
  )
}

function PaidQuotedLegend({
  vaultUseStrong,
}: {
  vaultUseStrong: string
}) {
  return (
    <div className={styles.chartLegend} aria-hidden>
      <span className={styles.legendRate}>
        <span className={styles.legendRateLine} />
        Paid
      </span>
      <span className={styles.legendQuoted}>
        <span className={styles.legendQuotedLine} />
        Quoted
      </span>
      <span className={styles.legendForecast}>
        <span className={styles.legendForecastSwatch} />
        Vault use{' '}
        <span className={styles.legendUsePct}>{vaultUseStrong}</span>
      </span>
    </div>
  )
}

function Days30Chart({ model }: { model: RatePanelModel }) {
  const days = [...model.history].sort((a, b) => a.atMs - b.atMs)
  if (days.length < 2) return null
  const w = 320
  const h = 160
  const padX = 0
  const padTop = 10
  const padBottom = 4
  const plotH = h - padTop - padBottom
  // Board 43.8: Paid (solid) vs Quoted (dashed) on per-supplied scale.
  const rates = days.flatMap((d) => [d.paidReturnPct, d.quotedReturnPct])
  const chartTop = thirtyDayChartTopPct(rates)
  const xAt = (i: number) => padX + (i / Math.max(1, days.length - 1)) * w
  const yRate = (rate: number) => padTop + (1 - rate / chartTop) * plotH
  const yUse = (usePct: number) => padTop + (1 - usePct / 100) * plotH
  const baseY = padTop + plotH
  let paidLine = `M ${xAt(0)} ${yRate(days[0].paidReturnPct)}`
  let quotedLine = `M ${xAt(0)} ${yRate(days[0].quotedReturnPct)}`
  let useLine = `M ${xAt(0)} ${yUse(days[0].usePct)}`
  for (let i = 1; i < days.length; i++) {
    paidLine += ` L ${xAt(i)} ${yRate(days[i].paidReturnPct)}`
    quotedLine += ` L ${xAt(i)} ${yRate(days[i].quotedReturnPct)}`
    useLine += ` L ${xAt(i)} ${yUse(days[i].usePct)}`
  }
  const useArea = `${useLine} L ${xAt(days.length - 1)} ${baseY} L ${xAt(0)} ${baseY} Z`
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
          <path d={useArea} fill="rgba(201, 197, 187, 0.5)" stroke="none" />
          <path
            d={quotedLine}
            fill="none"
            stroke="#B0B0B6"
            strokeWidth="1.8"
            strokeDasharray="4 3.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d={paidLine}
            fill="none"
            stroke="#18181B"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle
            cx={xAt(days.length - 1)}
            cy={yRate(last.paidReturnPct)}
            r="5"
            fill="#AB9FF2"
            stroke="#FFFFFF"
            strokeWidth="2"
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
  const [liveUseSamples, setLiveUseSamples] = useState<FloatSample[]>([])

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
        setLiveUseSamples(mapped.liveUseSamples)
      } catch {
        // Hide history-dependent rows when metrics aren't available.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const model = useMemo(
    () =>
      buildRatePanelModel({
        position,
        nowMs,
        history,
        deskCycles,
        liveUseSamples,
      }),
    [position, nowMs, history, deskCycles, liveUseSamples]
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

  // Board 43.7 / 43.8: earn on per-supplied realised rates (idle earns nothing).
  const earn24 = earnOnBase(model.estimateBaseUsdc, model.yourDailyReturnPct)
  const earn30 =
    model.total30dPct != null
      ? earnOnBase(model.estimateBaseUsdc, model.total30dPct)
      : null
  const balanceLabel = phantomSaLocale
    ? formatEarnBalanceZar(
        usdToZar(model.estimateBaseUsdc, liveUsdPerZar),
        model.usingMinBaseline
      )
    : formatEarnBalanceUsd(model.estimateBaseUsdc, model.usingMinBaseline)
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
  const joinByLabel = `By ${String(DELIVERY_NOTE.cutoffTime.hour).padStart(2, '0')}:${String(DELIVERY_NOTE.cutoffTime.minute).padStart(2, '0')}`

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
                <p className={styles.statLabel}>Your daily return</p>
                <div className={styles.statValueRow}>
                  <p className={styles.statValue}>{formatRatePct(model.yourDailyReturnPct)}</p>
                  <RateVaultLegend
                    rateLabel="Your rate"
                    vaultUseText="Vault use"
                    vaultUseStrong={`${model.expectedCycleUsePct}%`}
                  />
                </div>
                {model.delayed ? (
                  <p className={styles.lateLine}>
                    Claim {formatRatePct(model.dailyReturnPct)} on used · deliveries late.
                  </p>
                ) : null}
              </div>
              <TodayChart model={model} delayed={model.delayed} />
            </div>
          ) : null}

          {tab === '30d' ? (
            <div className={styles.tabPane}>
              <div className={styles.statBlock}>
                <p className={styles.statLabel}>Paid, last 30 days</p>
                <div className={styles.statValueRow}>
                  <p className={styles.statValue}>
                    {model.total30dPct != null ? formatRatePct(model.total30dPct) : '—'}
                  </p>
                  {model.avgVaultUsePct30d != null ? (
                    <PaidQuotedLegend
                      vaultUseStrong={`${model.avgVaultUsePct30d}% avg`}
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
                <p className={styles.statSub}>
                  {cycle.onTimeTotal > 0
                    ? `${cycle.onTimeCount} of ${cycle.onTimeTotal} on time this month`
                    : cycle.subtitle}
                </p>
              </div>
              <CycleChart cycle={cycle} />
            </div>
          ) : null}
        </div>
      </section>

      {tab === 'today' ? (
        <p className={styles.earnLine}>
          {model.usingMinBaseline ? (
            <>{balanceLabel} earns </>
          ) : (
            <>Your {balanceLabel} earns </>
          )}
          <strong className={styles.earnAmt}>{earn24Label}</strong>
          {' '}
          by tomorrow 09:00
        </p>
      ) : null}

      {tab === '30d' && earn30Label ? (
        <p className={styles.earnLine}>
          {balanceLabel} held for 30 days would have earned{' '}
          <strong className={styles.earnAmt}>{earn30Label}</strong>
        </p>
      ) : null}

      {tab === 'cycle' ? (
        <section className={styles.details} aria-label="Vault details">
          <h2 className={styles.detailsTitle}>Details</h2>
          <div className={styles.row}>
            <span className={styles.rowLabel}>Join today&apos;s cycle</span>
            <span className={styles.rowValue}>{joinByLabel}</span>
          </div>
          <div className={styles.row}>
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
          <div className={styles.row}>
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
        </section>
      ) : null}
    </div>
  )
}

