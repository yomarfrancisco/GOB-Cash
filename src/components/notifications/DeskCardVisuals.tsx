import { useEffect, useState } from 'react'
import type { ActivityItem } from '@/store/activity'
import styles from '@/app/activity/activity.module.css'
import { RoutingStepCard } from './RoutingStepCard'
import { DeskFundExtras, DeskStepBlock } from './DeskStepBlock'
import { FundMznIntroCard, type FundIntroLocale } from './FundMznIntroCard'
import { DeskPayoutAccountForm } from './DeskPayoutAccountForm'
import { LiquidNowConvertVisual } from './LiquidNowConvertVisual'
import { FirstPayoutPayingVisual } from './FirstPayoutPayingVisual'
import { isMznReceivedNotice, MznReceivedVisual } from './MznReceivedVisual'
import { PaidOutStackVisual } from './PaidOutStackVisual'
import {
  PartEstimateVisual,
  PartReroutedVisual,
  PayoutCompleteVisual,
} from './DeskPartPosts'
import {
  isFirstPayoutRoutingDone,
  onFirstPayoutRoutingChange,
} from '@/lib/notifications/firstPayoutRoutingGate'
import { YoureSetUpVisual } from './YoureSetUpVisual'
import { LiquidityOpenVisual } from './LiquidityOpenVisual'
import { hasRoutingPlan, RoutingPlanVisual } from './RoutingPlanVisual'
import {
  isPaidLiquidPayout,
  isScheduledLiquidPayout,
  ScheduledPayoutVisual,
} from './ScheduledPayoutVisual'
import { BankEmailRoundBlock, BankExpectedRepliesBlock } from './BankEmailRoundBlock'

const SERIES_COLOR = ['#111111', '#8aa31a', '#8a8a8a']

function formatAxis(value: number, unit: 'ZAR' | 'MZN'): string {
  const rounded = Math.round(value)
  const compact =
    Math.abs(rounded) >= 1000
      ? `${Math.round(rounded / 100) / 10}k`
      : String(rounded)
  return unit === 'MZN' ? `${compact} Mt` : `R${compact}`
}

function DeskChart({ chart }: { chart: NonNullable<ActivityItem['deskChart']> }) {
  const width = 280
  const height = 128
  const pad = { top: 12, right: 10, bottom: 28, left: 42 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const labels = chart.series[0]?.points.map((point) => point.label) || []
  const values = chart.series.flatMap((row) => row.points.map((point) => point.value))
  const max = Math.max(1, ...values)
  const barGroup = labels.length
  const seriesCount = chart.series.length
  const groupW = barGroup ? innerW / barGroup : innerW
  const barW = Math.max(4, Math.min(16, (groupW - 8) / Math.max(1, seriesCount)))

  return (
    <div className={styles.deskChart}>
      {chart.title ? <div className={styles.deskVisualTitle}>{chart.title}</div> : null}
      <svg viewBox={`0 0 ${width} ${height}`} className={styles.deskChartSvg} role="img" aria-label={chart.title}>
        <line
          x1={pad.left}
          y1={pad.top}
          x2={pad.left}
          y2={pad.top + innerH}
          stroke="rgba(0,0,0,0.12)"
        />
        <line
          x1={pad.left}
          y1={pad.top + innerH}
          x2={pad.left + innerW}
          y2={pad.top + innerH}
          stroke="rgba(0,0,0,0.12)"
        />
        <text x={4} y={pad.top + 8} className={styles.deskChartAxis}>
          {formatAxis(max, chart.unit)}
        </text>
        <text x={4} y={pad.top + innerH} className={styles.deskChartAxis}>
          {formatAxis(0, chart.unit)}
        </text>
        {chart.series.map((row, seriesIndex) =>
          row.points.map((point, index) => {
            const x =
              pad.left +
              index * groupW +
              (groupW - seriesCount * barW) / 2 +
              seriesIndex * barW
            const h = (point.value / max) * innerH
            return (
              <rect
                key={`${row.label}-${point.label}`}
                x={x}
                y={pad.top + innerH - h}
                width={barW}
                height={Math.max(1, h)}
                rx={2}
                fill={SERIES_COLOR[seriesIndex % SERIES_COLOR.length]}
              />
            )
          })
        )}
        {labels.map((label, index) => (
          <text
            key={label}
            x={pad.left + index * groupW + groupW / 2}
            y={height - 8}
            textAnchor="middle"
            className={styles.deskChartAxis}
          >
            {label}
          </text>
        ))}
      </svg>
      {chart.series.length > 1 ? (
        <div className={styles.deskChartLegend}>
          {chart.series.map((row, index) => (
            <span key={row.label}>
              <i style={{ background: SERIES_COLOR[index % SERIES_COLOR.length] }} />
              {row.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function DeskPipes({
  pipes,
  caption,
}: {
  pipes: NonNullable<ActivityItem['deskPipes']>
  caption?: string
}) {
  const toneClass = (tone?: string) => {
    if (tone === 'mzn') return styles.deskPipeMzn
    if (tone === 'zar') return styles.deskPipeZar
    if (tone === 'bank') return styles.deskPipeBank
    return ''
  }
  const laneLabel = (pipe: NonNullable<ActivityItem['deskPipes']>[number]) => {
    if (pipe.label) return pipe.label
    if (pipe.tone === 'mzn') return 'MZN'
    if (pipe.tone === 'zar') return 'ZAR'
    if (pipe.tone === 'bank') return 'BANK'
    return null
  }
  return (
    <div className={styles.deskPipesWrap}>
      <div className={styles.deskPipes} role="img" aria-label="Fund pipes">
        {pipes.map((pipe, index) => {
          const label = laneLabel(pipe)
          return (
            <div key={pipe.id} className={styles.deskPipeSlot}>
              {index > 0 ? (
                <span className={styles.deskPipeArrow} aria-hidden>
                  →
                </span>
              ) : null}
              <div className={[styles.deskPipeCard, toneClass(pipe.tone)].filter(Boolean).join(' ')}>
                {label ? <div className={styles.deskPipeLabel}>{label}</div> : null}
                <div className={styles.deskPipeTitle}>{pipe.title}</div>
                {pipe.subtitle ? <div className={styles.deskPipeSub}>{pipe.subtitle}</div> : null}
                {typeof pipe.fillPct === 'number' ? (
                  <span className={styles.deskPipeTrack}>
                    <span
                      className={[
                        styles.deskPipeFill,
                        pipe.tone === 'mzn' ? styles.deskPipeFillMzn : '',
                        pipe.tone === 'zar' ? styles.deskPipeFillZar : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      style={{ width: `${Math.max(0, Math.min(100, pipe.fillPct))}%` }}
                    />
                  </span>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>
      {caption ? <p className={styles.deskPipeCaption}>{caption}</p> : null}
    </div>
  )
}

export function DeskCardVisuals({
  item,
  fundLocale = 'en',
  onFundLocaleChange,
  liveSellMznPerZar = null,
  showInlinePayoutForm = false,
  cumulativeBankPayoutZar = null,
  fundAccountIdx,
  onFundAccountIdxChange,
  hasPayoutAccount = false,
}: {
  item: ActivityItem
  fundLocale?: FundIntroLocale
  onFundLocaleChange?: (locale: FundIntroLocale) => void
  liveSellMznPerZar?: number | null
  showInlinePayoutForm?: boolean
  cumulativeBankPayoutZar?: number | null
  fundAccountIdx?: number
  onFundAccountIdxChange?: (idx: number) => void
  hasPayoutAccount?: boolean
}) {
  const [changeAccountOpen, setChangeAccountOpen] = useState(false)
  const [routingGateTick, setRoutingGateTick] = useState(0)
  useEffect(() => onFirstPayoutRoutingChange(() => setRoutingGateTick((n) => n + 1)), [])
  void routingGateTick

  if (item.routingStepMessage) {
    return <RoutingStepCard message={item.routingStepMessage} />
  }
  if (item.routingAction === 'youre_set_up') {
    return (
      <YoureSetUpVisual
        item={item}
        cumulativeZar={
          typeof cumulativeBankPayoutZar === 'number' && cumulativeBankPayoutZar > 0
            ? cumulativeBankPayoutZar
            : undefined
        }
      />
    )
  }
  if (item.routingAction === 'payout_complete') {
    return <PayoutCompleteVisual item={item} />
  }
  if (item.routingAction === 'part_rerouted') {
    return <PartReroutedVisual item={item} />
  }
  if (item.routingAction === 'part_estimate_updated') {
    return <PartEstimateVisual item={item} />
  }
  if (item.routingAction === 'liquidity_open') {
    return <LiquidityOpenVisual item={item} />
  }
  if (item.routingAction === 'fund_intro' || item.routingAction === 'fund_wire') {
    return (
      <FundMznIntroCard
        item={item}
        locale={fundLocale}
        onLocaleChange={onFundLocaleChange || (() => undefined)}
        sellMznPerZar={liveSellMznPerZar}
        accountIdx={fundAccountIdx}
        onAccountIdxChange={onFundAccountIdxChange}
        hasPayoutAccount={hasPayoutAccount}
      />
    )
  }
  if (item.routingAction === 'liquid_now') {
    return (
      <>
        <LiquidNowConvertVisual item={item} />
        {showInlinePayoutForm ? (
          <DeskPayoutAccountForm zarAmount={Number(item.amount?.value || 0)} />
        ) : null}
      </>
    )
  }
  if (hasRoutingPlan(item) || item.routingAction === 'routing_plan') {
    return (
      <>
        <RoutingPlanVisual item={item} />
        {showInlinePayoutForm ? (
          <DeskPayoutAccountForm
            zarAmount={Number(item.amount?.value || item.routingPlan?.zarLiquid || 0)}
          />
        ) : null}
      </>
    )
  }
  if (isMznReceivedNotice(item)) {
    return <MznReceivedVisual item={item} sellMznPerZar={liveSellMznPerZar} />
  }
  if (isScheduledLiquidPayout(item)) {
    return (
      <>
        <ScheduledPayoutVisual
          item={item}
          onChangeAccount={() => setChangeAccountOpen((v) => !v)}
        />
        {changeAccountOpen ? (
          <DeskPayoutAccountForm zarAmount={Number(item.amount?.value || 0)} />
        ) : null}
      </>
    )
  }
  if (item.routingAction === 'payout_confirmed' || isPaidLiquidPayout(item)) {
    // Board 52.5 → 52.6: same SA Bank Liaison post morphs Paying → paid out.
    // Only animate freshly created posts — never replay history on reopen.
    const fresh =
      typeof item.createdAt === 'number' && Date.now() - item.createdAt < 2 * 60_000
    if (!isFirstPayoutRoutingDone(item.id) && fresh) {
      return <FirstPayoutPayingVisual item={item} gateId={item.id} />
    }
    return <PaidOutStackVisual item={item} />
  }
  if (
    item.deskPipes?.length ||
    item.deskLedgerRows?.length ||
    item.deskSteps?.length ||
    item.deskNote ||
    item.deskNoteAlt ||
    item.deskBankEmailRound?.due ||
    item.deskBankExpectedReplies ||
    item.deskChart ||
    showInlinePayoutForm
  ) {
    return (
      <>
        {item.deskPipes?.length ? (
          <DeskPipes pipes={item.deskPipes} caption={item.deskPipeCaption} />
        ) : null}
        {item.deskLedgerRows?.length ? <DeskStepBlock rows={item.deskLedgerRows} /> : null}
        <DeskFundExtras steps={item.deskSteps} note={item.deskNote} noteAlt={item.deskNoteAlt} />
        {item.deskChart ? (
          <div className={styles.deskVisuals}>
            <DeskChart chart={item.deskChart} />
          </div>
        ) : null}
        {item.deskBankEmailRound?.due ? (
          <BankEmailRoundBlock
            round={item.deskBankEmailRound}
            planLabel={item.deskPlanChip || 'Plan'}
          />
        ) : null}
        {item.deskBankExpectedReplies ? (
          <BankExpectedRepliesBlock preview={item.deskBankExpectedReplies} />
        ) : null}
        {showInlinePayoutForm ? (
          <DeskPayoutAccountForm zarAmount={Number(item.amount?.value || 0)} />
        ) : null}
      </>
    )
  }
  if (!item.deskTable && !item.deskChart) return null
  return (
    <div className={styles.deskVisuals}>
      {item.deskTable ? (
        <div className={styles.deskTableWrap}>
          {item.deskTable.title ? <div className={styles.deskVisualTitle}>{item.deskTable.title}</div> : null}
          <table className={styles.deskTable}>
            <thead>
              <tr>
                {item.deskTable.columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {item.deskTable.rows.map((row, index) => (
                <tr key={`${row.cells.join('|')}-${index}`}>
                  {row.cells.map((cell, cellIndex) => (
                    <td key={`${cell}-${cellIndex}`}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {item.deskChart ? <DeskChart chart={item.deskChart} /> : null}
    </div>
  )
}
