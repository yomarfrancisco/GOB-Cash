import type { ActivityItem } from '@/store/activity'
import { bankTileForBankName } from '@/lib/activity/bankTiles'
import {
  formatDeskMajorMzn,
  formatDeskMajorZar,
  parseDeskMoneyToken,
} from '@/lib/desk/deskMoneyFormat'
import { formatPayInDayLabel, resolvePayInShortId } from '@/lib/desk/payInRef'
import { shortBankLabel } from '@/lib/notifications/mznReceivedRowStates'
import { sastParts } from '@/lib/routing/routingTime'

export const POP_ISSUER_LEGAL =
  'Econometrica (Pty) Ltd · FSP 52815 · Reg. 2026/785154/07'
export const POP_SUPPORT_EMAIL = 'info@mozpaga.xyz'

export type PayoutProofPart = {
  no: number
  paidAtLabel: string
  amountZar: number
  amountLabel: string
}

export type PayoutProofFields = {
  proofId: string
  documentNo: string
  issuedAtLabel: string
  statusLabel: string
  payoutAmountZar: number
  payoutAmountLabel: string
  beneficiaryName: string
  payoutBankName: string
  payoutBankSlug: string
  payoutAccountLast4: string
  paidAtLabel: string
  payinAmountMzn: number | null
  payinAmountLabel: string
  payerName: string
  payinBankName: string
  payinBankSlug: string
  receivedAtLabel: string
  settlementTimeLabel: string | null
  paymentReference: string | null
  payinId: string | null
  partNo: number
  partTotal: number
  fxRateLabel: string | null
  feesLine: string
  payoutMethod: string
  /** Bank's own confirmation id — omit from PDF when null. */
  bankConfirmationRef: string | null
  parts: PayoutProofPart[] | null
  verifyPath: string
  verifyUrl: string
  verifyUrlDisplay: string
  issuerLegalLine: string
  supportContact: string
}

const MON = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

function formatIssuedAt(ms: number): string {
  const p = sastParts(ms)
  const hh = String(p.hour).padStart(2, '0')
  const mm = String(p.minute).padStart(2, '0')
  return `${p.day} ${MON[p.month - 1]} ${p.year}, ${hh}:${mm} SAST`
}

function formatPaidAt(ms: number): string {
  const p = sastParts(ms)
  const hh = String(p.hour).padStart(2, '0')
  const mm = String(p.minute).padStart(2, '0')
  return `${p.day} ${MON[p.month - 1]} ${p.year} · ${hh}:${mm}`
}

function last4FromBankTag(tag: string): string {
  const digits = tag.replace(/\D/g, '')
  if (digits.length >= 4) return digits.slice(-4)
  const m = tag.match(/[·•.]{1,2}\s*(\d{2,4})\b/)
  return m?.[1] || '····'
}

function bankNameFromTag(tag: string): string {
  const raw = tag.split(/[·•.]/)[0]?.trim() || tag.trim() || 'Bank'
  return shortBankLabel(raw) || raw
}

function bankSlugFromName(name: string): string {
  const tile = bankTileForBankName(name)
  const src = tile?.src || '/assets/banks/bank-generic.png'
  const m = src.match(/bank-([a-z0-9]+)/i)
  const slug = (m?.[1] || 'generic').toLowerCase()
  if (slug === 'pos') return 'generic'
  return slug
}

function bankTileSrc512(slug: string): string {
  const clean = slug.replace(/[^a-z0-9-]/gi, '') || 'generic'
  return `/assets/banks/bank-${clean}-512.png`
}

export function payoutProofBankTileSrc(slug: string): string {
  return bankTileSrc512(slug)
}

function resolveZarPaid(item: ActivityItem): number {
  const rows = item.deskLedgerRows || []
  const fromAmount =
    typeof item.amount?.value === 'number' && item.amount.value > 0
      ? Math.abs(item.amount.value)
      : null
  const fromRow = parseDeskMoneyToken(rows.find((row) => /^paid$/i.test(row.label))?.value)
  const fromCumulative = Number(item.payoutCumulativeZar || 0)
  return fromAmount ?? fromRow ?? (fromCumulative > 0 ? fromCumulative : 0)
}

function resolveBankTag(item: ActivityItem): string {
  const rows = item.deskLedgerRows || []
  const toRow = rows.find((row) => /^to$/i.test(row.label))?.value?.trim()
  const bankPipe = item.deskPipes?.find((pipe) => pipe.tone === 'bank' || pipe.id === 'bank')
  return (
    String(item.payoutBankTag || '').trim() ||
    toRow ||
    bankPipe?.title?.trim() ||
    'Your bank'
  )
}

function settlementLabel(item: ActivityItem): string | null {
  const arrivedAtMs =
    typeof item.payoutArrivedAtMs === 'number' && item.payoutArrivedAtMs > 0
      ? item.payoutArrivedAtMs
      : 0
  const paidAtMs =
    typeof item.payoutPaidAtMs === 'number' && item.payoutPaidAtMs > 0
      ? item.payoutPaidAtMs
      : typeof item.createdAt === 'number'
        ? item.createdAt
        : 0
  if (!(arrivedAtMs > 0) || !(paidAtMs > arrivedAtMs)) return null
  const totalMin = Math.round((paidAtMs - arrivedAtMs) / 60_000)
  if (totalMin < 60) return `${Math.max(1, totalMin)} min`
  return `${Math.max(1, Math.round(totalMin / 60))} h`
}

function siblingPaidParts(
  item: ActivityItem,
  feed: ActivityItem[] | null | undefined
): ActivityItem[] {
  if (!feed?.length) return [item]
  const payIn = resolvePayInShortId(item, feed)
  const siblings = feed
    .filter((row) => {
      if (row.routingAction === 'payout_confirmed') return true
      if (row.routingAction !== 'daily_liquid_zar_payout') return false
      if (row.payoutScheduled === true) return false
      return !/^scheduled$/i.test(String(row.deskPendingChip || ''))
    })
    .filter((row) => {
      if (!payIn) return row.id === item.id
      return resolvePayInShortId(row, feed) === payIn
    })
    .sort(
      (a, b) =>
        (typeof a.payoutPaidAtMs === 'number' ? a.payoutPaidAtMs : a.createdAt || 0) -
        (typeof b.payoutPaidAtMs === 'number' ? b.payoutPaidAtMs : b.createdAt || 0)
    )
  return siblings.length ? siblings : [item]
}

export type PayoutProofExtras = {
  beneficiaryName?: string | null
  payerName?: string | null
  payinAmountMzn?: number | null
  receivedAtMs?: number | null
  fxRate?: number | null
  paymentReference?: string | null
  /** Receiving bank's own confirmation / statement id — not our tx id. */
  bankConfirmationRef?: string | null
  origin?: string
}

export function buildPayoutProofFields(
  item: ActivityItem,
  feed: ActivityItem[] | null | undefined,
  extras: PayoutProofExtras = {}
): PayoutProofFields {
  const bankTag = resolveBankTag(item)
  const payoutBankName = bankNameFromTag(bankTag)
  const payoutBankSlug = bankSlugFromName(payoutBankName)
  const last4 = last4FromBankTag(bankTag)
  const paidAtMs =
    typeof item.payoutPaidAtMs === 'number' && item.payoutPaidAtMs > 0
      ? item.payoutPaidAtMs
      : typeof item.createdAt === 'number'
        ? item.createdAt
        : Date.now()
  const siblings = siblingPaidParts(item, feed)
  const partTotal = siblings.length
  const partNo = Math.max(1, siblings.findIndex((row) => row.id === item.id) + 1)
  const zarPaid = resolveZarPaid(item)
  const payinId = resolvePayInShortId(item, feed)
  const paymentReference =
    extras.paymentReference ||
    String(item.paymentReference || '').trim() ||
    null
  const payinMzn =
    typeof extras.payinAmountMzn === 'number' && extras.payinAmountMzn > 0
      ? extras.payinAmountMzn
      : null
  const receivedMs =
    typeof extras.receivedAtMs === 'number' && extras.receivedAtMs > 0
      ? extras.receivedAtMs
      : typeof item.payoutArrivedAtMs === 'number' && item.payoutArrivedAtMs > 0
        ? item.payoutArrivedAtMs
        : null
  const rate =
    typeof extras.fxRate === 'number' && extras.fxRate > 0
      ? extras.fxRate
      : typeof item.routingPlan?.rate === 'number' && item.routingPlan.rate > 0
        ? item.routingPlan.rate
        : null

  const proofId = String(item.txId || item.id || `pop-${paidAtMs}`).replace(/[^\w-]+/g, '').slice(0, 64)
  const documentNo = payinId
    ? `POP-${payinId}${partTotal > 1 ? `-${partNo}` : ''}`
    : `POP-${proofId.slice(-8).toUpperCase()}`

  const origin = (extras.origin || 'https://www.mozpaga.xyz').replace(/\/$/, '')
  const verifyPath = `/v/${proofId}`
  const verifyUrl = `${origin}${verifyPath}`
  const verifyUrlDisplay = verifyUrl.replace(/^https?:\/\//, '')

  const parts: PayoutProofPart[] | null =
    partTotal > 1
      ? siblings.map((row, idx) => {
          const ms =
            typeof row.payoutPaidAtMs === 'number' && row.payoutPaidAtMs > 0
              ? row.payoutPaidAtMs
              : typeof row.createdAt === 'number'
                ? row.createdAt
                : paidAtMs
          const amt = resolveZarPaid(row)
          return {
            no: idx + 1,
            paidAtLabel: formatPaidAt(ms),
            amountZar: amt,
            amountLabel: formatDeskMajorZar(amt),
          }
        })
      : null

  const bankConfirmationRef = String(extras.bankConfirmationRef || '').trim() || null

  return {
    proofId,
    documentNo,
    issuedAtLabel: formatIssuedAt(Date.now()),
    statusLabel: 'Paid',
    payoutAmountZar: zarPaid,
    payoutAmountLabel: formatDeskMajorZar(zarPaid),
    beneficiaryName: String(extras.beneficiaryName || '').trim() || 'Account holder',
    payoutBankName,
    payoutBankSlug,
    payoutAccountLast4: last4,
    paidAtLabel: formatPaidAt(paidAtMs),
    payinAmountMzn: payinMzn,
    payinAmountLabel: payinMzn != null ? formatDeskMajorMzn(payinMzn) : '—',
    payerName: String(extras.payerName || '').trim() || 'You',
    payinBankName: 'Moza Banco',
    payinBankSlug: 'moza',
    receivedAtLabel: receivedMs
      ? `${formatPayInDayLabel(receivedMs)} · ${formatPaidAt(receivedMs).split(' · ')[1] || ''}`
      : formatPayInDayLabel(paidAtMs),
    settlementTimeLabel: settlementLabel(item),
    paymentReference,
    payinId,
    partNo,
    partTotal,
    fxRateLabel:
      rate != null
        ? `R 1 = Mt ${rate.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}`
        : null,
    feesLine: 'Included in the rate',
    payoutMethod: 'Real-time clearing (RTC)',
    bankConfirmationRef,
    parts,
    verifyPath,
    verifyUrl,
    verifyUrlDisplay,
    issuerLegalLine: POP_ISSUER_LEGAL,
    supportContact: POP_SUPPORT_EMAIL,
  }
}

/** Public payload stored for the verify page (no full account number). */
export type PublicPayoutProofRecord = {
  id: string
  documentNo: string
  statusLabel: string
  payoutAmountLabel: string
  payoutAmountZar: number
  beneficiaryName: string
  payoutBankName: string
  payoutAccountLast4: string
  paidAtLabel: string
  paymentReference: string | null
  payinId: string | null
  partNo: number
  partTotal: number
  issuedAtMs: number
}
