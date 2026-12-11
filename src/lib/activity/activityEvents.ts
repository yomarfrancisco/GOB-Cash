import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore'
import { getFirebaseAuth, getFirestoreDb } from '@/lib/firebase'
import type { ActivityItem } from '@/store/activity'
import { conversionAvatar, TASK_AVATARS } from './taskAvatars'
import { bankTileForTitle } from './bankTiles'
import { DESK_TEAM, deskAgentFor } from '@/lib/desk/threadModel'
import { parseRoutingStepMessage } from '@/lib/desk/routingStepMessage'

export type ActivityEventDoc = {
  id?: string
  kind?: string
  title?: string
  body?: string
  actorType?: string
  avatarKind?: string
  amountCurrency?: 'MZN' | 'ZAR' | 'USDT' | 'USDC'
  amountValue?: number
  amountSign?: 'credit' | 'debit'
  createdAt?: Timestamp | { toMillis?: () => number }
  txId?: string
  hasDownloadButton?: boolean
  invoiceId?: string
  invoiceStoragePath?: string
  invoicePackId?: string
  invoiceZipStoragePath?: string
  invoiceZipFilename?: string
  invoiceIds?: string[]
  proofZipStoragePath?: string
  proofZipFilename?: string
  deskHidden?: boolean
  dropdownTitle?: string
  dropdownBody?: string
  status?: string
  awaitingConfirm?: boolean
  testRunId?: string
  cycleNumber?: number
  routingAction?: 'replenish' | 'deploy' | string
  deskSpeaker?: 'sam' | 'leo' | 'amina'
  deskPipes?: Array<{
    id?: unknown
    label?: unknown
    title?: unknown
    subtitle?: unknown
    fillPct?: unknown
    tone?: unknown
  }>
  deskPipeCaption?: string
  liquidNowMode?: 'full' | 'partial' | 'none' | string
  mznResidual?: number
  mznConverted?: number
  fundTargetMzn?: number
  fundTargetZar?: number
  pairedAmountValue?: number
  feedbackAck?: string
  routingBlocked?: boolean
  routingRevision?: boolean
  userReply?: string
  userRepliedAt?: Timestamp | { toMillis?: () => number }
  proposalId?: string
  awaitingProposalAccept?: boolean
  pursueLabel?: string
  optionCount?: number
  recommendedOptionId?: string
  startNextRun?: boolean
  questionKind?: string
  deskTable?: {
    id?: string
    title?: string
    columns?: unknown
    rows?: unknown
  }
  deskChart?: {
    id?: string
    title?: string
    unit?: string
    series?: unknown
  }
  routingStepMessage?: unknown
  deskSentence?: string
  deskStatusChip?: string
  deskPendingChip?: string
  deskNextFooter?: string
  deskPlanChip?: string
  deskStep?: number
  simulated?: boolean
  planRunId?: string
  deskAdvanceDay?: number
  deskLedgerRows?: unknown
  deskSteps?: unknown
  deskNote?: string
  deskNoteAlt?: string
  fundAccountNumber?: string
  paymentReference?: string
  deskBankEmailRound?: unknown
  deskBankExpectedReplies?: unknown
  orderLedger?: unknown
  earliestAttemptAt?: string
  ticketPath?: { tickets?: Array<{ timeLabel?: string | null }> | null } | null
  operatingPolicyVersion?: string
  operatingBrief?: ActivityItem['operatingBrief']
  ticketSplits?: Array<{ cardId?: number; amountZar?: number; bankShort?: string }>
  liquidityLive?: boolean
  liquidityChanges?: unknown
  liquidityReport?: unknown
  routingPlan?: unknown
  payoutBankTag?: string
  payoutCumulativeZar?: number
  payoutScheduled?: boolean
  payoutPaidAtMs?: number
  payoutArrivedAtMs?: number
  liquidCycleKey?: string
  deskSubsumedIntoPlan?: boolean
  deskSubsumedAtMs?: number
}

function asRoutingPlan(raw: unknown): ActivityItem['routingPlan'] {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  if (typeof r.fundedMzn !== 'number' || typeof r.zarTotal !== 'number') return undefined
  const legs = Array.isArray(r.legs)
    ? r.legs.flatMap((row) => {
        if (!row || typeof row !== 'object') return []
        const leg = row as Record<string, unknown>
        if (typeof leg.amountZar !== 'number') return []
        const confidence =
          leg.confidence === 'now' || leg.confidence === 'reserved' || leg.confidence === 'estimated'
            ? leg.confidence
            : 'estimated'
        const channelRaw = leg.channel
        const channel =
          channelRaw === 'instant' || channelRaw === 'card' || channelRaw === 'eft'
            ? channelRaw
            : undefined
        return [
          {
            whenLabel: typeof leg.whenLabel === 'string' ? leg.whenLabel : '',
            subLabel: typeof leg.subLabel === 'string' ? leg.subLabel : '',
            amountZar: leg.amountZar,
            confidence,
            chip: typeof leg.chip === 'string' ? leg.chip : 'Estimated',
            landsAtMs: typeof leg.landsAtMs === 'number' ? leg.landsAtMs : null,
            ...(channel ? { channel } : {}),
          },
        ]
      })
    : []
  if (!legs.length) return undefined
  return {
    sentence: typeof r.sentence === 'string' ? r.sentence : '',
    fundedMzn: r.fundedMzn,
    zarTotal: r.zarTotal,
    zarLiquid: typeof r.zarLiquid === 'number' ? r.zarLiquid : 0,
    mznResidual: typeof r.mznResidual === 'number' ? r.mznResidual : 0,
    rate: typeof r.rate === 'number' ? r.rate : 0,
    liquidPct: typeof r.liquidPct === 'number' ? r.liquidPct : 0,
    legs,
    fullLiquidAtMs: typeof r.fullLiquidAtMs === 'number' ? r.fullLiquidAtMs : null,
    fullLiquidLabel: typeof r.fullLiquidLabel === 'string' ? r.fullLiquidLabel : '—',
    payoutBankTag: typeof r.payoutBankTag === 'string' ? r.payoutBankTag : null,
    note:
      typeof r.note === 'string'
        ? r.note
        : 'If a time moves, this plan updates and we will tell you.',
    ...(typeof r.cardZar === 'number' ? { cardZar: r.cardZar } : {}),
    ...(typeof r.eftZar === 'number' ? { eftZar: r.eftZar } : {}),
    ...(typeof r.learningNote === 'string' ? { learningNote: r.learningNote } : {}),
    ...(typeof r.settlementsSampled === 'number'
      ? { settlementsSampled: r.settlementsSampled }
      : {}),
  }
}

function asLiquidityReport(raw: unknown): ActivityItem['liquidityReport'] {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  if (typeof r.liquidZar !== 'number' || typeof r.fundedZar !== 'number') return undefined
  const chips = Array.isArray(r.chips)
    ? r.chips.filter((c): c is string => typeof c === 'string')
    : []
  const pipeSegments = Array.isArray(r.pipeSegments)
    ? r.pipeSegments.flatMap((seg) => {
        if (!seg || typeof seg !== 'object') return []
        const s = seg as Record<string, unknown>
        if (typeof s.kind !== 'string' || typeof s.amountZar !== 'number') return []
        return [{ kind: s.kind, amountZar: s.amountZar }]
      })
    : []
  const timeline = Array.isArray(r.timeline)
    ? r.timeline.flatMap((row) => {
        if (!row || typeof row !== 'object') return []
        const t = row as Record<string, unknown>
        if (typeof t.kind !== 'string' || typeof t.amountZar !== 'number') return []
        return [
          {
            kind: t.kind,
            amountZar: t.amountZar,
            landsAt: typeof t.landsAt === 'number' ? t.landsAt : null,
            label: typeof t.label === 'string' ? t.label : '',
            whenLabel: typeof t.whenLabel === 'string' ? t.whenLabel : '',
            done: t.done === true,
          },
        ]
      })
    : []
  return {
    live: r.live !== false,
    chips,
    fullLiquidityLabel:
      typeof r.fullLiquidityLabel === 'string' ? r.fullLiquidityLabel : '—',
    fullLiquidityAt: typeof r.fullLiquidityAt === 'number' ? r.fullLiquidityAt : null,
    liquidZar: r.liquidZar,
    fundedZar: r.fundedZar,
    fundedMzn: typeof r.fundedMzn === 'number' ? r.fundedMzn : 0,
    rate: typeof r.rate === 'number' ? r.rate : 0,
    liquidPct: typeof r.liquidPct === 'string' ? r.liquidPct : '0%',
    pipeSegments,
    timeline,
    note:
      typeof r.note === 'string'
        ? r.note
        : 'Times are estimates. New funding extends the job; held amounts roll to the next window.',
    withdrawZar: typeof r.withdrawZar === 'number' ? r.withdrawZar : 0,
    reconciled: r.reconciled !== false,
    unaccountedZar: typeof r.unaccountedZar === 'number' ? r.unaccountedZar : 0,
  }
}

function asDeskLedgerRows(
  raw: ActivityEventDoc['deskLedgerRows']
): ActivityItem['deskLedgerRows'] {
  if (!Array.isArray(raw) || !raw.length) return undefined
  const rows = raw.flatMap((row) => {
    if (!row || typeof row !== 'object') return []
    const item = row as {
      label?: unknown
      value?: unknown
      valueStrong?: unknown
      secondLine?: unknown
      copyable?: unknown
    }
    if (typeof item.label !== 'string' || typeof item.value !== 'string') return []
    return [
      {
        label: item.label,
        value: item.value,
        valueStrong: item.valueStrong === true,
        secondLine: typeof item.secondLine === 'string' ? item.secondLine : undefined,
        copyable: item.copyable === true,
      },
    ]
  })
  return rows.length ? rows : undefined
}

function asDeskPipes(raw: ActivityEventDoc['deskPipes']): ActivityItem['deskPipes'] {
  if (!Array.isArray(raw) || !raw.length) return undefined
  const pipes = raw.flatMap((row, index) => {
    if (!row || typeof row !== 'object') return []
    const title = typeof row.title === 'string' ? row.title.trim() : ''
    if (!title) return []
    const id = typeof row.id === 'string' && row.id.trim() ? row.id.trim() : `pipe-${index}`
    const fillPct = typeof row.fillPct === 'number' && Number.isFinite(row.fillPct) ? row.fillPct : undefined
    const tone = typeof row.tone === 'string' ? row.tone : undefined
    return [
      {
        id,
        label: typeof row.label === 'string' ? row.label : undefined,
        title,
        subtitle: typeof row.subtitle === 'string' ? row.subtitle : undefined,
        fillPct,
        tone,
      },
    ]
  })
  return pipes.length ? pipes : undefined
}

function asStringList(raw: unknown, max = 8): string[] | undefined {
  if (!Array.isArray(raw) || !raw.length) return undefined
  const list = raw
    .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
    .map((entry) => entry.trim())
    .slice(0, max)
  return list.length ? list : undefined
}

function asBankEmailRound(raw: unknown): ActivityItem['deskBankEmailRound'] {
  if (!raw || typeof raw !== 'object') return undefined
  const value = raw as Record<string, unknown>
  const selectedRaw = Array.isArray(value.selected) ? value.selected : []
  const selected = selectedRaw.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const row = entry as Record<string, unknown>
    const attachments = (Array.isArray(row.attachments) ? row.attachments : []).flatMap(
      (attachment) => {
        if (!attachment || typeof attachment !== 'object') return []
        const item = attachment as Record<string, unknown>
        if (
          typeof item.ticketId !== 'string' ||
          typeof item.filename !== 'string' ||
          typeof item.amountZar !== 'number'
        ) {
          return []
        }
        return [
          {
            ticketId: item.ticketId,
            filename: item.filename,
            amountZar: item.amountZar,
          },
        ]
      }
    )
    if (
      typeof row.bankKey !== 'string' ||
      typeof row.bank !== 'string' ||
      typeof row.shortBank !== 'string' ||
      typeof row.banker !== 'string' ||
      typeof row.to !== 'string' ||
      typeof row.reason !== 'string' ||
      typeof row.testedAmountZar !== 'number' ||
      typeof row.sendTimeLabel !== 'string' ||
      typeof row.subject !== 'string' ||
      typeof row.bodyPt !== 'string'
    ) {
      return []
    }
    return [{
      bankKey: row.bankKey,
      bank: row.bank,
      shortBank: row.shortBank,
      banker: row.banker,
      to: row.to,
      reason: row.reason,
      testedAmountZar: row.testedAmountZar,
      sendTimeLabel: row.sendTimeLabel,
      subject: row.subject,
      bodyPt: row.bodyPt,
      attachments,
    }]
  })
  if (
    typeof value.roundId !== 'string' ||
    typeof value.due !== 'boolean' ||
    (value.horizonHours !== 24 && value.horizonHours !== 72) ||
    typeof value.dayLabel !== 'string' ||
    typeof value.expectedReplyLabel !== 'string' ||
    typeof value.nextRoundLabel !== 'string'
  ) {
    return undefined
  }
  return {
    roundId: value.roundId,
    due: value.due,
    horizonHours: value.horizonHours,
    dayLabel: value.dayLabel,
    expectedReplyLabel: value.expectedReplyLabel,
    nextRoundLabel: value.nextRoundLabel,
    selected,
    notSelected: Array.isArray(value.notSelected)
      ? value.notSelected.filter((item): item is string => typeof item === 'string')
      : [],
  }
}

function asBankExpectedReplies(raw: unknown): ActivityItem['deskBankExpectedReplies'] {
  if (!raw || typeof raw !== 'object') return undefined
  const value = raw as Record<string, unknown>
  const replies =
    value.replies && typeof value.replies === 'object'
      ? (value.replies as Record<string, unknown>)
      : null
  if (
    typeof value.roundId !== 'string' ||
    typeof value.roundLabel !== 'string' ||
    !replies ||
    typeof replies.replyAtMs !== 'number' ||
    !Array.isArray(replies.rows)
  ) {
    return undefined
  }
  const rows = replies.rows.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const row = entry as Record<string, unknown>
    if (
      typeof row.bankKey !== 'string' ||
      typeof row.bank !== 'string' ||
      typeof row.banker !== 'string' ||
      typeof row.testedAmountZar !== 'number' ||
      row.status !== 'expected' ||
      typeof row.wouldLearn !== 'string'
    ) {
      return []
    }
    return [{
      bankKey: row.bankKey,
      bank: row.bank,
      banker: row.banker,
      testedAmountZar: row.testedAmountZar,
      status: 'expected' as const,
      wouldLearn: row.wouldLearn,
    }]
  })
  if (!rows.length) return undefined
  return {
    roundId: value.roundId,
    roundLabel: value.roundLabel,
    replies: { replyAtMs: replies.replyAtMs, rows },
  }
}

function asDeskPlanChip(raw: unknown): ActivityItem['deskPlanChip'] {
  if (typeof raw !== 'string') return undefined
  const chip = raw.trim()
  if (!chip) return undefined
  if (chip === '24h plan' || chip === '72h plan') return chip
  if (/^72h plan · day [1-3]$/i.test(chip)) return chip
  return undefined
}

function asTicketSplits(
  raw: ActivityEventDoc['ticketSplits']
): ActivityItem['ticketSplits'] {
  if (!Array.isArray(raw) || !raw.length) return undefined
  const rows = raw.flatMap((row) => {
    const cardId = Number(row?.cardId)
    const amountZar = Number(row?.amountZar)
    const bankShort = typeof row?.bankShort === 'string' ? row.bankShort : ''
    if (!(cardId > 0) || !(amountZar > 0) || !bankShort) return []
    return [{ cardId, amountZar, bankShort }]
  })
  return rows.length ? rows : undefined
}

function asTicketPath(raw: ActivityEventDoc['ticketPath']): ActivityItem['ticketPath'] {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tickets) || !raw.tickets.length) {
    return undefined
  }
  const tickets = raw.tickets.map((row) => ({
    timeLabel: typeof row?.timeLabel === 'string' ? row.timeLabel : null,
  }))
  return { tickets }
}

function asDeskTable(raw: ActivityEventDoc['deskTable']): ActivityItem['deskTable'] {
  if (!raw || !Array.isArray(raw.columns) || !Array.isArray(raw.rows)) return undefined
  const columns = raw.columns.filter((cell): cell is string => typeof cell === 'string')
  const rows = raw.rows.flatMap((row) => {
    if (!row || typeof row !== 'object') return []
    const cells = Array.isArray((row as { cells?: unknown }).cells)
      ? ((row as { cells: unknown[] }).cells.filter((cell): cell is string => typeof cell === 'string'))
      : []
    return cells.length ? [{ cells }] : []
  })
  if (!columns.length || !rows.length) return undefined
  return {
    id: typeof raw.id === 'string' ? raw.id : 'table',
    title: typeof raw.title === 'string' ? raw.title : '',
    columns,
    rows,
  }
}

function asDeskChart(raw: ActivityEventDoc['deskChart']): ActivityItem['deskChart'] {
  if (!raw || !Array.isArray(raw.series)) return undefined
  const series = raw.series.flatMap((row) => {
    if (!row || typeof row !== 'object') return []
    const item = row as { label?: unknown; points?: unknown }
    if (typeof item.label !== 'string' || !Array.isArray(item.points)) return []
    const points = item.points.flatMap((point) => {
      if (!point || typeof point !== 'object') return []
      const cell = point as { label?: unknown; value?: unknown }
      if (typeof cell.label !== 'string' || typeof cell.value !== 'number' || !Number.isFinite(cell.value)) {
        return []
      }
      return [{ label: cell.label, value: cell.value }]
    })
    return points.length ? [{ label: item.label, points }] : []
  })
  if (!series.length) return undefined
  return {
    id: typeof raw.id === 'string' ? raw.id : 'chart',
    title: typeof raw.title === 'string' ? raw.title : '',
    unit: raw.unit === 'MZN' ? 'MZN' : 'ZAR',
    series,
  }
}

function createdAtMs(value: ActivityEventDoc['createdAt']): number {
  if (!value) return Date.now()
  if (typeof (value as Timestamp).toMillis === 'function') {
    return (value as Timestamp).toMillis()
  }
  return Date.now()
}

function avatarUrlForEvent(data: ActivityEventDoc): string | undefined {
  const bank = bankTileForTitle(data.title)
  if (bank) return bank.src
  if (data.avatarKind === 'convert_zar') return TASK_AVATARS.convertZar
  if (data.avatarKind === 'convert_mzn') return TASK_AVATARS.convertMzn
  if (data.avatarKind === 'cash_agent_exchange') return TASK_AVATARS.cashAgent
  if (data.avatarKind === 'zar_withdrawn') return TASK_AVATARS.withdraw
  if (data.avatarKind === 'mzn_deposited' || data.avatarKind === 'proof_of_payment') {
    return TASK_AVATARS.deposit
  }
  if (data.kind === 'CONVERSION_INSTRUCTED') return conversionAvatar(data.amountCurrency)
  if (
    data.kind === 'WEEKLY_SETTLEMENT_STATEMENT' ||
    data.kind === 'MONTHLY_SETTLEMENT_STATEMENT'
  ) {
    return TASK_AVATARS.convertZar
  }
  if (
    data.kind === 'CONVERSION_ROUTING_INSTRUCTION' ||
    data.kind === 'EN_ROUTE_BOOKED' ||
    data.kind === 'EN_ROUTE_CLEARED' ||
    (typeof data.deskStep === 'number' && data.deskStep >= 1 && data.deskStep <= 6)
  ) {
    return DESK_TEAM[deskAgentFor(data)].avatar
  }
  if (
    data.kind === 'DEPOSIT_PROOF_PENDING' ||
    data.kind === 'DEPOSIT_PROOF_FAILED' ||
    data.kind === 'EXTERNAL_DEPOSIT_CONFIRMED' ||
    data.kind === 'DEPOSIT_CREDITED'
  ) {
    return TASK_AVATARS.deposit
  }
  if (data.kind === 'WITHDRAWAL_INSTRUCTED' || data.kind === 'BANK_TRANSFER_CONFIRMED') {
    return TASK_AVATARS.withdraw
  }
  return undefined
}

export function activityEventToItem(eventId: string, data: ActivityEventDoc): ActivityItem {
  const actorType =
    data.actorType === 'ai_manager' ||
    data.avatarKind === 'zar_withdrawn' ||
    data.avatarKind === 'mzn_deposited' ||
    data.avatarKind === 'proof_of_payment' ||
    data.kind === 'BANK_TRANSFER_CONFIRMED' ||
    data.kind === 'WITHDRAWAL_INSTRUCTED' ||
    data.kind === 'EXTERNAL_DEPOSIT_CONFIRMED' ||
    data.kind === 'CONVERSION_INSTRUCTED' ||
    data.kind === 'CONVERSION_ROUTING_INSTRUCTION' ||
    data.kind === 'WEEKLY_SETTLEMENT_STATEMENT' ||
    data.kind === 'MONTHLY_SETTLEMENT_STATEMENT' ||
    data.avatarKind === 'convert_mzn' ||
    data.avatarKind === 'convert_zar' ||
    data.avatarKind === 'cash_agent_exchange' ||
    data.kind === 'DEPOSIT_PROOF_PENDING' ||
    data.kind === 'DEPOSIT_PROOF_FAILED' ||
    data.kind === 'DEPOSIT_CREDITED'
      ? 'ai'
      : data.actorType === 'counterparty'
        ? 'counterparty'
        : 'user'

  return {
    id: data.id || data.txId || eventId,
    kind: data.kind,
    actor: {
      type: actorType,
      name:
        data.kind === 'CONVERSION_ROUTING_INSTRUCTION'
          ? DESK_TEAM[deskAgentFor(data)].name
          : data.kind === 'WEEKLY_SETTLEMENT_STATEMENT' || data.kind === 'MONTHLY_SETTLEMENT_STATEMENT'
            ? '$ariel'
            : actorType === 'ai'
              ? 'Ama'
              : undefined,
      avatarUrl: avatarUrlForEvent(data),
    },
    title: data.title || 'Activity',
    body: data.body || undefined,
    amount: data.amountCurrency && typeof data.amountValue === 'number'
      ? {
          currency: data.amountCurrency,
          value: Math.abs(data.amountValue),
          sign: data.amountSign === 'credit' ? 'credit' : 'debit',
        }
      : undefined,
    createdAt: createdAtMs(data.createdAt),
    txId: data.txId,
    hasDownloadButton: data.hasDownloadButton === true,
    invoiceId:
      typeof data.invoiceId === 'string' && data.invoiceId.trim() ? data.invoiceId.trim() : undefined,
    invoiceStoragePath:
      typeof data.invoiceStoragePath === 'string' && data.invoiceStoragePath.trim()
        ? data.invoiceStoragePath.trim()
        : undefined,
    invoicePackId:
      typeof data.invoicePackId === 'string' && data.invoicePackId.trim()
        ? data.invoicePackId.trim()
        : undefined,
    invoiceZipStoragePath:
      typeof data.invoiceZipStoragePath === 'string' && data.invoiceZipStoragePath.trim()
        ? data.invoiceZipStoragePath.trim()
        : undefined,
    invoiceZipFilename:
      typeof data.invoiceZipFilename === 'string' && data.invoiceZipFilename.trim()
        ? data.invoiceZipFilename.trim()
        : undefined,
    invoiceIds: Array.isArray(data.invoiceIds)
      ? data.invoiceIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : undefined,
    proofZipStoragePath:
      typeof data.proofZipStoragePath === 'string' && data.proofZipStoragePath.trim()
        ? data.proofZipStoragePath.trim()
        : undefined,
    proofZipFilename:
      typeof data.proofZipFilename === 'string' && data.proofZipFilename.trim()
        ? data.proofZipFilename.trim()
        : undefined,
    deskHidden: data.deskHidden === true,
    deskSubsumedIntoPlan: data.deskSubsumedIntoPlan === true,
    deskSubsumedAtMs:
      typeof data.deskSubsumedAtMs === 'number' && data.deskSubsumedAtMs > 0
        ? data.deskSubsumedAtMs
        : undefined,
    avatarKind: data.avatarKind,
    status: data.status,
    dropdownTitle: data.dropdownTitle,
    dropdownBody: data.dropdownBody,
    testRunId: data.testRunId,
    cycleNumber: data.cycleNumber,
    routingAction: data.routingAction,
    deskSpeaker:
      data.deskSpeaker === 'leo' || data.deskSpeaker === 'amina' || data.deskSpeaker === 'sam'
        ? data.deskSpeaker
        : undefined,
    pairedAmountValue: data.pairedAmountValue,
    feedbackAck: typeof data.feedbackAck === 'string' ? data.feedbackAck : undefined,
    routingBlocked: data.routingBlocked === true,
    awaitingConfirm:
      data.status === 'superseded' ||
      data.status === 'completed' ||
      data.status === 'cancelled' ||
      data.status === 'pending_mzn'
        ? false
        : data.awaitingConfirm === false
          ? false
          : data.awaitingConfirm === true || data.status === 'awaiting_execution',
    routingRevision: data.routingRevision === true,
    userReply: typeof data.userReply === 'string' && data.userReply.trim() ? data.userReply.trim() : undefined,
    userRepliedAt: data.userRepliedAt ? createdAtMs(data.userRepliedAt) : undefined,
    proposalId: typeof data.proposalId === 'string' && data.proposalId.trim() ? data.proposalId.trim() : undefined,
    awaitingProposalAccept: data.awaitingProposalAccept === true && data.status !== 'cancelled' && data.status !== 'accepted',
    pursueLabel: typeof data.pursueLabel === 'string' && data.pursueLabel.trim() ? data.pursueLabel.trim() : undefined,
    optionCount: typeof data.optionCount === 'number' ? data.optionCount : undefined,
    recommendedOptionId:
      typeof data.recommendedOptionId === 'string' && data.recommendedOptionId.trim()
        ? data.recommendedOptionId.trim()
        : undefined,
    startNextRun: data.startNextRun === true,
    deskTable: asDeskTable(data.deskTable),
    deskChart: asDeskChart(data.deskChart),
    routingStepMessage: parseRoutingStepMessage(data.routingStepMessage) || undefined,
    deskSentence: typeof data.deskSentence === 'string' && data.deskSentence.trim() ? data.deskSentence.trim() : undefined,
    deskStatusChip:
      typeof data.deskStatusChip === 'string' && data.deskStatusChip.trim()
        ? data.deskStatusChip.trim()
        : undefined,
    deskPendingChip:
      typeof data.deskPendingChip === 'string' && data.deskPendingChip.trim()
        ? data.deskPendingChip.trim()
        : undefined,
    deskNextFooter:
      typeof data.deskNextFooter === 'string' && data.deskNextFooter.trim()
        ? data.deskNextFooter.trim()
        : undefined,
    deskPlanChip: asDeskPlanChip(data.deskPlanChip),
    deskStep: typeof data.deskStep === 'number' && data.deskStep > 0 ? data.deskStep : undefined,
    simulated: data.simulated === true,
    planRunId: typeof data.planRunId === 'string' && data.planRunId.trim() ? data.planRunId.trim() : undefined,
    deskAdvanceDay:
      typeof data.deskAdvanceDay === 'number' && data.deskAdvanceDay > 0
        ? data.deskAdvanceDay
        : undefined,
    deskLedgerRows: asDeskLedgerRows(data.deskLedgerRows),
    deskPipes: asDeskPipes(data.deskPipes),
    deskPipeCaption:
      typeof data.deskPipeCaption === 'string' && data.deskPipeCaption.trim()
        ? data.deskPipeCaption.trim()
        : undefined,
    liquidNowMode:
      data.liquidNowMode === 'full' || data.liquidNowMode === 'partial' || data.liquidNowMode === 'none'
        ? data.liquidNowMode
        : undefined,
    mznResidual: typeof data.mznResidual === 'number' ? data.mznResidual : undefined,
    mznConverted: typeof data.mznConverted === 'number' ? data.mznConverted : undefined,
    fundTargetMzn: typeof data.fundTargetMzn === 'number' ? data.fundTargetMzn : undefined,
    fundTargetZar: typeof data.fundTargetZar === 'number' ? data.fundTargetZar : undefined,
    deskSteps: asStringList(data.deskSteps),
    deskNote:
      typeof data.deskNote === 'string' && data.deskNote.trim() ? data.deskNote.trim() : undefined,
    deskNoteAlt:
      typeof data.deskNoteAlt === 'string' && data.deskNoteAlt.trim()
        ? data.deskNoteAlt.trim()
        : undefined,
    fundAccountNumber:
      typeof data.fundAccountNumber === 'string' && data.fundAccountNumber.trim()
        ? data.fundAccountNumber.trim()
        : undefined,
    paymentReference:
      typeof data.paymentReference === 'string' && data.paymentReference.trim()
        ? data.paymentReference.trim()
        : undefined,
    deskBankEmailRound: asBankEmailRound(data.deskBankEmailRound),
    deskBankExpectedReplies: asBankExpectedReplies(data.deskBankExpectedReplies),
    orderLedger:
      data.orderLedger && typeof data.orderLedger === 'object'
        ? (data.orderLedger as ActivityItem['orderLedger'])
        : undefined,
    ticketSplits: asTicketSplits(data.ticketSplits),
    earliestAttemptAt:
      typeof data.earliestAttemptAt === 'string' && data.earliestAttemptAt.trim()
        ? data.earliestAttemptAt.trim()
        : undefined,
    ticketPath: asTicketPath(data.ticketPath),
    operatingPolicyVersion:
      typeof data.operatingPolicyVersion === 'string' ? data.operatingPolicyVersion : undefined,
    operatingBrief:
      data.operatingBrief && typeof data.operatingBrief === 'object'
        ? (data.operatingBrief as ActivityItem['operatingBrief'])
        : undefined,
    liquidityLive: data.liquidityLive === true,
    liquidityChanges: Array.isArray(data.liquidityChanges)
      ? data.liquidityChanges.filter((line): line is string => typeof line === 'string')
      : undefined,
    liquidityReport: asLiquidityReport(data.liquidityReport),
    routingPlan: asRoutingPlan(data.routingPlan),
    payoutBankTag:
      typeof data.payoutBankTag === 'string' && data.payoutBankTag.trim()
        ? data.payoutBankTag.trim()
        : undefined,
    payoutCumulativeZar:
      typeof data.payoutCumulativeZar === 'number' && Number.isFinite(data.payoutCumulativeZar)
        ? data.payoutCumulativeZar
        : undefined,
    payoutScheduled: data.payoutScheduled === true,
    payoutPaidAtMs:
      typeof data.payoutPaidAtMs === 'number' && data.payoutPaidAtMs > 0
        ? data.payoutPaidAtMs
        : undefined,
    payoutArrivedAtMs:
      typeof data.payoutArrivedAtMs === 'number' && data.payoutArrivedAtMs > 0
        ? data.payoutArrivedAtMs
        : undefined,
    liquidCycleKey:
      typeof data.liquidCycleKey === 'string' && data.liquidCycleKey.trim()
        ? data.liquidCycleKey.trim()
        : undefined,
  }
}

export function subscribeToActivityEvents(
  onChange: (items: ActivityItem[]) => void,
  options?: { onNew?: (items: ActivityItem[]) => void }
): Unsubscribe {
  const auth = getFirebaseAuth()
  let eventsUnsub: Unsubscribe | null = null
  let activeUid: string | null = null

  const listen = (uid: string) => {
    if (activeUid === uid && eventsUnsub) return
    eventsUnsub?.()
    activeUid = uid
    let hydrated = false
    const eventsRef = query(
      collection(getFirestoreDb(), 'users', uid, 'activityEvents'),
      orderBy('createdAt', 'desc'),
      // Cycle steps used to exhaust 160 and push payments / bank notices off the desk.
      limit(480)
    )
    eventsUnsub = onSnapshot(
      eventsRef,
      (snap) => {
        const items = snap.docs.map((docSnap) =>
          activityEventToItem(docSnap.id, docSnap.data() as ActivityEventDoc)
        )
        onChange(items)
        if (!hydrated) {
          hydrated = true
          return
        }
        const added = snap
          .docChanges()
          .filter((change) => change.type === 'added')
          .map((change) =>
            activityEventToItem(change.doc.id, change.doc.data() as ActivityEventDoc)
          )
        if (added.length) options?.onNew?.(added)
      },
      (error) => {
        console.error('[Activity] Failed to subscribe to activityEvents:', error)
        onChange([])
      }
    )
  }

  if (auth.currentUser?.uid) {
    listen(auth.currentUser.uid)
  }

  const authUnsub = auth.onAuthStateChanged((user) => {
    if (!user) {
      eventsUnsub?.()
      eventsUnsub = null
      activeUid = null
      onChange([])
      return
    }
    listen(user.uid)
  })

  return () => {
    authUnsub()
    eventsUnsub?.()
  }
}
