'use client'

import { useMemo, useEffect, useState, useRef, useCallback } from 'react'
import Image from 'next/image'
import { Check, Clock, Download, ExternalLink, X } from 'lucide-react'
import { DeskLampIcon } from '@/components/icons/DeskLampIcon'
import { EarnModeMark, earnHeaderMarkWidth } from '@/components/icons/EarnModeMark'
import {
  BINANCE_HEADER_TRIAL_ACTIVE,
  getBinanceHeaderTrialChrome,
  isBinanceHeaderTrialActive,
} from '@/lib/trial/binanceHeaderTrial'
import { useActivityStore, type ActivityItem } from '@/store/activity'
import { subscribeToActivityEvents } from '@/lib/activity/activityEvents'
import {
  downloadConversionProof,
  downloadMonthlySettlementProof,
  downloadWeeklySettlementProof,
  downloadSettlementInvoice,
  admin_submitConversionRoutingFeedback,
  admin_exitDeskPlan,
  desk_submitPayoutBankDetails,
} from '@/lib/transactions/clientFunctions'
import { downloadPayoutProofPdf } from '@/lib/notifications/payoutProofPdf'
import { isConversionInFlight } from '@/lib/transactions/submitInternalConversion'
import {
  markDeskKeypadOffered,
  openDeskKeypad,
  routingKeypadOfferKey,
  wasDeskKeypadOffered,
} from '@/lib/desk/openDeskKeypad'
import { startSupplyUsdcWithPhantom } from '@/lib/vault/supplyUsdcClient'
import { useDeskChromeStore } from '@/store/deskChrome'
import { useEarnAgentStore } from '@/store/earnAgent'
import { useRoutingAiStore } from '@/store/routingAi'
import { EarnVaultVisual } from '@/components/notifications/EarnVaultVisual'
import { AiOfferMessage } from '@/components/notifications/AiOfferMessage'
import { YourAiPage } from '@/components/notifications/YourAiPage'
import { AgentHeaderButton } from '@/components/notifications/AgentHeaderButton'
import { AiDeskToast } from '@/components/notifications/AiDeskToast'
import { AiConnectSheet } from '@/components/notifications/AiConnectSheet'
import { SignPhantomSiwsSheet } from '@/components/notifications/SignPhantomSiwsSheet'
import { RoutingAiConnectedFeed } from '@/components/notifications/RoutingAiConnectedFeed'
import { DESK_AI_HOLD_CONVERT_ENABLED } from '@/config/featureFlags'
import { useRoutingPlaybackStore } from '@/store/routingPlayback'
import { useAuthStore } from '@/store/auth'
import { formatRelativeShort } from '@/lib/formatRelativeTime'
import { parseRoutingAssignmentsFromBody } from '@/lib/routing/interpretAdminFeedback'
import { conversionAvatar, TASK_AVATARS } from '@/lib/activity/taskAvatars'
import { bankTileForItem } from '@/lib/activity/bankTiles'
import {
  DESK_TEAM,
  deskAgentFor,
  addressedDeskAgent,
  isDeskVoiceItem,
} from '@/lib/desk/threadModel'
import { DESK_CATCHUP_MS, useProgressiveReveal } from '@/lib/desk/useProgressiveReveal'
import { useDeskSpeakerStore } from '@/store/deskSpeaker'
import { useDeskFocusStore } from '@/store/deskFocus'
import { useDeskPlanStore } from '@/store/deskPlan'
import {
  displayDeskBody,
  displayDeskTitle,
  enrichRecycleBodyWithLiveCost,
  enrichSendBodyWithLiveSpread,
  executedPillLabel,
} from '@/lib/desk/deskCopy'
import { useFxRates } from '@/lib/exchangeRates/useFxRates'
import {
  isUserPlaceholderAvatar,
  MOZPAGA_ADMIN_AVATAR,
  resolveAdminAvatarUrl,
  USER_PLACEHOLDER_AVATAR,
} from '@/lib/notifications/identityResolver'
import { useUserProfileStore } from '@/store/userProfile'
import Avatar from '@/components/Avatar'
import { useNotificationsStore } from '@/state/notifications'
import { useRouter } from 'next/navigation'
import { useIsAdminUser, useSignedInKycAccess } from '@/lib/restrictions'
import { prefetchDiditSdk, startDiditVerification } from '@/lib/startDiditVerification'
import styles from '@/app/activity/activity.module.css'
import listStyles from '@/components/Inbox/FinancialInboxListSheet.module.css'
import { DeskCardVisuals } from '@/components/notifications/DeskCardVisuals'
import {
  formatRoutingPlanDeskSentence,
  RoutingPlanSentence,
  routingPlanDisplayTitle,
} from '@/components/notifications/RoutingPlanVisual'
import {
  partEstimateDisplayTitle,
  partReroutedDisplayBody,
  partReroutedDisplayTitle,
  PayoutCompleteSentence,
  payoutCompleteDisplayTitle,
} from '@/components/notifications/DeskPartPosts'
import { formatPayInPartPill, formatPayInPlanPill } from '@/lib/desk/payInRef'
import {
  isFirstPaidOutMessage,
  PaidOutSentence,
  paidOutDisplayTitle,
  paidOutPartOrdinal,
} from '@/components/notifications/PaidOutStackVisual'
import {
  payingDisplayBankTag,
  payingDisplayTitle,
} from '@/components/notifications/FirstPayoutPayingVisual'
import {
  isMznReceivedNotice,
  MznReceivedSentence,
  mznReceivedDisplayTitle,
} from '@/components/notifications/MznReceivedVisual'
import {
  LiquidNowSentence,
  liquidNowDisplayTitle,
} from '@/components/notifications/LiquidNowConvertVisual'
import { CorridorMzToZa, CountryFlag, FLAG_ZA } from '@/components/notifications/DeskCorridorFlags'
import { bankTileForBankName } from '@/lib/activity/bankTiles'
import {
  isFirstPayoutRoutingDone,
  onFirstPayoutRoutingChange,
} from '@/lib/notifications/firstPayoutRoutingGate'
import {
  onPayoutCelebrationChange,
  shouldDeferDeskItemForPayoutSequence,
  paidOutHasResidualQueued,
  shouldHoldAiOfferAfterPaidOut,
} from '@/lib/notifications/payoutCelebration'
import {
  hasShownDeskAiOffer,
  markDeskAiOfferShown,
  onDeskAiOfferShownChange,
} from '@/lib/notifications/deskAiOfferOnce'
import { prefersReducedMotion } from '@/lib/notifications/mznReceivedRowStates'
import { getFirebaseAuth } from '@/lib/firebase'
import {
  formatYoureSetUpSentence,
  resolveYoureSetUpCumulativeZar,
} from '@/components/notifications/YoureSetUpVisual'
import { DeskEventGroupCard } from '@/components/notifications/DeskEventGroupCard'
import {
  fundIntroLine,
  fundIntroTitle,
  type FundIntroLocale,
} from '@/components/notifications/FundMznIntroCard'
import {
  FUND_MZN_ACCOUNTS,
  indexForFundAccountNumber,
} from '@/lib/notifications/fundMznAccounts'
import { DAILY_LIQUID_ZAR_CAP } from '@/lib/fx/transitDayClock'
import { SpeakerAvatar } from '@/components/notifications/SpeakerAvatar'
import { TypewriterText } from '@/components/desk/TypewriterText'
import { highlightDeskText } from '@/lib/desk/highlightDeskText'
import { groupDeskEvents } from '@/lib/desk/deskEventGroups'
import type { DeskAgent } from '@/lib/desk/threadModel'

const KYC_GATE_ID = 'kyc-desk-gate'

const ADMIN_AVATAR_PATH = MOZPAGA_ADMIN_AVATAR
const ACTIVITY_PAGE_SIZE = 16
/** First paint cap. A full 24h autonomous feed remount crashes iPhone Safari. */
const DESK_OPEN_MAX_ITEMS = 28

function TypewriterCompleteSignal({ onComplete }: { onComplete: () => void }) {
  useEffect(() => {
    onComplete()
  }, [onComplete])
  return null
}

function StatusChip({ label }: { label: string }) {
  return (
    <span className={styles.statusChip} aria-hidden={false}>
      <Check size={14} strokeWidth={2.6} aria-hidden />
      {label}
    </span>
  )
}

/** Board 52.2 — same pill: spinning pending → green saved. */
function PayoutAccountChip({ saved }: { saved: boolean }) {
  if (saved) {
    return (
      <span className={[styles.statusChip, styles.payoutAccountChip].join(' ')}>
        <Check size={14} strokeWidth={2.6} aria-hidden />
        Payout account saved
      </span>
    )
  }
  return (
    <span className={[styles.planChip, styles.pendingChip, styles.payoutAccountChip].join(' ')}>
      <span className={styles.pendingChipDot} aria-hidden />
      Needs your payout account
    </span>
  )
}

function ClockIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="10" cy="10" r="7.25" />
      <path d="M10 6.5V10l2.5 1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function parseDeskMznAmount(raw: string | undefined): number | null {
  if (!raw) return null
  const cleaned = raw.replace(/MZN/gi, '').replace(/\s/g, '').replace(/,/g, '')
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : null
}

function orderLedgerFailures(item: ActivityItem): string[] {
  const msg = item.routingStepMessage
  const ledger = item.orderLedger || msg?.orderLedger
  if (!ledger) return []
  const failures: string[] = []
  const spread = Math.round((ledger.mznAtSell - ledger.mznAtCost) * 100) / 100
  if (Math.abs(spread - ledger.spreadMzn) > 0.01) failures.push(`spread ${ledger.spreadMzn} ≠ sell−cost`)

  if (item.deskStep === 5) {
    const mznRow = (item.deskLedgerRows || []).find((row) => /mzn out/i.test(row.label))
    const shown = parseDeskMznAmount(mznRow?.value)
    if (shown == null) {
      failures.push('Step 5 missing MZN out / orderLedger')
    } else if (Math.abs(shown - ledger.mznAtCost) > 0.02) {
      failures.push(`Step 5 MZN out ${shown} ≠ mznAtCost ${ledger.mznAtCost}`)
    }
    const rateMatch = mznRow?.secondLine?.match(/(\d+\.\d{4})/)
    if (rateMatch && Math.abs(Number(rateMatch[1]) - ledger.costRate) > 0.00015) {
      failures.push(`Step 5 cost ${rateMatch[1]} ≠ ledger ${ledger.costRate.toFixed(4)}`)
    }
  }

  if (msg) {
    const card = msg.rails.find((r) => r.kind === 'card')
    const eft = msg.rails.find((r) => r.kind === 'eft')
    if (card && typeof ledger.cardZar === 'number' && Math.abs(card.total - ledger.cardZar) > 0.01) {
      failures.push(`card rail ${card.total} ≠ ledger ${ledger.cardZar}`)
    }
    if (card) {
      const zarSteps = card.steps.filter((s) => s.amountKind === 'ZAR')
      const firstZar = zarSteps.find((s) => /desk pack|swipe|swiped/i.test(s.title))
      if (firstZar && Math.abs(firstZar.amount - card.total) > 0.01) {
        failures.push(`card step ZAR ${firstZar.amount} ≠ rail ${card.total}`)
      }
    }
    if (eft && Array.isArray(ledger.eftTickets)) {
      const sum = ledger.eftTickets.reduce((s, t) => s + t.amount, 0)
      if (Math.abs(sum - eft.total) > 0.01) failures.push(`eft rail ${eft.total} ≠ tickets ${sum}`)
    }
    const client = Math.round(((card?.total || 0) + (eft?.total || 0)) * 100) / 100
    if (Math.abs(client - msg.clientTotal) > 0.01) failures.push(`client ${msg.clientTotal} ≠ card+eft`)
  }

  if (failures.length && typeof console !== 'undefined') {
    console.error('[OrderLedger]', item.id, failures.join('; '))
  }
  return failures
}

function isCopiedActivity(item: ActivityItem): boolean {
  return searchableText(item).includes('copied')
}

function groupByTimePeriod(items: ActivityItem[]) {
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const todayStart = startOfToday.getTime()
  const oneDay = 24 * 60 * 60 * 1000
  const yesterdayStart = todayStart - oneDay
  const last7DaysStart = todayStart - 7 * oneDay
  const last30DaysStart = todayStart - 30 * oneDay

  const today: typeof items = []
  const yesterday: typeof items = []
  const last7Days: typeof items = []
  const last30Days: typeof items = []
  const older: typeof items = []

  items.forEach((item) => {
    if (item.createdAt >= todayStart) {
      today.push(item)
    } else if (item.createdAt >= yesterdayStart) {
      yesterday.push(item)
    } else if (item.createdAt >= last7DaysStart) {
      last7Days.push(item)
    } else if (item.createdAt >= last30DaysStart) {
      last30Days.push(item)
    } else {
      older.push(item)
    }
  })

  return { today, yesterday, last7Days, last30Days, older }
}

function searchableText(item: ActivityItem): string {
  return `${item.title} ${item.body ?? ''} ${item.userReply ?? ''} ${item.actor.name ?? ''}`.toLowerCase()
}

/** Legacy dropdown notifications persisted a thin local copy of Firestore desk cards. */
function isRoutingToastShadow(item: ActivityItem): boolean {
  if (item.kind !== 'ai_trade') return false
  const title = displayDeskTitle(item.title) || item.title || ''
  return /^(Step\s*[1-6]\b|(?:Card\s+)?Swipe approved\b|EFT(?:\s*[·.•]| instructed\b)|Ask\s*[·.•]\s*Planned day\b|Simulate\s*[·.•]\s*Next\s+(?:24|72)h\b)/i.test(
    title
  )
}

function isDeskStepCard(item: ActivityItem): boolean {
  if (typeof item.deskStep === 'number' && item.deskStep >= 1 && item.deskStep <= 6) return true
  if (
    item.routingAction === 'step' ||
    item.routingAction === 'deploy' ||
    item.routingAction === 'replenish'
  ) {
    return true
  }
  const title = displayDeskTitle(item.title) || item.title || ''
  return /^Step\s*\d\b/i.test(title)
}

function isVaultUsdcReceived(item: ActivityItem): boolean {
  if (item.kind === 'VAULT_USDC_RECEIVED') return true
  // Legacy rows before deskHidden was set — still vault-only.
  return /\bUSDC\s+received\b/i.test(item.title || '')
}

function isStandaloneConversionPop(item: ActivityItem): boolean {
  if (item.deskHidden === true) return true
  if (isVaultUsdcReceived(item)) return true
  if (item.routingAction === 'pop_pack') return true
  // EN ROUTE book/clear must stay visible on $-Route (manual / capital-shock).
  if (item.kind === 'EN_ROUTE_BOOKED' || item.kind === 'EN_ROUTE_CLEARED') return false
  // Step 4/5 hosts are never conversion-pop noise, even under legacy titles.
  if (isDeskStepCard(item)) return false
  if (item.kind === 'CONVERSION_INSTRUCTED') return true
  if (item.kind === 'proof_of_payment') return true
  return /^(ZAR sold at SELL|ZAR sourced at COST)\b/i.test(item.title || '')
}

/** Paid-out cards folded into a multi-day plan stay visible briefly for the celebration beat. */
const SUBSUMED_PAID_OUT_GRACE_MS = 90_000

function isSubsumedPaidOutInGrace(item: ActivityItem): boolean {
  if (item.deskSubsumedIntoPlan !== true || item.deskHidden !== true) return false
  if (item.routingAction !== 'daily_liquid_zar_payout' && item.routingAction !== 'payout_confirmed') {
    return false
  }
  const paidAt =
    (typeof item.payoutPaidAtMs === 'number' && item.payoutPaidAtMs > 0
      ? item.payoutPaidAtMs
      : null) ??
    (typeof item.deskSubsumedAtMs === 'number' && item.deskSubsumedAtMs > 0
      ? item.deskSubsumedAtMs
      : null) ??
    (typeof item.createdAt === 'number' && item.createdAt > 0 ? item.createdAt : 0)
  if (!(paidAt > 0)) return false
  return Date.now() - paidAt < SUBSUMED_PAID_OUT_GRACE_MS
}

function isPaymentActivity(item: ActivityItem): boolean {
  // Vault USDC credits belong on the piggy / Earn feed, not the desk timeline.
  if (isVaultUsdcReceived(item)) return false
  if (item.deskHidden === true && !isSubsumedPaidOutInGrace(item)) return false
  // Conversion POPs live on Step 4/5 as a zip, not as extra bubbles.
  if (isStandaloneConversionPop(item)) return false
  // Desk Steps / Send / Recycle must always stay in the feed.
  if (isDeskStepCard(item)) return true
  // Capital-shock / keypad dropdown shadows (server may lag or MZN top-ups had no event).
  if (
    item.kind === 'ai_trade' &&
    /^(ZAR booked|ZAR added to the window|ZAR sourced at COST)\b/i.test(item.title || '')
  ) {
    return true
  }
  if (
    item.kind &&
    [
      'payment_sent',
      'payment_delivered',
      'payment_received',
      'proof_of_payment',
      'mzn_deposited',
      'zar_withdrawn',
      'WITHDRAWAL_INSTRUCTED',
      'BANK_TRANSFER_CONFIRMED',
      'EXTERNAL_DEPOSIT_CONFIRMED',
      'CONVERSION_INSTRUCTED',
      'CONVERSION_ROUTING_INSTRUCTION',
      'EN_ROUTE_BOOKED',
      'EN_ROUTE_CLEARED',
      'DESK_EVENT_GROUP',
      'WEEKLY_SETTLEMENT_STATEMENT',
      'MONTHLY_SETTLEMENT_STATEMENT',
      'DEPOSIT_PROOF_PENDING',
      'DEPOSIT_PROOF_FAILED',
      'DEPOSIT_CREDITED',
      'KYC_REQUIRED',
    ].includes(item.kind)
  ) {
    return true
  }
  const text = searchableText(item)
  return [
    'payment',
    'paid',
    'delivered',
    'received',
    'proof',
    'deposit',
    'deposited',
    'withdraw',
    'withdrawn',
    'confirmed',
    'transfer',
    'settlement',
    'statement',
    'recycle',
    'restock',
    'booked',
    'cleared',
  ].some((keyword) => text.includes(keyword))
}

function isWelcomeSignIn(item: ActivityItem): boolean {
  return /^signed in with (google|phone)$/i.test(item.title.trim())
}

function isKycGateItem(item: ActivityItem): boolean {
  return item.kind === 'KYC_REQUIRED' || item.id === KYC_GATE_ID
}

function buildKycGateItem(cta: 'Start KYC' | 'Update KYC', createdAt: number): ActivityItem {
  const started = cta === 'Update KYC'
  return {
    id: KYC_GATE_ID,
    kind: 'KYC_REQUIRED',
    actor: { type: 'ai', name: 'MozPaga', avatarUrl: ADMIN_AVATAR_PATH },
    title: 'Identity verification required',
    body: started
      ? 'Your KYC is not approved yet. Update your documents before adding liquidity or withdrawing. This desk will not continue until verification is complete.'
      : 'Add liquidity and withdrawals need a completed KYC check. Start verification to continue. This desk will not move money before that.',
    createdAt,
    kycAction: started ? 'update' : 'start',
    awaitingConfirm: false,
  }
}

function resolveTaskAvatar(item: ActivityItem): string {
  const bank = bankTileForItem({ title: displayDeskTitle(item.title) || item.title })
  if (bank) return bank.src
  // Live desk faces always win over stale actor.avatarUrl baked into Firestore docs.
  if (
    item.thinking ||
    item.kind === 'CONVERSION_ROUTING_INSTRUCTION' ||
    item.kind === 'EN_ROUTE_BOOKED' ||
    item.kind === 'EN_ROUTE_CLEARED' ||
    (typeof item.deskStep === 'number' && item.deskStep >= 1 && item.deskStep <= 6)
  ) {
    return DESK_TEAM[deskAgentFor(item)].avatar
  }
  if (item.avatarKind === 'convert_zar') return TASK_AVATARS.convertZar
  if (item.avatarKind === 'convert_mzn') return TASK_AVATARS.convertMzn
  if (item.avatarKind === 'cash_agent_exchange') return TASK_AVATARS.cashAgent
  if (isWelcomeSignIn(item) || isKycGateItem(item)) return ADMIN_AVATAR_PATH

  if (
    item.kind === 'CONVERSION_INSTRUCTED' ||
    item.kind === 'WEEKLY_SETTLEMENT_STATEMENT' ||
    item.kind === 'MONTHLY_SETTLEMENT_STATEMENT'
  ) {
    return item.kind === 'WEEKLY_SETTLEMENT_STATEMENT' ||
      item.kind === 'MONTHLY_SETTLEMENT_STATEMENT'
      ? TASK_AVATARS.convertZar
      : conversionAvatar(item.amount?.currency)
  }

  if (
    item.kind === 'proof_of_payment' ||
    item.kind === 'DEPOSIT_PROOF_PENDING' ||
    item.kind === 'DEPOSIT_PROOF_FAILED' ||
    item.kind === 'mzn_deposited' ||
    item.kind === 'EXTERNAL_DEPOSIT_CONFIRMED' ||
    item.kind === 'DEPOSIT_CREDITED'
  ) {
    return TASK_AVATARS.deposit
  }

  if (
    item.kind === 'zar_withdrawn' ||
    item.kind === 'WITHDRAWAL_INSTRUCTED' ||
    item.kind === 'BANK_TRANSFER_CONFIRMED'
  ) {
    return TASK_AVATARS.withdraw
  }

  if (
    item.kind === 'payment_delivered' ||
    item.kind === 'payment_received' ||
    item.kind === 'payment_sent'
  ) {
    return USER_PLACEHOLDER_AVATAR
  }

  const text = searchableText(item)
  if (text.includes('mzn') && (text.includes('deposit') || text.includes('deposited'))) {
    return TASK_AVATARS.deposit
  }
  if (text.includes('zar') && (text.includes('withdraw') || text.includes('withdrawn'))) {
    return TASK_AVATARS.withdraw
  }
  if (text.includes('delivered') || text.includes('received') || text.includes('sent') || text.includes('paid')) {
    return USER_PLACEHOLDER_AVATAR
  }
  return resolveAdminAvatarUrl(item.actor.avatarUrl || USER_PLACEHOLDER_AVATAR)
}

function isInvoiceDownloadItem(item: ActivityItem): boolean {
  return (
    item.routingAction === 'invoice' ||
    Boolean(item.invoiceId) ||
    Boolean(item.invoicePackId) ||
    Boolean(item.invoiceZipStoragePath)
  )
}

function isPopPackDownloadItem(item: ActivityItem): boolean {
  return item.routingAction === 'pop_pack' || Boolean(item.proofZipStoragePath)
}

function canDownloadProof(item: ActivityItem): boolean {
  if (isInvoiceDownloadItem(item)) {
    return (
      item.hasDownloadButton === true ||
      Boolean(item.invoiceId) ||
      Boolean(item.invoiceZipStoragePath)
    )
  }
  if (isPopPackDownloadItem(item)) {
    return item.hasDownloadButton === true || Boolean(item.proofZipStoragePath)
  }
  // Confirmed SA payout only — real PoP PDF, not the FX conversion stub.
  if (isPaidOutActivity(item)) {
    return item.hasDownloadButton === true || item.routingAction === 'payout_confirmed'
  }
  // Aggregate complete card: only when a packed zip already exists.
  if (item.routingAction === 'payout_complete') {
    return Boolean(item.proofZipStoragePath) || item.hasDownloadButton === true
  }
  if (!item.txId) return false
  return (
    item.hasDownloadButton === true ||
    item.kind === 'CONVERSION_INSTRUCTED' ||
    item.kind === 'WEEKLY_SETTLEMENT_STATEMENT' ||
    item.kind === 'MONTHLY_SETTLEMENT_STATEMENT'
  )
}

function isAwaitingRoutingItem(item: ActivityItem): boolean {
  return (
    item.kind === 'CONVERSION_ROUTING_INSTRUCTION' &&
    item.thinking !== true &&
    item.awaitingConfirm === true &&
    item.routingAction !== 'advice' &&
    item.routingAction !== 'proposal' &&
    item.status !== 'completed' &&
    item.status !== 'superseded' &&
    item.status !== 'cancelled'
  )
}

function isSequentialStepCard(item: ActivityItem | null | undefined): boolean {
  return item?.routingAction === 'step'
}

function isAskCard(item: ActivityItem): boolean {
  return item.routingAction === 'advice' || item.routingAction === 'proposal'
}

function isMznShortStepCard(item: ActivityItem): boolean {
  if (!isSequentialStepCard(item) || !isAwaitingRoutingItem(item)) return false
  if (!/^Step\s*3\b/i.test(item.title || '')) return false
  const text = `${item.body || ''}\n${item.dropdownBody || ''}`
  return /waiting for full mzn|still short on mzn|waiting on mzn/i.test(text)
}

function isRestockKeypadCard(item: ActivityItem): boolean {
  return (
    isAwaitingRoutingItem(item) &&
    item.routingBlocked !== true &&
    item.routingAction === 'replenish'
  )
}

/** Send / Restock cards that should animate the keypad during 1-day catch-up. */
function isCatchupKeypadCard(item: ActivityItem): boolean {
  if (item.thinking === true || item.routingBlocked === true) return false
  if (item.routingAction !== 'deploy' && item.routingAction !== 'replenish') return false
  return typeof item.amount?.value === 'number' && item.amount.value > 0
}

function openCatchupPlaybackKeypad(item: ActivityItem): boolean {
  if (item.routingAction === 'deploy') {
    const amountZAR = item.amount?.value
    if (!(typeof amountZAR === 'number') || amountZAR <= 0) return false
    return openDeskKeypad({
      destination: 'MZN',
      amountZAR,
      amountMZN: typeof item.pairedAmountValue === 'number' ? item.pairedAmountValue : 0,
      testRunId: item.testRunId,
      cycleNumber: item.cycleNumber,
      routingAction: 'deploy',
      playbackOnly: true,
    })
  }
  if (item.routingAction === 'replenish') {
    const amountMZN = item.amount?.value
    if (!(typeof amountMZN === 'number') || amountMZN <= 0) return false
    return openDeskKeypad({
      destination: 'ZAR',
      amountZAR: typeof item.pairedAmountValue === 'number' ? item.pairedAmountValue : 0,
      amountMZN,
      testRunId: item.testRunId,
      cycleNumber: item.cycleNumber,
      routingAction: 'replenish',
      playbackOnly: true,
    })
  }
  return false
}

function latestAwaitingRoutingId(items: ActivityItem[]): string | null {
  return items.find(isAwaitingRoutingItem)?.id ?? null
}

function confirmTargetForCard(item: ActivityItem): ActivityItem | null {
  if (isAskCard(item)) return null
  if (isAwaitingRoutingItem(item) && item.routingBlocked !== true) return item
  return null
}

function isPaidOutActivity(item: ActivityItem): boolean {
  if (item.routingAction === 'payout_confirmed') return true
  if (item.routingAction !== 'daily_liquid_zar_payout') return false
  if (item.payoutScheduled === true) return false
  if (/^scheduled$/i.test(String(item.deskPendingChip || ''))) return false
  return true
}

function ActivityItemCard({
  item,
  showRoutingActions,
  onRoutingAsk,
  onAcceptProposal,
  onDiscardProposal,
  lockDeskActions,
  animateEntrance,
  entranceSettled,
  onEntranceComplete,
  planBusy,
  catchupActive,
  planMode,
  showRealtime,
  onRealtime,
  liveSellMznPerZar,
  paidOutItems,
  latestYoureSetUpId,
  deskFeed,
}: {
  item: ActivityItem
  showRoutingActions: boolean
  onRoutingAsk: (item: ActivityItem, message: string) => Promise<void>
  onAcceptProposal: (item: ActivityItem) => Promise<void>
  onDiscardProposal: (item: ActivityItem) => Promise<void>
  lockDeskActions?: boolean
  animateEntrance?: boolean
  entranceSettled?: boolean
  onEntranceComplete?: (id: string) => void
  planBusy?: boolean
  catchupActive?: boolean
  planMode?: 'live' | 'planned'
  showRealtime?: boolean
  onRealtime?: () => void
  liveSellMznPerZar?: number | null
  paidOutItems?: ActivityItem[]
  latestYoureSetUpId?: string | null
  deskFeed?: ActivityItem[]
}) {
  const router = useRouter()
  const closeNotifications = useNotificationsStore((s) => s.closeNotifications)
  const profile = useUserProfileStore((s) => s.profile)
  const routingAiState = useRoutingAiStore((s) => s.aiState)
  const isCopied = isCopiedActivity(item)
  // Persist-only — never infer from planMode (bank notices must stay clean).
  const planChip = item.simulated === true && item.deskPlanChip ? item.deskPlanChip : null
  void planMode
  const sentence =
    item.deskSentence ||
    item.routingStepMessage?.summary ||
    ''
  const ledgerFailures =
    process.env.NODE_ENV !== 'production' ? orderLedgerFailures(item) : []
  const [downloadState, setDownloadState] = useState<'idle' | 'loading' | 'pressed'>('idle')
  const [confirmState, setConfirmState] = useState<'idle' | 'loading' | 'pressed'>('idle')
  const [proposalState, setProposalState] = useState<'idle' | 'accepting' | 'discarding'>('idle')
  const [startNextState, setStartNextState] = useState<'idle' | 'loading'>('idle')
  const [fundLocale, setFundLocale] = useState<FundIntroLocale>('en')
  const [fundAccountIdx, setFundAccountIdx] = useState(() =>
    indexForFundAccountNumber(item.fundAccountNumber)
  )
  const hasPayoutAccount = (profile.linkedBanks?.length || 0) > 0
  const inboundBank = FUND_MZN_ACCOUNTS[fundAccountIdx] || FUND_MZN_ACCOUNTS[0]
  const fundIntroOpts = {
    bankFull: inboundBank.bankFull,
    sellMznPerZar: liveSellMznPerZar,
    instantCapZar: DAILY_LIQUID_ZAR_CAP,
    claimFastest: FUND_MZN_ACCOUNTS.length > 1,
  }
  const actionsUnlocked = entranceSettled !== false
  const showDownload = actionsUnlocked && canDownloadProof(item)
  const showStartNextRun = actionsUnlocked && !lockDeskActions && item.startNextRun === true
  const showKycLink = actionsUnlocked && item.hasKycLink === true
  const isKycGate = isKycGateItem(item)
  const kycCta = item.kycAction === 'update' ? 'Update KYC' : 'Start KYC'
  const isRoutingInstruction = item.kind === 'CONVERSION_ROUTING_INSTRUCTION'
  const executedLabel =
    actionsUnlocked && isRoutingInstruction && item.status === 'completed' && !item.thinking
      ? executedPillLabel({ title: item.title, routingAction: item.routingAction })
      : null
  const statusChip = item.deskStatusChip || executedLabel || null
  const showExecuted = Boolean(executedLabel) && !item.deskStatusChip
  const confirmItem = showRoutingActions ? confirmTargetForCard(item) : null
  // Cash moves open the conversion keypad (desk closes first; keypad dismisses before bubbles resume).
  const showSendKeypad =
    Boolean(confirmItem) &&
    !lockDeskActions &&
    actionsUnlocked &&
    confirmItem?.routingAction === 'deploy' &&
    !isSequentialStepCard(confirmItem)
  const showRestockKeypad = !lockDeskActions && actionsUnlocked && isRestockKeypadCard(item)
  const showFundMznKeypad = !lockDeskActions && actionsUnlocked && isMznShortStepCard(item)
  const isFundIntro = item.routingAction === 'fund_intro'
  const isFundWire = item.routingAction === 'fund_wire'
  const showInlinePayoutForm =
    actionsUnlocked &&
    !item.userReply &&
    (item.routingAction === 'liquid_now' ||
      item.routingAction === 'payout_details_request' ||
      // After You're set up, routing plans keep the bank tag and must not re-ask for details.
      (item.routingAction === 'routing_plan' &&
        Number(item.routingPlan?.zarLiquid || 0) > 0.005 &&
        !item.routingPlan?.payoutBankTag))
  const showProposalActions =
    !lockDeskActions &&
    actionsUnlocked &&
    item.routingAction === 'proposal' &&
    item.awaitingProposalAccept === true &&
    Boolean(item.proposalId)
  const askCard = isAskCard(item)
  const typing = animateEntrance === true
  const isPaidOut = isPaidOutActivity(item)
  const paidOutFresh =
    typeof item.createdAt === 'number' && Date.now() - item.createdAt < 2 * 60_000
  const isPayingOut =
    isPaidOut && !isFirstPayoutRoutingDone(item.id) && paidOutFresh
  const isMznReceived = isMznReceivedNotice(item)
  const isLiquidNow = item.routingAction === 'liquid_now'
  const isRoutingPlan = Boolean(item.routingPlan) && item.routingAction !== 'liquid_now'
  const isPayoutComplete = item.routingAction === 'payout_complete'
  const isPartRerouted = item.routingAction === 'part_rerouted'
  const isPartEstimate = item.routingAction === 'part_estimate_updated'
  const isScheduledPayout =
    item.routingAction === 'daily_liquid_zar_payout' &&
    (item.payoutScheduled === true || /^scheduled$/i.test(String(item.deskPendingChip || '')))
  const isYoureSetUp = item.routingAction === 'youre_set_up'
  const showYoureSetUpHistory =
    actionsUnlocked && isYoureSetUp && Boolean(latestYoureSetUpId) && item.id === latestYoureSetUpId
  const youreSetUpSentence = isYoureSetUp ? formatYoureSetUpSentence(item) : null
  const cumulativeBankPayoutZar = isYoureSetUp
    ? resolveYoureSetUpCumulativeZar(item, paidOutItems)
    : null
  // Board 54 — same pay-in id on plan / later part posts.
  const isFirstPaidOut = isPaidOut && isFirstPaidOutMessage(item, paidOutItems)
  const partOrdinal =
    isPaidOut && !isPayingOut && !isFirstPaidOut
      ? paidOutPartOrdinal(item, paidOutItems)
      : isPartRerouted || isPartEstimate
        ? {
            index: Number((item as { partIndex?: number }).partIndex) || 1,
            total: Number((item as { partTotal?: number }).partTotal) || 4,
          }
        : null
  const payInPlanPill =
    isRoutingPlan || isPayoutComplete
      ? formatPayInPlanPill(item, deskFeed)
      : partOrdinal
        ? formatPayInPartPill(item, partOrdinal.index, partOrdinal.total, deskFeed)
        : null
  const showPaidStatusChip = (isPaidOut && !isPayingOut) || isPayoutComplete
  const statusChipLabel = isPayoutComplete
    ? 'On time'
    : isPartRerouted
      ? 'Rerouted'
      : isPartEstimate
        ? 'Updated'
        : statusChip
  const title =
    isFundIntro || isFundWire
      ? fundIntroTitle(fundLocale, item, fundIntroOpts)
      : isPayingOut
        ? payingDisplayTitle(item)
        : isPayoutComplete
          ? payoutCompleteDisplayTitle(item)
          : isPartRerouted
            ? partReroutedDisplayTitle(item)
            : isPartEstimate
              ? partEstimateDisplayTitle(item)
              : isPaidOut
                ? paidOutDisplayTitle(item)
                : isMznReceived
                  ? mznReceivedDisplayTitle(item)
                  : isLiquidNow
                    ? liquidNowDisplayTitle(item)
                    : isRoutingPlan && item.routingPlan
                      ? routingPlanDisplayTitle(item.routingPlan, item)
                      : displayDeskTitle(item.title)
  const bankTile = bankTileForItem({ title: title || item.title, routingAction: item.routingAction })
  // Bank · notices keep bank tiles — not Routing Manager / liaison portraits.
  // Buy Steps 3–4 are EN_ROUTE_* with deskStep; still use desk team faces.
  const deskAgent: DeskAgent | null =
    !bankTile &&
    (item.thinking ||
      item.kind === 'CONVERSION_ROUTING_INSTRUCTION' ||
      item.kind === 'EN_ROUTE_BOOKED' ||
      item.kind === 'EN_ROUTE_CLEARED' ||
      (typeof item.deskStep === 'number' && item.deskStep >= 1 && item.deskStep <= 6))
      ? deskAgentFor(item)
      : null
  const deskSpeaker = deskAgent ? DESK_TEAM[deskAgent] : null
  const avatarUrl = isCopied ? null : bankTile?.src ?? deskSpeaker?.avatar ?? resolveTaskAvatar(item)
  const showUserPlaceholder = isCopied || isUserPlaceholderAvatar(avatarUrl)
  const isRecycleCard =
    item.routingAction === 'replenish' || /^Step\s*5\b/i.test(title) || /^Restock ZAR\b/i.test(item.title || '')
  const isSendCard =
    item.routingAction === 'deploy' || /^Step\s*4\b/i.test(title) || /^Sell ZAR\b/i.test(item.title || '')
  // Rich RoutingPlanSentence owns plan body copy (board 54.2).
  const routingPlanSentence = null as string | null
  void formatRoutingPlanDeskSentence
  const body =
    youreSetUpSentence
      ? youreSetUpSentence
      : routingPlanSentence
        ? routingPlanSentence
        : item.routingStepMessage || item.deskLedgerRows || item.deskSentence
          ? item.deskSentence || ''
          : isRecycleCard
            ? enrichRecycleBodyWithLiveCost(item.body, liveSellMznPerZar, item.ticketPath)
            : isSendCard
              ? enrichSendBodyWithLiveSpread(item.body, liveSellMznPerZar, item.ticketSplits)
              : displayDeskBody(item.body)
  const showStepContinue =
    !lockDeskActions &&
    actionsUnlocked &&
    isSequentialStepCard(item) &&
    isAwaitingRoutingItem(item) &&
    /^Step\s*6\b/i.test(title)
  const showDeskNextFooter =
    Boolean(item.deskNextFooter) &&
    !item.routingStepMessage &&
    isSequentialStepCard(item) &&
    isAwaitingRoutingItem(item)
  const [titleDone, setTitleDone] = useState(!typing || !title)
  useEffect(() => {
    setTitleDone(!typing || !title)
  }, [typing, item.id, title])
  const handleTitleTyped = useCallback(() => {
    setTitleDone(true)
    if (!body) onEntranceComplete?.(item.id)
  }, [body, item.id, onEntranceComplete])
  const handleBodyTyped = useCallback(() => {
    onEntranceComplete?.(item.id)
  }, [item.id, onEntranceComplete])

  const handleDownload = async (event: React.MouseEvent) => {
    event.stopPropagation()
    if (downloadState !== 'idle') return
    const invoiceId = item.invoiceId || (isInvoiceDownloadItem(item) ? item.txId : null)
    const isConfirmedPayout = isPaidOutActivity(item)
    if (isInvoiceDownloadItem(item)) {
      if (!item.invoiceZipStoragePath && !invoiceId) return
    } else if (isPopPackDownloadItem(item)) {
      if (!item.proofZipStoragePath) return
    } else if (isConfirmedPayout) {
      // Local PoP PDF — txId optional if activity id is enough.
    } else if (!item.txId) {
      return
    }
    setDownloadState('loading')
    const startedAt = Date.now()
    try {
      if (isInvoiceDownloadItem(item)) {
        if (item.invoiceZipStoragePath) {
          await downloadSettlementInvoice(item.invoicePackId || invoiceId || 'pack', {
            invoiceZipStoragePath: item.invoiceZipStoragePath,
            invoiceZipFilename: item.invoiceZipFilename,
          })
        } else if (invoiceId) {
          await downloadSettlementInvoice(invoiceId)
        } else {
          return
        }
      } else if (isPopPackDownloadItem(item) && item.proofZipStoragePath) {
        await downloadSettlementInvoice(item.txId || 'pop-pack', {
          proofZipStoragePath: item.proofZipStoragePath,
          proofZipFilename: item.proofZipFilename,
        })
      } else if (isConfirmedPayout) {
        await downloadPayoutProofPdf(item, deskFeed || paidOutItems || null)
      } else if (item.kind === 'MONTHLY_SETTLEMENT_STATEMENT') {
        await downloadMonthlySettlementProof(item.txId!)
      } else if (item.kind === 'WEEKLY_SETTLEMENT_STATEMENT') {
        await downloadWeeklySettlementProof(item.txId!)
      } else {
        await downloadConversionProof(item.txId!)
      }
      const remaining = 700 - (Date.now() - startedAt)
      if (remaining > 0) {
        await new Promise((resolve) => setTimeout(resolve, remaining))
      }
      setDownloadState('pressed')
      await new Promise((resolve) => setTimeout(resolve, 480))
    } catch (error) {
      console.error('[Activity] Failed to download proof:', error)
    } finally {
      setDownloadState('idle')
    }
  }

  const handleKycLink = (event: React.MouseEvent) => {
    event.stopPropagation()
    closeNotifications()
    router.push(item.routeOnTap || '/')
  }

  const handleKycCta = (event: React.MouseEvent) => {
    event.stopPropagation()
    void startDiditVerification()
  }

  const openSendZarKeypad = useCallback(() => {
    if (confirmState !== 'idle' || !confirmItem || confirmItem.routingAction !== 'deploy') return false
    if (isConversionInFlight() || useRoutingPlaybackStore.getState().play) return false
    const amountZAR = confirmItem.amount?.value
    const amountMZN = confirmItem.pairedAmountValue
    if (!(typeof amountZAR === 'number') || amountZAR <= 0) return false
    setConfirmState('loading')
    const opened = openDeskKeypad({
      destination: 'MZN',
      amountZAR,
      amountMZN: typeof amountMZN === 'number' ? amountMZN : 0,
      testRunId: confirmItem.testRunId,
      cycleNumber: confirmItem.cycleNumber,
      routingAction: 'deploy',
    })
    if (opened) markDeskKeypadOffered(confirmItem.id)
    window.setTimeout(() => setConfirmState('idle'), 400)
    return opened
  }, [confirmItem, confirmState])

  const openRestockKeypad = useCallback(() => {
    if (confirmState !== 'idle' || !isRestockKeypadCard(item)) return false
    if (isConversionInFlight() || useRoutingPlaybackStore.getState().play) return false
    const amountMZN = item.amount?.value
    const amountZAR = item.pairedAmountValue
    if (!(typeof amountMZN === 'number') || amountMZN <= 0) return false
    setConfirmState('loading')
    const opened = openDeskKeypad({
      destination: 'ZAR',
      amountZAR: typeof amountZAR === 'number' ? amountZAR : 0,
      amountMZN,
      testRunId: item.testRunId,
      cycleNumber: item.cycleNumber,
      routingAction: 'replenish',
    })
    if (opened) markDeskKeypadOffered(item.id)
    window.setTimeout(() => setConfirmState('idle'), 400)
    return opened
  }, [confirmState, item])

  const openFundMznKeypad = useCallback(() => {
    if (confirmState !== 'idle' || !isMznShortStepCard(item)) return false
    if (isConversionInFlight() || useRoutingPlaybackStore.getState().play) return false
    const amountMZN = item.amount?.value
    if (!(typeof amountMZN === 'number') || amountMZN <= 0) return false
    const amountZAR = typeof item.pairedAmountValue === 'number' ? item.pairedAmountValue : 0
    setConfirmState('loading')
    const opened = openDeskKeypad({
      destination: 'MZN',
      amountZAR,
      amountMZN,
      testRunId: item.testRunId,
      cycleNumber: item.cycleNumber,
      routingAction: 'mzn_fund',
    })
    if (opened) markDeskKeypadOffered(item.id)
    window.setTimeout(() => setConfirmState('idle'), 400)
    return opened
  }, [confirmState, item])

  const handleSendZarKeypad = (event: React.MouseEvent) => {
    event.stopPropagation()
    openSendZarKeypad()
  }

  const handleRestockKeypad = (event: React.MouseEvent) => {
    event.stopPropagation()
    openRestockKeypad()
  }

  const handleFundMznKeypad = (event: React.MouseEvent) => {
    event.stopPropagation()
    openFundMznKeypad()
  }

  // Planned Next 24h / 72h only: after a bubble types, play the keypad once.
  // Live desk never auto-pops — open shows the latest cards; user taps to confirm.
  useEffect(() => {
    if (planBusy || !actionsUnlocked || lockDeskActions) return
    if (isConversionInFlight() || useRoutingPlaybackStore.getState().play) return
    const catchupPlayback =
      planMode === 'planned' &&
      catchupActive === true &&
      isCatchupKeypadCard(item)
    if (!catchupPlayback) return
    const targetId = item.id
    const cycleKey = routingKeypadOfferKey({
      testRunId: item.testRunId,
      cycleNumber: item.cycleNumber,
      routingAction:
        item.routingAction === 'deploy' ||
        item.routingAction === 'replenish' ||
        item.routingAction === 'mzn_fund'
          ? item.routingAction
          : undefined,
    })
    if (!targetId || wasDeskKeypadOffered(targetId) || wasDeskKeypadOffered(cycleKey)) return
    const timer = window.setTimeout(() => {
      if (isConversionInFlight() || useRoutingPlaybackStore.getState().play) return
      if (wasDeskKeypadOffered(targetId) || wasDeskKeypadOffered(cycleKey)) return
      const opened = openCatchupPlaybackKeypad(item)
      if (opened) {
        markDeskKeypadOffered(targetId)
        markDeskKeypadOffered(cycleKey)
      }
    }, 320)
    return () => window.clearTimeout(timer)
  }, [actionsUnlocked, catchupActive, item, lockDeskActions, planBusy, planMode])

  const handleAcceptProposal = async (event: React.MouseEvent) => {
    event.stopPropagation()
    if (proposalState !== 'idle') return
    setProposalState('accepting')
    try {
      await onAcceptProposal(item)
    } finally {
      setProposalState('idle')
    }
  }

  const handleDiscardProposal = async (event: React.MouseEvent) => {
    event.stopPropagation()
    if (proposalState !== 'idle') return
    setProposalState('discarding')
    try {
      await onDiscardProposal(item)
    } finally {
      setProposalState('idle')
    }
  }

  const handleStartNextRun = async (event: React.MouseEvent) => {
    event.stopPropagation()
    if (startNextState !== 'idle') return
    setStartNextState('loading')
    try {
      await onRoutingAsk(item, 'start the next run')
    } finally {
      setStartNextState('idle')
    }
  }

  const displaySentence = isFundIntro || isFundWire
    ? fundIntroLine(fundLocale, item, fundIntroOpts)
    : isPayingOut ||
        isPaidOut ||
        isMznReceived ||
        isLiquidNow ||
        isRoutingPlan ||
        isPayoutComplete ||
        isPartRerouted ||
        isPartEstimate
      ? null
      : youreSetUpSentence ||
        routingPlanSentence ||
        sentence ||
        (!item.routingStepMessage && !item.deskLedgerRows ? body : '')
  const downloadVerb = isInvoiceDownloadItem(item)
    ? 'Download invoices'
    : /^Step\s*6\b/i.test(title)
      ? 'Download day pack'
      : isPopPackDownloadItem(item) || isSendCard || isRecycleCard
        ? 'Download POPs'
        : isPayoutComplete
          ? 'Download all proofs'
          : 'Download proof'

  // Copy-prompt post once: end of the first complete cycle only (FAB after that).
  const authUid = getFirebaseAuth().currentUser?.uid ?? null
  const [aiOfferShownTick, setAiOfferShownTick] = useState(0)
  useEffect(() => onDeskAiOfferShownChange(() => setAiOfferShownTick((n) => n + 1)), [])
  void aiOfferShownTick
  const aiOfferAlreadyShown = hasShownDeskAiOffer(authUid)
  const residualStillQueued = isPaidOut && paidOutHasResidualQueued(item)
  const isPostPayoutResidualPlan = (row: ActivityItem) =>
    Boolean(row.routingPlan) &&
    row.routingAction !== 'liquid_now' &&
    row.liquidNowMode === 'partial' &&
    Number(row.mznResidual || row.routingPlan?.mznResidual || 0) > 0.005 &&
    Number(row.routingPlan?.zarLiquid || 0) > 0.005
  const feedHasResidualPlan = (deskFeed || []).some(isPostPayoutResidualPlan)
  const thisIsResidualPlan = isRoutingPlan && isPostPayoutResidualPlan(item)
  // First residual plan in the feed (large first cycle) — not every later plan.
  const firstResidualPlanId = (deskFeed || [])
    .filter(isPostPayoutResidualPlan)
    .slice()
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)))[0]
    ?.id
  const aiOffered =
    routingAiState === 'offered' ||
    routingAiState === 'waiting' ||
    routingAiState === 'connected'
  const wantsAiOfferOnPaidOut =
    !aiOfferAlreadyShown &&
    isPaidOut &&
    !isPayingOut &&
    !residualStillQueued &&
    !feedHasResidualPlan &&
    isFirstPaidOutMessage(item, paidOutItems) &&
    aiOffered
  const wantsAiOfferOnPlan =
    !aiOfferAlreadyShown &&
    thisIsResidualPlan &&
    item.id === firstResidualPlanId &&
    actionsUnlocked &&
    aiOffered
  const wantsAiOffer = wantsAiOfferOnPaidOut || wantsAiOfferOnPlan
  const [celebTick, setCelebTick] = useState(0)
  useEffect(() => onPayoutCelebrationChange(() => setCelebTick((n) => n + 1)), [])
  void celebTick
  const holdAiOffer =
    wantsAiOfferOnPaidOut && shouldHoldAiOfferAfterPaidOut(item)
  const [aiOfferPhase, setAiOfferPhase] = useState<'hidden' | 'typing' | 'show'>(() =>
    wantsAiOffer && !(wantsAiOfferOnPaidOut && shouldHoldAiOfferAfterPaidOut(item))
      ? 'show'
      : 'hidden'
  )

  useEffect(() => {
    if (!wantsAiOffer || holdAiOffer) {
      if (holdAiOffer) setAiOfferPhase('hidden')
      return
    }
    if (aiOfferPhase === 'show') return
    if (prefersReducedMotion()) {
      setAiOfferPhase('show')
      return
    }
    if (aiOfferPhase === 'hidden') {
      setAiOfferPhase('typing')
      return
    }
    const t = window.setTimeout(() => setAiOfferPhase('show'), 520)
    return () => window.clearTimeout(t)
  }, [wantsAiOffer, holdAiOffer, aiOfferPhase])

  useEffect(() => {
    if (wantsAiOffer && aiOfferPhase === 'show' && !aiOfferAlreadyShown) {
      markDeskAiOfferShown(authUid)
    }
  }, [wantsAiOffer, aiOfferPhase, aiOfferAlreadyShown, authUid])

  if (item.deskEventGroup) {
    return (
      <DeskEventGroupCard
        item={item}
        planBusy={planBusy}
        showRealtime={showRealtime}
        onRealtime={onRealtime}
      />
    )
  }

  return (
    <>
    <article
      className={styles.activityItem}
      data-desk-item-at={item.createdAt}
      data-desk-item-cycle={typeof item.cycleNumber === 'number' ? item.cycleNumber : undefined}
      data-desk-speaker={
        deskAgent || (isDeskVoiceItem(item) ? deskAgentFor(item) : undefined) || undefined
      }
      data-routing-action={item.routingAction || undefined}
    >
      <div className={[styles.activityAvatar, bankTile ? styles.activityAvatarBank : ''].filter(Boolean).join(' ')}>
        {bankTile ? (
          // Finished 49.2 brand tiles — shape/colour baked in; do not restyle.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={styles.bankBrandTile}
            src={bankTile.src}
            alt=""
            width={48}
            height={48}
            data-bank={bankTile.id}
            aria-label={`${bankTile.label} bank`}
            draggable={false}
          />
        ) : deskAgent ? (
          <SpeakerAvatar agent={deskAgent} size={48} />
        ) : showUserPlaceholder ? (
          <Avatar
            avatarUrl={isCopied ? profile.avatarUrl : null}
            name={item.actor.name || profile.fullName}
            handle={profile.userHandle}
            email={profile.email}
            size={48}
            rounded={22}
          />
        ) : (
          <Image
            src={avatarUrl ?? ADMIN_AVATAR_PATH}
            alt={deskSpeaker?.name || item.actor.name || 'Payment agent'}
            width={48}
            height={48}
            className={styles.avatarImg}
            unoptimized
          />
        )}
      </div>
      <div className={styles.activityContent}>
        <div className={styles.msgHeaderText}>
          {bankTile || deskSpeaker ? (
            <div className={styles.activitySpeaker}>{bankTile?.label || deskSpeaker?.name}</div>
          ) : null}
          <div className={styles.activityHeader}>
            {typing && title ? (
              <TypewriterText
                text={title}
                animate
                className={styles.activityTitle}
                figureClassName={styles.activityFigure}
                highlightFigures
                charsPerTick={5}
                tickMs={14}
                onComplete={handleTitleTyped}
              />
            ) : (
              <div className={styles.activityTitle}>
                {highlightDeskText(title, styles.activityFigure)}
              </div>
            )}
            <div className={styles.activityTime}>{formatRelativeShort(item.createdAt)}</div>
          </div>
        </div>
        {isFundIntro && (!typing || titleDone) ? <CorridorMzToZa /> : null}
        {item.thinking ? (
          <div className={styles.thinkingDots} aria-label="Thinking" aria-live="polite">
            <span />
            <span />
            <span />
          </div>
        ) : (
          <>
            {(() => {
              const payoutAccountSaved =
                isLiquidNow &&
                (Boolean(item.userReply) ||
                  /^Payout account saved$/i.test(String(item.deskStatusChip || '')))
              const payoutAccountPending =
                isLiquidNow &&
                !payoutAccountSaved &&
                (/^Needs your payout account$/i.test(String(item.deskPendingChip || '')) ||
                  !item.payoutBankTag)
              const showPayoutAccountChip = payoutAccountPending || payoutAccountSaved
              const showOtherStatus = !showPayoutAccountChip && Boolean(statusChip)
              const showOtherPending = !showPayoutAccountChip && Boolean(item.deskPendingChip)
              const amberChip =
                isPartRerouted || isPartEstimate ? statusChipLabel : null
              const greenChip = showPaidStatusChip
                ? statusChipLabel || 'Paid'
                : showOtherStatus && !showPaidStatusChip
                  ? statusChip
                  : null
              if (
                !(
                  showPayoutAccountChip ||
                  greenChip ||
                  amberChip ||
                  showOtherPending ||
                  planChip ||
                  payInPlanPill
                )
              ) {
                return null
              }
              return (
                <div className={styles.chipRow}>
                  {showPayoutAccountChip ? (
                    <PayoutAccountChip saved={payoutAccountSaved} />
                  ) : (
                    <>
                      {greenChip ? <StatusChip label={greenChip} /> : null}
                      {amberChip ? (
                        <span className={[styles.planChip, styles.amberChip].join(' ')}>
                          {amberChip}
                        </span>
                      ) : null}
                      {showOtherPending ? (
                        <span className={[styles.planChip, styles.pendingChip].join(' ')}>
                          <span className={styles.pendingChipDot} aria-hidden />
                          {item.deskPendingChip}
                        </span>
                      ) : null}
                    </>
                  )}
                  {payInPlanPill ? (
                    <span className={[styles.planChip, styles.payInChip].join(' ')}>
                      {payInPlanPill}
                    </span>
                  ) : null}
                  {planChip ? (
                    <span
                      className={[
                        styles.planChip,
                        planChip.toLowerCase() === '24h plan' ? styles.planChip24 : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {planChip}
                    </span>
                  ) : null}
                </div>
              )
            })()}
            {askCard && item.userReply ? (
              <div className={styles.activityUserReply}>
                <div className={styles.activityUserReplyLabel}>
                  <span>You</span>
                  {item.userRepliedAt ? (
                    <span className={styles.activityUserReplyTime}>{formatRelativeShort(item.userRepliedAt)}</span>
                  ) : null}
                </div>
                <div className={styles.activityUserReplyBody}>
                  {highlightDeskText(item.userReply, styles.activityFigure)}
                </div>
              </div>
            ) : null}
            {isMznReceived && (!typing || titleDone) ? (
              <>
                <div className={styles.activityBody}>
                  <MznReceivedSentence sellMznPerZar={liveSellMznPerZar} />
                </div>
                {typing ? <TypewriterCompleteSignal onComplete={handleBodyTyped} /> : null}
              </>
            ) : isLiquidNow && (!typing || titleDone) ? (
              <>
                <div className={styles.activityBody}>
                  <LiquidNowSentence item={item} />
                </div>
                {typing ? <TypewriterCompleteSignal onComplete={handleBodyTyped} /> : null}
              </>
            ) : isPayingOut && (!typing || titleDone) ? (
              <>
                <div className={styles.activityBody}>
                  <p className={styles.payingSentence}>
                    To <CountryFlag src={FLAG_ZA} label="South Africa" size={20} />{' '}
                    <strong>South Africa</strong>, {payingDisplayBankTag(item)}.
                  </p>
                </div>
                {typing ? <TypewriterCompleteSignal onComplete={handleBodyTyped} /> : null}
              </>
            ) : isPaidOut && (!typing || titleDone) ? (
              <>
                <div className={styles.activityBody}>
                  <PaidOutSentence
                    item={item}
                    isFirstPaidOut={isFirstPaidOutMessage(item, paidOutItems)}
                    deskFeed={deskFeed}
                  />
                </div>
                {typing ? <TypewriterCompleteSignal onComplete={handleBodyTyped} /> : null}
              </>
            ) : isRoutingPlan && item.routingPlan && (!typing || titleDone) ? (
              <>
                <div className={styles.activityBody}>
                  <RoutingPlanSentence plan={item.routingPlan} item={item} />
                </div>
                {typing ? <TypewriterCompleteSignal onComplete={handleBodyTyped} /> : null}
              </>
            ) : isPayoutComplete && (!typing || titleDone) ? (
              <>
                <div className={styles.activityBody}>
                  <PayoutCompleteSentence item={item} />
                </div>
                {typing ? <TypewriterCompleteSignal onComplete={handleBodyTyped} /> : null}
              </>
            ) : (isPartRerouted || isPartEstimate) && (!typing || titleDone) ? (
              <>
                <div className={styles.activityBody}>
                  {isPartRerouted
                    ? partReroutedDisplayBody(item)
                    : item.deskSentence ||
                      item.body ||
                      'Standard Bank has less room today, so part 4 is split: most at 09:00, the rest through Absa by 16:00.'}
                </div>
                {typing ? <TypewriterCompleteSignal onComplete={handleBodyTyped} /> : null}
              </>
            ) : displaySentence && (!typing || titleDone) ? (
              <TypewriterText
                text={displaySentence}
                animate={typing}
                className={styles.activityBody}
                figureClassName={styles.activityFigure}
                highlightFigures
                charsPerTick={4}
                tickMs={16}
                onComplete={typing ? handleBodyTyped : undefined}
              />
            ) : typing && !displaySentence && titleDone ? (
              <TypewriterCompleteSignal onComplete={handleBodyTyped} />
            ) : null}
            {ledgerFailures.length ? (
              <div className={styles.devLedgerBadge} role="status">
                Ledger: {ledgerFailures[0]}
              </div>
            ) : null}
            {(item.routingStepMessage ||
              item.deskLedgerRows ||
              item.deskPipes ||
              isFundIntro ||
              isFundWire ||
              isYoureSetUp ||
              item.routingAction === 'liquid_now' ||
              item.routingAction === 'liquidity_open' ||
              item.routingAction === 'routing_plan' ||
              item.routingAction === 'liquidity_queue_residual' ||
              item.routingAction === 'payout_complete' ||
              item.routingAction === 'part_rerouted' ||
              item.routingAction === 'part_estimate_updated' ||
              Boolean(item.routingPlan) ||
              isScheduledPayout ||
              isPaidOut ||
              showInlinePayoutForm
                ? titleDone
                  ? (
                      <DeskCardVisuals
                        item={item}
                        fundLocale={fundLocale}
                        onFundLocaleChange={setFundLocale}
                        liveSellMznPerZar={liveSellMznPerZar}
                        showInlinePayoutForm={showInlinePayoutForm}
                        cumulativeBankPayoutZar={cumulativeBankPayoutZar}
                        fundAccountIdx={isFundIntro || isFundWire ? fundAccountIdx : undefined}
                        onFundAccountIdxChange={
                          isFundIntro || isFundWire ? setFundAccountIdx : undefined
                        }
                        hasPayoutAccount={hasPayoutAccount}
                      />
                    )
                  : null
                : actionsUnlocked
                  ? (
                      <DeskCardVisuals
                        item={item}
                        liveSellMznPerZar={liveSellMznPerZar}
                        showInlinePayoutForm={showInlinePayoutForm}
                        cumulativeBankPayoutZar={cumulativeBankPayoutZar}
                        fundAccountIdx={isFundIntro || isFundWire ? fundAccountIdx : undefined}
                        onFundAccountIdxChange={
                          isFundIntro || isFundWire ? setFundAccountIdx : undefined
                        }
                        hasPayoutAccount={hasPayoutAccount}
                      />
                    )
                  : null)}
            {!askCard && item.userReply && actionsUnlocked ? (
              <div className={styles.activityUserReply}>
                <div className={styles.activityUserReplyLabel}>
                  <span>You</span>
                  {item.userRepliedAt ? (
                    <span className={styles.activityUserReplyTime}>{formatRelativeShort(item.userRepliedAt)}</span>
                  ) : null}
                </div>
                <div className={styles.activityUserReplyBody}>
                  {isLiquidNow ? (
                    <span className={styles.activityUserReplyWithTile}>
                      <CountryFlag src={FLAG_ZA} label="South Africa" size={20} />
                      {(() => {
                        const tile = bankTileForBankName(
                          String(item.payoutBankTag || item.userReply || '').split(/\s+|·/)[0]
                        )
                        return tile ? (
                          <img
                            className={styles.activityUserReplyTile}
                            src={tile.src}
                            alt=""
                            width={22}
                            height={22}
                            draggable={false}
                          />
                        ) : null
                      })()}
                      <span>{item.userReply}</span>
                    </span>
                  ) : (
                    highlightDeskText(item.userReply, styles.activityFigure)
                  )}
                </div>
              </div>
            ) : null}
          </>
        )}
        {(isKycGate ||
          showSendKeypad ||
          showRestockKeypad ||
          showFundMznKeypad ||
          showYoureSetUpHistory ||
          showStepContinue ||
          showStartNextRun ||
          showDownload ||
          showProposalActions ||
          showExecuted ||
          showKycLink ||
          showRealtime) && (
          <div className={styles.activityActionRow}>
            {isKycGate && (
              <button
                type="button"
                className={styles.confirmButton}
                aria-label={kycCta}
                onClick={handleKycCta}
              >
                {kycCta}
              </button>
            )}
            {showFundMznKeypad && (
              <button
                type="button"
                className={[
                  styles.confirmButton,
                  confirmState === 'loading' ? styles.confirmButtonLoading : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label="Open keypad to fund MZN cover"
                aria-busy={confirmState !== 'idle'}
                disabled={confirmState !== 'idle' || planBusy === true}
                onClick={handleFundMznKeypad}
              >
                Fund MZN
              </button>
            )}
            {showYoureSetUpHistory && (
              <button
                type="button"
                className={styles.replyButton}
                aria-label="History"
                onClick={(event) => {
                  event.stopPropagation()
                  const paid =
                    document.querySelector('[data-routing-action="payout_confirmed"]') ||
                    document.querySelector('[data-routing-action="daily_liquid_zar_payout"]')
                  paid?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                }}
              >
                <Clock size={16} strokeWidth={2.2} />
                History
              </button>
            )}
            {showDownload && (
              <button
                type="button"
                className={[
                  styles.replyButton,
                  downloadState === 'loading' ? styles.confirmButtonLoading : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label={downloadVerb}
                onClick={handleDownload}
                disabled={downloadState !== 'idle'}
              >
                <Download size={16} strokeWidth={2.2} />
                {downloadVerb}
              </button>
            )}
            {showStepContinue && (
              <button
                type="button"
                className={[
                  styles.primaryAction,
                  confirmState === 'loading' ? styles.confirmButtonLoading : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label={`Advance to Day ${
                  item.deskAdvanceDay || Math.max(1, (item.cycleNumber || 0) + 1)
                }`}
                aria-busy={confirmState !== 'idle'}
                disabled={confirmState !== 'idle' || planBusy === true}
                onClick={async (event) => {
                  event.stopPropagation()
                  if (confirmState !== 'idle') return
                  setConfirmState('loading')
                  try {
                    await onRoutingAsk(item, 'continue')
                    setConfirmState('pressed')
                    await new Promise((resolve) => setTimeout(resolve, 420))
                  } catch (error) {
                    console.error('[Activity] Step 6 Continue failed:', error)
                  } finally {
                    setConfirmState('idle')
                  }
                }}
              >
                {`Advance to Day ${
                  item.deskAdvanceDay || Math.max(1, (item.cycleNumber || 0) + 1)
                }`}
              </button>
            )}
            {showSendKeypad && (
              <button
                type="button"
                className={[
                  styles.confirmButton,
                  confirmState === 'loading' ? styles.confirmButtonLoading : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label="Open keypad to send ZAR"
                aria-busy={confirmState !== 'idle'}
                disabled={confirmState !== 'idle' || planBusy === true}
                onClick={handleSendZarKeypad}
              >
                Send ZAR
              </button>
            )}
            {showRestockKeypad && (
              <button
                type="button"
                className={[
                  styles.confirmButton,
                  confirmState === 'loading' ? styles.confirmButtonLoading : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label="Open keypad to restock at cost"
                aria-busy={confirmState !== 'idle'}
                disabled={confirmState !== 'idle' || planBusy === true}
                onClick={handleRestockKeypad}
              >
                Restock
              </button>
            )}
            {showStartNextRun && (
              <button
                type="button"
                className={[
                  styles.confirmButton,
                  startNextState === 'loading' ? styles.confirmButtonLoading : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label="Start the window"
                aria-busy={startNextState !== 'idle'}
                disabled={startNextState !== 'idle'}
                onClick={handleStartNextRun}
              >
                Start the window
              </button>
            )}
            {showProposalActions && (
              <>
                <button
                  type="button"
                  className={[
                    styles.confirmButton,
                    proposalState === 'accepting' ? styles.confirmButtonLoading : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-label={item.pursueLabel || 'Accept routing proposal'}
                  disabled={proposalState !== 'idle'}
                  onClick={handleAcceptProposal}
                >
                  <Check size={16} strokeWidth={2.4} />
                  {item.pursueLabel || 'Accept'}
                </button>
                <button
                  type="button"
                  className={styles.replyButton}
                  aria-label="Discard routing proposal"
                  disabled={proposalState !== 'idle'}
                  onClick={handleDiscardProposal}
                >
                  Discard
                </button>
              </>
            )}
            {showRealtime && (
              <button
                type="button"
                className={[styles.replyButton, planBusy ? styles.confirmButtonLoading : '']
                  .filter(Boolean)
                  .join(' ')}
                aria-label="Return to the live desk clock"
                aria-busy={planBusy === true}
                disabled={planBusy === true}
                onClick={(event) => {
                  event.stopPropagation()
                  onRealtime?.()
                }}
              >
                Real time
              </button>
            )}
            {showKycLink && (
              <button
                type="button"
                className={styles.replyButton}
                aria-label="Update KYC documents"
                onClick={handleKycLink}
              >
                <ExternalLink size={14} strokeWidth={2.4} />
                Update KYC
              </button>
            )}
          </div>
        )}
        {showDeskNextFooter && item.deskNextFooter ? (
          <div className={styles.deskNextFooter}>
            <ClockIcon />
            <span>
              <strong>Next:</strong> {item.deskNextFooter}
            </span>
          </div>
        ) : null}
      </div>
    </article>
    {wantsAiOffer && aiOfferPhase === 'typing' ? <ThinkingPlaceholder speaker="sam" /> : null}
    {wantsAiOffer && aiOfferPhase === 'show' ? <AiOfferMessage /> : null}
    </>
  )
}

function ThinkingPlaceholder({ speaker }: { speaker?: DeskAgent | null }) {
  const agent = speaker || 'sam'
  const who = DESK_TEAM[agent]
  return (
    <article className={styles.activityItem} aria-live="polite">
      <div className={styles.activityAvatar}>
        <SpeakerAvatar agent={agent} size={48} />
      </div>
      <div className={styles.activityContent}>
        <div className={styles.msgHeaderText}>
          <div className={styles.activitySpeaker}>{who.name}</div>
        </div>
        <div className={styles.thinkingDots} aria-label="Writing">
          <span />
          <span />
          <span />
        </div>
      </div>
    </article>
  )
}

function ActivitySection({
  title,
  items,
  latestAwaitingId,
  latestActivityId,
  onRoutingAsk,
  onAcceptProposal,
  onDiscardProposal,
  lockDeskActions,
  visibleIds,
  typingId,
  isSettled,
  onEntranceComplete,
  planMode,
  planHorizonHours,
  plannedAnchorCycle,
  planBusy,
  catchupActive,
  onRealtime,
  liveSellMznPerZar,
  paidOutItems,
  latestYoureSetUpId,
  deskFeed,
}: {
  title: string
  items: ActivityItem[]
  latestAwaitingId: string | null
  latestActivityId: string | null
  onRoutingAsk: (item: ActivityItem, message: string) => Promise<void>
  onAcceptProposal: (item: ActivityItem) => Promise<void>
  onDiscardProposal: (item: ActivityItem) => Promise<void>
  lockDeskActions?: boolean
  visibleIds: Set<string>
  typingId: string | null
  isSettled: (id: string) => boolean
  onEntranceComplete: (id: string) => void
  planMode: 'live' | 'planned'
  planHorizonHours: 24 | 72 | null
  plannedAnchorCycle: number | null
  planBusy: boolean
  catchupActive: boolean
  onRealtime: () => void
  liveSellMznPerZar?: number | null
  paidOutItems?: ActivityItem[]
  latestYoureSetUpId?: string | null
  deskFeed?: ActivityItem[]
}) {
  const visibleItems = items.filter((item) => {
    if (item.thinking === true) return true
    if (!visibleIds.has(item.id)) return false
    // Do not client-hide simulated rows on a transient mode change while a
    // keypad closes/reopens the desk. Real time removes them server-side.
    // Legacy model wrote a sibling clear-* event; keep only the booking-id clear.
    if (
      item.id.startsWith('clear-') &&
      (item.kind === 'EN_ROUTE_CLEARED' || item.routingAction === 'en_route_clear')
    ) {
      return false
    }
    return true
  })
  if (visibleItems.length === 0) return null
  void catchupActive
  void plannedAnchorCycle
  void planHorizonHours

  return (
    <div className={styles.activitySection}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      <div className={styles.activityList}>
        {visibleItems.map((item) => {
          const settled = item.thinking === true || isSettled(item.id)
          // Real-time exit rides the newest feed post — not an older awaiting card.
          const isPlanHost =
            Boolean(latestActivityId) && item.id === latestActivityId && item.thinking !== true
          return (
            <div key={item.id}>
              <ActivityItemCard
                item={item}
                showRoutingActions={!lockDeskActions && item.id === latestAwaitingId && settled}
                onRoutingAsk={onRoutingAsk}
                onAcceptProposal={onAcceptProposal}
                onDiscardProposal={onDiscardProposal}
                lockDeskActions={lockDeskActions}
                animateEntrance={item.id === typingId}
                entranceSettled={settled}
                onEntranceComplete={onEntranceComplete}
                planBusy={planBusy}
                catchupActive={catchupActive}
                planMode={planMode}
                showRealtime={!lockDeskActions && isPlanHost && planMode === 'planned'}
                onRealtime={onRealtime}
                liveSellMznPerZar={liveSellMznPerZar}
                paidOutItems={paidOutItems}
                latestYoureSetUpId={latestYoureSetUpId}
                deskFeed={deskFeed}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function NotificationsList({
  searchQuery = '',
  prefetchedItems,
}: {
  searchQuery?: string
  prefetchedItems?: ActivityItem[]
}) {
  const clear = useActivityStore((s) => s.clear)
  const all = useActivityStore((s) => s.all)
  const isAuthed = useAuthStore((s) => s.isAuthed)
  const closeNotifications = useNotificationsStore((s) => s.closeNotifications)
  const { rates: fxRates } = useFxRates(['MZN'], { refreshMs: 30_000 })
  const liveSellMznPerZar =
    typeof fxRates?.rates?.MZN === 'number' && fxRates.rates.MZN > 0 ? fxRates.rates.MZN : null
  const { deskBlocked, kycCta } = useSignedInKycAccess()
  const isRoutingAdmin = useIsAdminUser()
  const [subscribedItems, setSubscribedItems] = useState<ActivityItem[]>([])
  const remoteItems = prefetchedItems ?? subscribedItems
  const [thinkingItem, setThinkingItem] = useState<ActivityItem | null>(null)
  const [visibleCount, setVisibleCount] = useState(ACTIVITY_PAGE_SIZE)
  // Runtime validator: auto-clear bad data
  useEffect(() => {
    const items = all()
    const hasBadItems =
      !Array.isArray(items) ||
      items.some((it) => !it || typeof it.id !== 'string' || !Number.isFinite(it.createdAt))
    
    if (hasBadItems) {
      clear()
    }
  }, [all, clear])

  useEffect(() => {
    if (prefetchedItems !== undefined) return
    if (!isAuthed) {
      setSubscribedItems([])
      setThinkingItem(null)
      return
    }
    const unsubscribe = subscribeToActivityEvents(setSubscribedItems)
    return () => {
      unsubscribe()
    }
  }, [isAuthed, prefetchedItems])

  useEffect(() => {
    if (!deskBlocked) return
    prefetchDiditSdk()
  }, [deskBlocked])

  useEffect(() => {
    if (!thinkingItem) return
    const arrived = remoteItems.some(
      (item) =>
        item.kind === 'CONVERSION_ROUTING_INSTRUCTION' &&
        item.thinking !== true &&
        item.createdAt >= thinkingItem.createdAt - 2500
    )
    if (arrived) setThinkingItem(null)
  }, [remoteItems, thinkingItem])
  
  const localItems = useActivityStore((s) => s.all())
  // Bumps when Paying… finishes so titles/visuals settle into paid-out.
  const [routingGateTick, setRoutingGateTick] = useState(0)
  useEffect(() => onFirstPayoutRoutingChange(() => setRoutingGateTick((n) => n + 1)), [])
  const [celebrationTick, setCelebrationTick] = useState(0)
  useEffect(() => onPayoutCelebrationChange(() => setCelebrationTick((n) => n + 1)), [])
  // Re-filter when subsumed paid-out grace windows expire so cards leave the desk.
  useEffect(() => {
    const now = Date.now()
    let soonest = Number.POSITIVE_INFINITY
    for (const item of remoteItems) {
      if (!isSubsumedPaidOutInGrace(item)) continue
      const paidAt =
        (typeof item.payoutPaidAtMs === 'number' && item.payoutPaidAtMs > 0
          ? item.payoutPaidAtMs
          : null) ??
        (typeof item.deskSubsumedAtMs === 'number' && item.deskSubsumedAtMs > 0
          ? item.deskSubsumedAtMs
          : null) ??
        (typeof item.createdAt === 'number' && item.createdAt > 0 ? item.createdAt : 0)
      if (!(paidAt > 0)) continue
      const expiresAt = paidAt + SUBSUMED_PAID_OUT_GRACE_MS
      if (expiresAt > now && expiresAt < soonest) soonest = expiresAt
    }
    if (!Number.isFinite(soonest)) return
    const delay = Math.max(250, soonest - now + 50)
    const t = window.setTimeout(() => setCelebrationTick((n) => n + 1), delay)
    return () => window.clearTimeout(t)
  }, [remoteItems, celebrationTick])
  const allItems = useMemo(() => {
    void routingGateTick
    const remoteIds = new Set(remoteItems.map((item) => item.id))
    const merged = [
      ...(thinkingItem ? [thinkingItem] : []),
      ...remoteItems,
      ...localItems.filter(
        (item) =>
          !isRoutingToastShadow(item) &&
          !remoteIds.has(item.id) &&
          item.id !== thinkingItem?.id
      ),
    ]
    return merged.sort((a, b) => b.createdAt - a.createdAt)
  }, [localItems, remoteItems, thinkingItem, routingGateTick])
  const setActiveAgent = useDeskSpeakerStore((s) => s.setActive)
  const kycGateStampRef = useRef(Date.now())
  const filteredItems = useMemo(() => {
    void celebrationTick
    void routingGateTick
    const normalizedQuery = searchQuery.trim().toLowerCase()
    // One live "All of it lands by…" card — prefer the canonical id, else newest.
    const planCandidates = allItems.filter(
      (item) => item.routingAction === 'routing_plan' && item.deskHidden !== true
    )
    const keepPlanId =
      planCandidates.find((item) => item.id === 'routing-plan-live')?.id ||
      planCandidates[0]?.id ||
      null
    const items = allItems.filter((item) => {
      if (item.id === KYC_GATE_ID) return false
      // Routing plan already covers liquidity summary — hide legacy report posts.
      if (
        item.routingAction === 'liquidity_report' ||
        item.routingAction === 'liquidity_status' ||
        Boolean(item.liquidityReport)
      ) {
        return false
      }
      if (
        item.routingAction === 'routing_plan' &&
        keepPlanId &&
        item.id !== keepPlanId
      ) {
        return false
      }
      if (shouldDeferDeskItemForPayoutSequence(item, allItems)) return false
      if (item.thinking) return !normalizedQuery || searchableText(item).includes(normalizedQuery)
      if (!isPaymentActivity(item)) return false
      return !normalizedQuery || searchableText(item).includes(normalizedQuery)
    })
    if (!deskBlocked) return items
    return [buildKycGateItem(kycCta, kycGateStampRef.current), ...items]
  }, [allItems, searchQuery, deskBlocked, kycCta, celebrationTick, routingGateTick])
  /** Same-day same-source ledger groups (client-side; no Firestore rewrite). */
  const feedItems = useMemo(() => {
    const kyc = filteredItems.filter((item) => item.id === KYC_GATE_ID)
    const rest = filteredItems.filter((item) => item.id !== KYC_GATE_ID)
    const chronological = [...rest].sort((a, b) => a.createdAt - b.createdAt)
    const grouped = groupDeskEvents(chronological).sort((a, b) => b.createdAt - a.createdAt)
    return [...kyc, ...grouped]
  }, [filteredItems])
  useEffect(() => {
    setVisibleCount(ACTIVITY_PAGE_SIZE)
  }, [searchQuery])
  const isSearching = searchQuery.trim().length > 0
  const catchupCount = useMemo(() => {
    const cutoff = Date.now() - DESK_CATCHUP_MS
    const recent = feedItems.filter(
      (item) => item.thinking !== true && item.id !== KYC_GATE_ID && (item.createdAt || 0) >= cutoff
    ).length
    // Cap first paint only. "Older" can still raise visibleCount past this.
    return Math.min(recent, DESK_OPEN_MAX_ITEMS)
  }, [feedItems])
  const pagedItems = useMemo(() => {
    const windowSize = isSearching ? feedItems.length : Math.max(visibleCount, catchupCount)
    const newestWindow = feedItems.slice(0, windowSize)
    return [...newestWindow].sort((a, b) => a.createdAt - b.createdAt)
  }, [feedItems, isSearching, visibleCount, catchupCount])
  const hasMore = !isSearching && Math.max(visibleCount, catchupCount) < feedItems.length
  const listRootRef = useRef<HTMLDivElement>(null)
  const skipScrollRef = useRef(false)
  const bottomPinnedRef = useRef(true)
  const deskChromeMode = useDeskChromeStore((s) => s.mode)
  const setDeskChromeMode = useDeskChromeStore((s) => s.setMode)
  const manageAgentOpen = useEarnAgentStore((s) => s.manageOpen)
  const setManageAgentOpen = useEarnAgentStore((s) => s.setManageOpen)
  const routingAiState = useRoutingAiStore((s) => s.aiState)
  const aiSheet = useRoutingAiStore((s) => s.aiSheet)
  const cycleRoutingAi = useRoutingAiStore((s) => s.cycleAiState)
  const yourAiOpen = useRoutingAiStore((s) => s.yourAiOpen)
  const setYourAiOpen = useRoutingAiStore((s) => s.setYourAiOpen)
  const hideHeaderChrome = deskChromeMode === 'earn' && manageAgentOpen
  const showYourAiBack = yourAiOpen && !hideHeaderChrome
  const latestAwaitingId = useMemo(
    () => (deskBlocked ? null : latestAwaitingRoutingId(allItems)),
    [allItems, deskBlocked]
  )
  const latestActivityId = useMemo(() => {
    // Newest real desk post. Never use the synthetic KYC gate — it is excluded from
    // progressive reveal, so plan actions would never appear.
    return (
      feedItems.find((item) => item.thinking !== true && item.id !== KYC_GATE_ID)?.id ?? null
    )
  }, [feedItems])

  const revealItems = useMemo(
    () =>
      pagedItems
        .filter((item) => item.thinking !== true && item.id !== KYC_GATE_ID)
        .map((item) => ({ id: item.id, createdAt: item.createdAt })),
    [pagedItems]
  )
  const setDeskFocus = useDeskFocusStore((s) => s.setFocus)
  const planMode = useDeskPlanStore((s) => s.mode)
  const planHorizonHours = useDeskPlanStore((s) => s.plannedHorizonHours)
  const plannedAnchorCycle = useDeskPlanStore((s) => s.plannedAnchorCycle)
  const planBusy = useDeskPlanStore((s) => s.busy)
  const applyPlanSummary = useDeskPlanStore((s) => s.applySummary)
  const setPlanBusy = useDeskPlanStore((s) => s.setBusy)
  // Live = always current figures. Planned sims still own the day replay.
  const reveal = useProgressiveReveal(revealItems, { instant: planMode !== 'planned' })
  const nextRevealSpeaker = useMemo((): DeskAgent | null => {
    if (!reveal.showDots) return null
    const pending = pagedItems.find((item) => !reveal.visibleIds.has(item.id) && item.thinking !== true)
    return pending ? deskAgentFor(pending) : 'sam'
  }, [pagedItems, reveal.showDots, reveal.visibleIds])

  // Header ring during catch-up: follow the agent typing / about to speak.
  // Once settled, scroll sync owns the centre face.
  useEffect(() => {
    if (reveal.typingId) {
      const typing = pagedItems.find((item) => item.id === reveal.typingId)
      if (typing) setActiveAgent(deskAgentFor(typing))
      return
    }
    if (reveal.showDots && nextRevealSpeaker) {
      setActiveAgent(nextRevealSpeaker)
    }
  }, [nextRevealSpeaker, pagedItems, reveal.showDots, reveal.typingId, setActiveAgent])

  const applyFocusFromItem = useCallback(
    (item: ActivityItem | null | undefined) => {
      if (!item) return
      setDeskFocus(item.createdAt, typeof item.cycleNumber === 'number' ? item.cycleNumber : null)
    },
    [setDeskFocus]
  )

  // Planned replay: header tracks the bubble typing. Live: snap to the newest card.
  useEffect(() => {
    if (reveal.typingId) {
      applyFocusFromItem(pagedItems.find((item) => item.id === reveal.typingId))
      return
    }
    if (reveal.showDots) {
      const pending = pagedItems.find((item) => !reveal.visibleIds.has(item.id) && item.thinking !== true)
      applyFocusFromItem(pending)
      return
    }
    if (planMode === 'planned') return
    const latest = latestActivityId
      ? pagedItems.find((item) => item.id === latestActivityId)
      : pagedItems[pagedItems.length - 1]
    applyFocusFromItem(latest)
  }, [
    applyFocusFromItem,
    latestActivityId,
    pagedItems,
    planMode,
    reveal.showDots,
    reveal.typingId,
    reveal.visibleIds,
  ])

  // Settled + manual scroll: date focus + header speaker from the bubble on the focus line.
  // Throttled — measuring every item every scroll frame was a main-thread hitch.
  useEffect(() => {
    const feed = listRootRef.current?.closest('[data-desk-feed]')
    if (!(feed instanceof HTMLElement)) return

    let frame = 0
    let lastSyncMs = 0
    const SYNC_MIN_MS = 100
    const syncFromScroll = (force = false) => {
      if (reveal.typingId || reveal.showDots) return
      const now = performance.now()
      if (!force && now - lastSyncMs < SYNC_MIN_MS) return
      lastSyncMs = now
      const nodes = feed.querySelectorAll<HTMLElement>('[data-desk-item-at]')
      if (!nodes.length) return
      const feedRect = feed.getBoundingClientRect()
      const focusY = feedRect.top + feed.clientHeight * 0.72
      let bestAt: number | null = null
      let bestCycle: number | null = null
      let bestSpeaker: DeskAgent | null = null
      let bestDist = Number.POSITIVE_INFINITY
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i]
        const rect = node.getBoundingClientRect()
        const mid = rect.top + rect.height / 2
        const dist = Math.abs(mid - focusY)
        if (dist >= bestDist) continue
        const at = Number(node.getAttribute('data-desk-item-at'))
        if (!Number.isFinite(at)) continue
        const cycleRaw = node.getAttribute('data-desk-item-cycle')
        const cycle = cycleRaw ? Number(cycleRaw) : NaN
        const speakerRaw = node.getAttribute('data-desk-speaker')
        const speaker =
          speakerRaw === 'sam' || speakerRaw === 'leo' || speakerRaw === 'amina'
            ? speakerRaw
            : null
        bestDist = dist
        bestAt = at
        bestCycle = Number.isFinite(cycle) && cycle > 0 ? cycle : null
        bestSpeaker = speaker
      }
      if (bestAt != null) setDeskFocus(bestAt, bestCycle)
      if (bestSpeaker) setActiveAgent(bestSpeaker)
    }

    const onScroll = () => {
      const distanceFromBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight
      bottomPinnedRef.current = distanceFromBottom <= 48
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        syncFromScroll(false)
      })
    }
    feed.addEventListener('scroll', onScroll, { passive: true })
    syncFromScroll(true)
    onScroll()
    return () => {
      feed.removeEventListener('scroll', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [pagedItems.length, reveal.showDots, reveal.typingId, setActiveAgent, setDeskFocus])

  // Earn panel: keep the vault anchored at the top. Do not pin the feed to the bottom
  // or the expand would jump the viewport downward.
  useEffect(() => {
    const feed = listRootRef.current?.closest('[data-desk-feed]')
    if (!(feed instanceof HTMLElement)) return
    // Part 28: one FAB, mode-local sheet — dismiss when switching desk ↔ vault.
    useRoutingAiStore.getState().setAiSheet('none')
    setYourAiOpen(false)
    setManageAgentOpen(false)
    if (deskChromeMode === 'earn') {
      bottomPinnedRef.current = false
      feed.scrollTop = 0
      return
    }
    bottomPinnedRef.current = true
    feed.scrollTop = feed.scrollHeight
  }, [deskChromeMode, setManageAgentOpen, setYourAiOpen])

  // Keep the latest post pinned while the desk opens and while content grows
  // (typewriter text, grouped ledgers, images). Manual upward scrolling releases the pin.
  useEffect(() => {
    const root = listRootRef.current
    const feed = root?.closest('[data-desk-feed]')
    if (!(root instanceof HTMLElement) || !(feed instanceof HTMLElement)) return

    let frame = 0
    const scrollToBottom = () => {
      if (!bottomPinnedRef.current) return
      if (feed.getAttribute('data-earn-panel') === 'true') return
      feed.scrollTop = feed.scrollHeight
    }
    const scheduleBottom = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(scrollToBottom)
    }

    scrollToBottom()
    scheduleBottom()
    const observer = new ResizeObserver(scheduleBottom)
    observer.observe(root)
    observer.observe(feed)
    return () => {
      observer.disconnect()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])

  useEffect(() => {
    if (skipScrollRef.current) {
      skipScrollRef.current = false
      return
    }
    if (!bottomPinnedRef.current) return
    const feed = listRootRef.current?.closest('[data-desk-feed]')
    if (!(feed instanceof HTMLElement)) return
    if (feed.getAttribute('data-earn-panel') === 'true') return
    feed.scrollTop = feed.scrollHeight
  }, [latestActivityId, thinkingItem?.id, pagedItems.length, reveal.typingId, reveal.showDots])

  const { today, yesterday, last7Days, last30Days, older } = useMemo(
    () => groupByTimePeriod(pagedItems),
    [pagedItems]
  )

  const handleRoutingAsk = async (source: ActivityItem, message: string) => {
    // First-payout hold: SA bank details via chat (any user) — sheet preferred.
    const awaitingPayoutDetails = allItems.some(
      (item) =>
        item.routingAction === 'liquid_now' ||
        item.routingAction === 'payout_details_request' ||
        item.routingAction === 'payout_details_received'
    )
    const looksLikeBankDetails =
      /\d{6,}/.test(message.replace(/\s/g, '')) &&
      /\b(fnb|capitec|absa|nedbank|standard\s*bank|account|beneficiary|swift)\b/i.test(message)
    if (awaitingPayoutDetails || looksLikeBankDetails) {
      const payout = await desk_submitPayoutBankDetails(message)
      if (payout.handled) return
      // Do not fall through to admin routing for end users.
      throw new Error(
        payout.acknowledgement ||
          payout.skipped ||
          'Could not process payout details. Try again.'
      )
    }
    if (deskBlocked || isKycGateItem(source)) {
      throw new Error('Complete KYC before continuing.')
    }
    // Conversion-routing desk planner stays admin-only. Everyone else can fund,
    // convert via keypad, and complete first-payout details above.
    if (!isRoutingAdmin) {
      throw new Error('Send SA bank details here to complete payout.')
    }
    const routing =
      allItems.find(isAwaitingRoutingItem) ||
      allItems.find((item) => Boolean(item.testRunId) && item.thinking !== true)
    const testRunId = source.testRunId || routing?.testRunId
    const cycleNumber = source.cycleNumber || routing?.cycleNumber
    const speaker = addressedDeskAgent(message)
    const who = DESK_TEAM[speaker]
    setThinkingItem({
      id: `thinking-ask-${Date.now()}`,
      kind: 'CONVERSION_ROUTING_INSTRUCTION',
      actor: {
        type: 'ai',
        name: who.name,
        avatarUrl: who.avatar,
      },
      deskSpeaker: speaker,
      title: source.title,
      thinking: true,
      createdAt: Date.now(),
      cycleNumber,
      testRunId,
      awaitingConfirm: false,
      routingAction: 'advice',
      avatarKind: 'convert_zar',
    })
    try {
      await admin_submitConversionRoutingFeedback({
        message,
        testRunId,
        cycleNumber,
        cardCount: 5,
        machineCount: 4,
        assignments: parseRoutingAssignmentsFromBody(source.body || routing?.body),
      })
    } catch (error) {
      setThinkingItem(null)
      throw error
    }
  }

  const handleAcceptProposal = async (item: ActivityItem) => {
    if (deskBlocked) return
    if (!item.proposalId) return
    setThinkingItem({
      id: `thinking-accept-${item.proposalId}`,
      kind: 'CONVERSION_ROUTING_INSTRUCTION',
      actor: {
        type: 'ai',
        name: DESK_TEAM.sam.name,
        avatarUrl: DESK_TEAM.sam.avatar,
      },
      title: item.title,
      thinking: true,
      createdAt: Date.now(),
      cycleNumber: item.cycleNumber,
      testRunId: item.testRunId,
      awaitingConfirm: false,
      routingAction: 'advice',
      avatarKind: 'convert_zar',
    })
    try {
      await admin_submitConversionRoutingFeedback({
        acceptProposalId: item.proposalId,
        testRunId: item.testRunId,
        cycleNumber: item.cycleNumber,
      })
    } catch (error) {
      setThinkingItem(null)
      throw error
    }
  }

  const handleDiscardProposal = async (item: ActivityItem) => {
    if (!item.proposalId) return
    await admin_submitConversionRoutingFeedback({
      discardProposalId: item.proposalId,
      testRunId: item.testRunId,
      cycleNumber: item.cycleNumber,
    })
  }

  const handleRealtime = async () => {
    if (planBusy) return
    setPlanBusy(true)
    try {
      const summary = await admin_exitDeskPlan()
      applyPlanSummary(summary)
      const { resetDeskRevealForLiveRestore } = await import('@/lib/desk/useProgressiveReveal')
      resetDeskRevealForLiveRestore()
    } catch (error) {
      console.error('[Activity] Real time exit failed:', error)
      useDeskPlanStore.getState().setLive()
    } finally {
      setPlanBusy(false)
    }
  }

  const paidOutItems = useMemo(() => allItems.filter(isPaidOutActivity), [allItems])
  const latestYoureSetUpId = useMemo(() => {
    const latest = allItems.find((item) => item.routingAction === 'youre_set_up')
    return latest?.id ?? null
  }, [allItems])

  const sectionProps = {
    latestAwaitingId,
    latestActivityId,
    onRoutingAsk: handleRoutingAsk,
    onAcceptProposal: handleAcceptProposal,
    onDiscardProposal: handleDiscardProposal,
    lockDeskActions: deskBlocked,
    visibleIds: reveal.visibleIds,
    typingId: reveal.typingId,
    isSettled: reveal.isSettled,
    onEntranceComplete: reveal.onTypingComplete,
    planMode,
    planHorizonHours,
    plannedAnchorCycle,
    planBusy,
    catchupActive: reveal.catchupActive,
    onRealtime: () => void handleRealtime(),
    liveSellMznPerZar,
    paidOutItems,
    latestYoureSetUpId,
    deskFeed: allItems,
  }

  const showAgentHeader =
    !yourAiOpen && !manageAgentOpen && !hideHeaderChrome

  return (
    <>
      <div
        className={listStyles.conversationList}
        data-desk-feed
        data-earn-panel={deskChromeMode === 'earn' ? 'true' : undefined}
      >
        <div className={`${styles.activityContainer} ${styles.deskFeed}`} ref={listRootRef}>
          {yourAiOpen ? (
            <div className={styles.activityList}>
              <YourAiPage onBack={() => setYourAiOpen(false)} />
            </div>
          ) : deskChromeMode === 'earn' ? (
            <div className={styles.activityList}>
              <EarnVaultVisual
                onSupply={() => startSupplyUsdcWithPhantom()}
              />
            </div>
          ) : (
            <>
              {hasMore && (
                <div className={styles.activityList}>
                  <button
                    type="button"
                    className={styles.moreButton}
                    onClick={() => {
                      skipScrollRef.current = true
                      setVisibleCount((count) => count + ACTIVITY_PAGE_SIZE)
                    }}
                  >
                    Older
                  </button>
                </div>
              )}
              <ActivitySection title="Older" items={older} {...sectionProps} />
              <ActivitySection title="Last 30 days" items={last30Days} {...sectionProps} />
              <ActivitySection title="Last 7 days" items={last7Days} {...sectionProps} />
              <ActivitySection title="Yesterday" items={yesterday} {...sectionProps} />
              <ActivitySection title="Today" items={today} {...sectionProps} />
              {routingAiState === 'connected' && DESK_AI_HOLD_CONVERT_ENABLED ? (
                <RoutingAiConnectedFeed />
              ) : null}
              {reveal.showDots && !thinkingItem ? (
                <div className={styles.activityList}>
                  <ThinkingPlaceholder speaker={nextRevealSpeaker} />
                </div>
              ) : null}
              {feedItems.length === 0 && routingAiState !== 'connected' && (
                <p className={styles.emptyState}>
                  {searchQuery.trim()
                    ? 'No matching payment activity.'
                    : 'No payment activity yet.'}
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {hideHeaderChrome ? (
        <div className={listStyles.deskExitDock} aria-hidden />
      ) : showYourAiBack ? (
        <div className={listStyles.deskExitDock}>
          <button
            type="button"
            className={listStyles.deskAskCalc}
            aria-label="Back"
            onClick={() => setYourAiOpen(false)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M15 5 8 12l7 7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      ) : (
        <div className={listStyles.deskExitDock}>
          <button
            type="button"
            className={[
              listStyles.deskAskCalc,
              deskChromeMode === 'desk' ? listStyles.deskAskCalcSelected : '',
              // Binance trial only: grey the idle lamp like the idle earn mark (#8A8A92).
              // Phantom mode keeps today's black idle lamp.
              deskChromeMode !== 'desk' &&
              isBinanceHeaderTrialActive(BINANCE_HEADER_TRIAL_ACTIVE)
                ? listStyles.deskAskCalcLampIdleTrial
                : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-label="Desk"
            aria-pressed={deskChromeMode === 'desk'}
            onClick={() => setDeskChromeMode('desk')}
            onContextMenu={(event) => {
              // Dev: long-press / right-click lamp cycles AI mock states.
              event.preventDefault()
              cycleRoutingAi()
            }}
            onPointerDown={(event) => {
              if (event.button !== 0) return
              const target = event.currentTarget
              const timer = window.setTimeout(() => {
                cycleRoutingAi()
              }, 650)
              const clear = () => {
                window.clearTimeout(timer)
                target.removeEventListener('pointerup', clear)
                target.removeEventListener('pointerleave', clear)
                target.removeEventListener('pointercancel', clear)
              }
              target.addEventListener('pointerup', clear)
              target.addEventListener('pointerleave', clear)
              target.addEventListener('pointercancel', clear)
            }}
          >
            <DeskLampIcon size={24} />
          </button>
          <button
            type="button"
            className={[
              listStyles.deskAskCalc,
              listStyles.deskAskCalcEarn,
              deskChromeMode === 'earn' ? listStyles.deskAskCalcEarnSelected : '',
              deskChromeMode === 'earn' && isBinanceHeaderTrialActive(BINANCE_HEADER_TRIAL_ACTIVE)
                ? listStyles.deskAskCalcEarnTrialOn
                : '',
            ]
              .filter(Boolean)
              .join(' ')}
            style={
              deskChromeMode === 'earn' && isBinanceHeaderTrialActive(BINANCE_HEADER_TRIAL_ACTIVE)
                ? {
                    background: getBinanceHeaderTrialChrome()?.onBackground,
                    color: undefined,
                  }
                : undefined
            }
            aria-label="Earn"
            aria-pressed={deskChromeMode === 'earn'}
            onClick={() => setDeskChromeMode('earn')}
          >
            <EarnModeMark
              width={
                isBinanceHeaderTrialActive(BINANCE_HEADER_TRIAL_ACTIVE)
                  ? earnHeaderMarkWidth()
                  : 33
              }
              active={deskChromeMode === 'earn'}
            />
          </button>
        </div>
      )}
      {hideHeaderChrome || showYourAiBack ? null : (
        <div className={listStyles.deskCloseDock}>
          {showAgentHeader ? <AgentHeaderButton /> : null}
          <button
            type="button"
            className={listStyles.deskAskClose}
            aria-label="Close"
            onClick={() => {
              setManageAgentOpen(false)
              setYourAiOpen(false)
              closeNotifications()
            }}
          >
            <X size={18} strokeWidth={1.8} aria-hidden />
          </button>
        </div>
      )}
      <AiConnectSheet />
      {deskChromeMode === 'earn' ? <SignPhantomSiwsSheet /> : null}
      <AiDeskToast />
    </>
  )
}
