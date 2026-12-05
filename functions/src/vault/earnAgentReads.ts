/**
 * Part 27 Stage 3 — read payloads for vault MCP (position, terms, capacity,
 * withdrawal status, cycle history, risk disclosure).
 */
import * as admin from 'firebase-admin'
import { bucketsFromPosition } from './capitalLedger'
import {
  buildLiveOpportunity,
  loadOpportunityHistory,
} from './capitalOpportunityStore'
import { liveCycleReturnPct } from './capitalOpportunity'
import { loadVaultSafety } from './vaultSafety'
import { buildCycleRiskWire } from './cycleRisk'

function db() {
  return admin.firestore()
}

function roundUsdc(n: number): number {
  return Math.round(Math.max(0, n) * 1e6) / 1e6
}

function formatExpectedBy(ms: number): string {
  const sast = new Date(ms + 2 * 3600_000)
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const day = days[sast.getUTCDay()]
  const hh = String(sast.getUTCHours()).padStart(2, '0')
  const mm = String(sast.getUTCMinutes()).padStart(2, '0')
  return `${day} ${hh}:${mm}`
}

export type PendingUsdcWithdrawalView = {
  id: string
  amountUsdc: number
  status: 'processing' | 'scheduled' | 'paid'
  expectedByMs: number
  expectedByLabel: string
  toWallet: string
  createdAtMs: number
  paidAtMs: number | null
  txHash: string | null
} | null

function asPendingWithdrawal(raw: unknown): PendingUsdcWithdrawalView {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const id = String(o.id || '')
  const amountUsdc = roundUsdc(Number(o.amountUsdc) || 0)
  const statusRaw = String(o.status || '')
  const status =
    statusRaw === 'processing' || statusRaw === 'scheduled' || statusRaw === 'paid'
      ? statusRaw
      : null
  const expectedByMs = Number(o.expectedByMs) || 0
  if (!id || !(amountUsdc > 0) || !status || !expectedByMs) return null
  return {
    id,
    amountUsdc,
    status,
    expectedByMs,
    expectedByLabel: formatExpectedBy(expectedByMs),
    toWallet: String(o.toWallet || ''),
    createdAtMs: Number(o.createdAtMs) || 0,
    paidAtMs: o.paidAtMs == null ? null : Number(o.paidAtMs) || null,
    txHash: o.txHash == null ? null : String(o.txHash),
  }
}

/**
 * Part 27 five balances + ledger aliases for older clients.
 * available ≈ idle, committed ≈ offered (FIFO queue), inUse ≈ used.
 */
export function buildPart27Position(
  raw: Record<string, unknown> | undefined,
  redeemToWallet: string | null
) {
  const p = raw || {}
  const b = bucketsFromPosition(p)
  const pendingWithdrawal = asPendingWithdrawal(p.pendingUsdcWithdrawal)
  const pagPoints = Math.max(0, Number(p.pagAccrued) || 0)

  return {
    // Part 27 names
    availableUsdc: b.idleUsdc,
    committedUsdc: b.offeredUsdc,
    inUseUsdc: b.usedUsdc,
    pendingWithdrawalUsdc: pendingWithdrawal?.amountUsdc ?? 0,
    pagPoints,
    // Pending withdrawal detail (also via get_withdrawal_status)
    pendingWithdrawal,
    // Legacy / internal aliases
    suppliedUsdc: b.suppliedUsdc,
    idleUsdc: b.idleUsdc,
    offeredUsdc: b.offeredUsdc,
    usedUsdc: b.usedUsdc,
    redemptionRequestedUsdc: b.redemptionRequestedUsdc,
    withdrawableNowUsd: b.idleUsdc,
    earnedUsdToday: b.earnedUsdToday,
    linkedSolanaWallet: p.linkedSolanaWallet == null ? null : String(p.linkedSolanaWallet),
    redeemToWallet,
    note:
      'Part 27: available=idle, committed=FIFO offered (not yet used), inUse=funding deliveries. Legacy committedUsdc on the Firestore doc still means used — prefer inUseUsdc / offeredUsdc here.',
  }
}

/** Part 35 — late bump when deliveries run past return (UI + MCP stay aligned). */
export const RATE_PANEL_LATE_BUMP_PCT = 0.25

export async function vaultTermsPayload() {
  const now = Date.now()
  const safety = await loadVaultSafety()
  const liveReturnPct = liveCycleReturnPct(now)
  return {
    ok: true as const,
    corridor: 'MZN_ZAR',
    deposit: {
      asset: 'USDC',
      chain: 'Solana',
      treasury: '2pVRNVuUekuTgpY7nCj7aUD1mZ7LApBNspxVCiuTYHyh',
      mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      autoCommit: true,
      depositsPaused: safety.depositsPaused,
      pauseReason: safety.pauseReason,
      note:
        'Send SPL USDC to treasury (or pay solanaPayUrl from deposit_instructions). Confirmed deposits auto-commit into the FIFO offer book (idle → committed/offered).',
    },
    caps: {
      maxUsdcPerWallet: safety.maxUsdcPerWallet,
      maxUsdcPerCycle: safety.maxUsdcPerCycle,
      minMeaningfulUsdc: 5_000,
    },
    cycle: {
      cutoff: '15:00 SAST',
      returnAt: '09:00 SAST next day',
      typicalLockHours: 18,
      liveReturnPct,
      openRatePct: 1.0,
      afternoonTroughPct: 0.55,
      lateBumpPct: RATE_PANEL_LATE_BUMP_PCT,
      corridorMarginBandPct: [10, 12],
      fillRule: 'Mandate-eligible offers, then FIFO by offer time',
      deskFloatCeilingZar: 100_000,
      providerShareOfVaultMarginPct: 40,
      vaultSameDayCutoffSast: '15:00',
      note:
        'Providers earn only on vault-attributable margin (capital actually used), at 40% of that slice. Desk float (routing + own books) up to R100k/user/day keeps 100% with PAGA. Same-day vault beyond R100k only before 15:00 SAST. Daily yield follows the liquidity curve (~0.55–1.2%). Variable — not a fixed APY.',
    },
    rewards: {
      unit: 'PAG',
      accrual: 'Accrues on USDC that funds deliveries (in use) for the cycle; stored as pagAccrued until claim is gated live.',
      claimToUsdc: 'Claim converts PAG→USDC under the live rule and uses the same ≤24h withdrawal pipeline to the deposit wallet. Claim is feature-gated.',
      withdrawTogether: true,
    },
    withdrawal: {
      destination: 'Deposit wallet only (linkedSolanaWallet). No destination field.',
      slaHours: 24,
      statuses: ['processing', 'scheduled', 'paid'] as const,
      midCycle: 'In-use capital cannot leave mid-cycle; idle + offered (cancel) can.',
    },
    auth: {
      pairingApiKey: true,
      siwsForWrites: true,
      oauthReadOnly:
        'Directory OAuth Bearer (paga_oauth_*) is accepted for read tools; writes require paired API key + SIWS.',
    },
  }
}

export function riskDisclosurePayload() {
  return {
    ok: true as const,
    disclosures: [
      'USDC funding deliveries leaves the on-chain treasury into the MZN↔ZAR corridor until cycle return.',
      'Returns are variable and depend on desk demand, FX, and settlement — not a fixed APY or guaranteed yield.',
      'In-use capital cannot be withdrawn mid-cycle; idle/offered capital can leave to the deposit wallet within ~24h.',
      'PAGA never holds agent or Phantom private keys. Agents propose; wallet signatures move funds.',
      'Outside providers lending USDC for a share of margin may be regulated activity — claim→USDC remains legally gated.',
      'Bank routing can pause deposits (circuit breaker via vaultSafety.depositsPaused).',
      'Per-wallet and per-cycle USDC caps are enforced server-side before credit and commit.',
      'Deposit source wallets are screened (KYT/sanctions denylist stub) before ledger credit.',
      'Mutating MCP writes require SIWS once an agent wallet is registered; idempotencyKey is supported on withdrawals.',
      'Directory OAuth tokens are read-only on the vault MCP.',
    ],
  }
}

export async function capacityPayload(mandate: unknown) {
  const current = await buildLiveOpportunity()
  const remainingDemandUsdc = roundUsdc(
    Math.max(0, current.demandUsdc - current.filledUsdc)
  )
  const openCapacityUsdc = roundUsdc(
    Math.max(remainingDemandUsdc, 0) // desk still needs this much; open offers sit ahead in FIFO
  )
  return {
    ok: true as const,
    current: {
      cycleDay: current.cycleDay,
      status: current.status,
      cycleReturnPct: current.cycleReturnPct,
      lockHours: current.lockHours,
      cutoff: current.cutoff,
      returnAt: current.returnAt,
      demandUsdc: current.demandUsdc,
      filledUsdc: current.filledUsdc,
      openOfferUsdc: current.openOfferUsdc,
      utilizationPct: current.utilizationPct,
      remainingDemandUsdc,
      openCapacityUsdc,
    },
    next: {
      note: 'Next cycle opens after today’s returnAt; liveReturnPct will refresh in the open window.',
      expectedCutoff: current.cutoff,
      expectedReturnAt: current.returnAt,
      liveReturnPctHint: liveCycleReturnPct(Date.now()),
    },
    mandate,
  }
}

export async function withdrawalStatusPayload(uid: string) {
  const pos = await db().collection('users').doc(uid).collection('vault').doc('position').get()
  const pending = asPendingWithdrawal(pos.data()?.pendingUsdcWithdrawal)

  const snap = await db()
    .collection('users')
    .doc(uid)
    .collection('vaultWithdrawals')
    .orderBy('createdAtMs', 'desc')
    .limit(10)
    .get()

  const recent = snap.docs.map((d) => {
    const w = d.data()
    const expectedByMs = Number(w.expectedByMs) || 0
    return {
      id: String(w.id || d.id),
      amountUsdc: roundUsdc(Number(w.amountUsdc) || 0),
      status: String(w.status || ''),
      expectedByMs,
      expectedByLabel: expectedByMs ? formatExpectedBy(expectedByMs) : null,
      toWallet: String(w.toWallet || ''),
      createdAtMs: Number(w.createdAtMs) || 0,
      paidAtMs: w.paidAtMs == null ? null : Number(w.paidAtMs) || null,
      txHash: w.txHash == null ? null : String(w.txHash),
    }
  })

  return {
    ok: true as const,
    pending,
    recent,
    note:
      pending == null
        ? 'No open vault USDC withdrawal.'
        : pending.status === 'paid'
          ? 'Latest withdrawal marked paid.'
          : `Open withdrawal ${pending.status}; arrives by ${pending.expectedByLabel} (≤24h).`,
  }
}

export async function cycleHistoryPayload(limit = 14) {
  const history = await loadOpportunityHistory(Math.min(30, Math.max(1, limit)))
  return {
    ok: true as const,
    cycles: history.map((h) => ({
      cycleDay: h.cycleDay,
      status: h.status,
      cycleReturnPct: h.cycleReturnPct,
      demandUsdc: h.demandUsdc,
      filledUsdc: h.filledUsdc,
      utilizationPct: h.utilizationPct,
      expectedMarginUsdc: h.expectedMarginUsdc,
      realizedMarginUsdc: h.realizedMarginUsdc,
      lockHours: h.lockHours,
      atMs: h.atMs,
    })),
  }
}

/** Parts 38–39 — same cycle + delivery-risk object the Earn UI uses. */
export async function cycleRiskPayload() {
  const history = await loadOpportunityHistory(30)
  const cyclesSnap = await db()
    .collection('vaultCycles')
    .orderBy('committedAtMs', 'desc')
    .limit(30)
    .get()
    .catch(() => null)
  const hints = [
    ...history.map((h) => ({
      cycleDay: h.cycleDay,
      status: h.status,
      atMs: h.atMs,
      lockHours: h.lockHours,
    })),
    ...((cyclesSnap?.docs || []).map((d) => {
      const x = d.data()
      return {
        cycleDay: String(x.cycleDay || d.id),
        status: String(x.status || ''),
        atMs: Number(x.settledAtMs) || Number(x.committedAtMs) || 0,
        committedAtMs: Number(x.committedAtMs) || 0,
        settledAtMs: Number(x.settledAtMs) || 0,
        lockHours: Number(x.lockHours) || 0,
      }
    }) || []),
  ]
  return {
    ok: true as const,
    ...buildCycleRiskWire({ cycleHints: hints }),
  }
}

/** Machine summary of docs/vault-model-data-spec.md for agents. */
export async function dataCatalogPayload() {
  const { ensureRiskConfig } = await import('./riskConfig')
  const risk = await ensureRiskConfig()
  return {
    ok: true as const,
    spec: 'docs/vault-model-data-spec.md',
    riskConfigVersion: risk.version,
    rows: [
      { id: '1', name: 'vaultCycles', status: 'LIVE', store: 'vaultCycles' },
      {
        id: '2',
        name: 'vaultFloatSnapshots',
        status: 'LIVE',
        store: 'vaultFloatSnapshots',
        cadence: 'every 15 minutes',
      },
      {
        id: '3',
        name: 'offers_opportunity',
        status: 'LIVE_PARTIAL',
        store: 'vaultCapitalOffers,vaultOpportunity',
      },
      { id: '4', name: 'routeEvidence', status: 'PARTIAL', store: 'routeEvidence' },
      { id: '5', name: 'bankExposure', status: 'BUILD', store: 'bankExposure' },
      { id: '6', name: 'lossEvents', status: 'BUILD', store: 'lossEvents' },
      { id: '7', name: 'cycleEconomics', status: 'LIVE', store: 'vaultCycles' },
      { id: '9', name: 'holidays', status: 'LIVE', store: 'data/holidays-za-mz.json' },
      { id: '10', name: 'fxHourly', status: 'LIVE', store: 'fxHourlyMznZar' },
      { id: '11', name: 'usdcPeg', status: 'LIVE', store: 'marketRisk/usdc_peg' },
      {
        id: '15a',
        name: 'eurobond_mz_spread',
        status: 'LIVE',
        store: 'marketRisk/eurobond_mz',
        note: 'Indicative; use spread vs UST DGS3, not raw yield',
      },
      { id: '15b', name: 'mzn_tbills', status: 'BUILD' },
      { id: '15c', name: 'mzn_ot', status: 'MANUAL' },
      { id: 'D', name: 'riskConfig', status: 'LIVE', store: 'riskConfig/current' },
    ],
  }
}

export async function floatSeriesPayload(limit = 96) {
  const { loadLatestFloatSnapshot, loadRecentFloatSnapshots } = await import(
    './vaultFloatSnapshot'
  )
  const [latest, series] = await Promise.all([
    loadLatestFloatSnapshot(),
    loadRecentFloatSnapshots(limit),
  ])
  return {
    ok: true as const,
    latest,
    series,
    note: 'vaultInUsePct = used/supplied. Past Today-chart samples; future is still forecast in UI.',
  }
}

export async function marketRiskPayload() {
  const { ensureRiskConfig } = await import('./riskConfig')
  const [latest, eurobond, peg, risk] = await Promise.all([
    db().collection('marketRisk').doc('latest').get(),
    db().collection('marketRisk').doc('eurobond_mz').get(),
    db().collection('marketRisk').doc('usdc_peg').get(),
    ensureRiskConfig(),
  ])
  return {
    ok: true as const,
    latest: latest.exists ? latest.data() : null,
    eurobond: eurobond.exists ? eurobond.data() : null,
    usdcPeg: peg.exists ? peg.data() : null,
    riskConfig: {
      version: risk.version,
      countrySpreadAmberBpsWeek: risk.countrySpreadAmberBpsWeek,
      usdcPegAlert: risk.usdcPegAlert,
    },
    note:
      'Eurobond quotes are indicative (African Eurobonds). Prefer spreadBps over askYieldPct for Country chip.',
  }
}
