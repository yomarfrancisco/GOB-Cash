/**
 * Phase A capital ledger — pure state machine for vault provider float.
 *
 * Buckets on a position:
 *   idle (withdrawableNowUsd) → offered → used/committed → (settle) idle or out
 *   redemptionRequested ⊆ used until cycle release
 *
 * Part 27 Stage 1 mapping (names differ; semantics):
 *   available  ≈ idle
 *   committed  ≈ offered  (deposit auto-commits into the FIFO offer book)
 *   in use     ≈ used
 *   pending withdrawal ≈ redemptionRequested
 * Note: Firestore still dual-writes `committedUsdc` as an alias of `usedUsdc`
 * for older clients — do not read that field as Part 27 "committed".
 *
 * Rules (locked):
 * - Fill: mandate-eligible, then FIFO by offer time
 * - Idle redeem: immediate (leaves the book)
 * - Committed redeem: queue, paid at cycle release (no mid-cycle buyout)
 * - Rewards: only on capital used that cycle (caller supplies margin share)
 */

export const CAPITAL_CORRIDOR = 'MZN_ZAR' as const

export type CapitalBuckets = {
  suppliedUsdc: number
  idleUsdc: number
  offeredUsdc: number
  usedUsdc: number
  redemptionRequestedUsdc: number
  earnedUsdToday: number
}

export type CapitalEventKind =
  | 'deposit_confirmed'
  | 'offer'
  | 'cancel_offer'
  | 'commit'
  | 'redemption_idle'
  | 'redemption_queued'
  | 'settle'
  | 'reward'

export type CapitalOffer = {
  id: string
  uid: string
  amountUsdc: number
  offeredAtMs: number
  corridor: string
  minReturnPct: number
  maxCommitmentHours: number
  status: 'open' | 'committed' | 'cancelled' | 'settled'
}

export type CycleFillContext = {
  corridor: string
  /** Realized / offered return for this cycle (%). */
  cycleReturnPct: number
  /** How long capital stays locked (hours). */
  lockHours: number
  /** How much USDC the desk wants from external providers. */
  demandUsdc: number
}

export type LedgerResult = {
  ok: true
  buckets: CapitalBuckets
  amountUsdc: number
} | {
  ok: false
  error: string
  buckets: CapitalBuckets
}

function roundUsdc(n: number): number {
  return Math.round(Math.max(0, n) * 1e6) / 1e6
}

export function emptyBuckets(): CapitalBuckets {
  return {
    suppliedUsdc: 0,
    idleUsdc: 0,
    offeredUsdc: 0,
    usedUsdc: 0,
    redemptionRequestedUsdc: 0,
    earnedUsdToday: 0,
  }
}

/** Normalize / clamp a raw position snapshot into buckets. */
export function bucketsFromPosition(raw: Record<string, unknown> | null | undefined): CapitalBuckets {
  const suppliedUsdc = roundUsdc(Number(raw?.suppliedUsdc) || 0)
  const idleUsdc = roundUsdc(
    Number(raw?.withdrawableNowUsd ?? raw?.idleUsdc) || 0
  )
  const offeredUsdc = roundUsdc(Number(raw?.offeredUsdc) || 0)
  const usedUsdc = roundUsdc(
    Number(raw?.usedUsdc) || Number(raw?.committedUsdc) || 0
  )
  const redemptionRequestedUsdc = roundUsdc(
    Math.min(usedUsdc, Number(raw?.redemptionRequestedUsdc) || 0)
  )
  const earnedUsdToday = roundUsdc(Number(raw?.earnedUsdToday) || 0)
  return {
    suppliedUsdc,
    idleUsdc,
    offeredUsdc,
    usedUsdc,
    redemptionRequestedUsdc,
    earnedUsdToday,
  }
}

/** Firestore fields to merge onto users/{uid}/vault/position. */
export function positionPatchFromBuckets(b: CapitalBuckets): Record<string, number> {
  return {
    suppliedUsdc: roundUsdc(b.suppliedUsdc),
    withdrawableNowUsd: roundUsdc(b.idleUsdc),
    offeredUsdc: roundUsdc(b.offeredUsdc),
    usedUsdc: roundUsdc(b.usedUsdc),
    committedUsdc: roundUsdc(b.usedUsdc),
    redemptionRequestedUsdc: roundUsdc(b.redemptionRequestedUsdc),
    earnedUsdToday: roundUsdc(b.earnedUsdToday),
  }
}

export function offerIdle(buckets: CapitalBuckets, amountUsdc: number): LedgerResult {
  const amount = roundUsdc(amountUsdc)
  if (!(amount > 0)) {
    return { ok: false, error: 'amountUsdc must be positive', buckets }
  }
  if (amount > buckets.idleUsdc + 1e-9) {
    return {
      ok: false,
      error: `Only ${buckets.idleUsdc} USDC idle; cannot offer ${amount}`,
      buckets,
    }
  }
  return {
    ok: true,
    amountUsdc: amount,
    buckets: {
      ...buckets,
      idleUsdc: roundUsdc(buckets.idleUsdc - amount),
      offeredUsdc: roundUsdc(buckets.offeredUsdc + amount),
    },
  }
}

export function cancelOffer(buckets: CapitalBuckets, amountUsdc: number): LedgerResult {
  const amount = roundUsdc(amountUsdc)
  if (!(amount > 0)) {
    return { ok: false, error: 'amountUsdc must be positive', buckets }
  }
  if (amount > buckets.offeredUsdc + 1e-9) {
    return {
      ok: false,
      error: `Only ${buckets.offeredUsdc} USDC offered; cannot cancel ${amount}`,
      buckets,
    }
  }
  return {
    ok: true,
    amountUsdc: amount,
    buckets: {
      ...buckets,
      offeredUsdc: roundUsdc(buckets.offeredUsdc - amount),
      idleUsdc: roundUsdc(buckets.idleUsdc + amount),
    },
  }
}

/**
 * Commit offered capital into the cycle (idle offers only — already reserved as offered).
 */
export function commitOffered(buckets: CapitalBuckets, amountUsdc: number): LedgerResult {
  const amount = roundUsdc(amountUsdc)
  if (!(amount > 0)) {
    return { ok: false, error: 'amountUsdc must be positive', buckets }
  }
  if (amount > buckets.offeredUsdc + 1e-9) {
    return {
      ok: false,
      error: `Only ${buckets.offeredUsdc} USDC offered; cannot commit ${amount}`,
      buckets,
    }
  }
  return {
    ok: true,
    amountUsdc: amount,
    buckets: {
      ...buckets,
      offeredUsdc: roundUsdc(buckets.offeredUsdc - amount),
      usedUsdc: roundUsdc(buckets.usedUsdc + amount),
    },
  }
}

/**
 * Request redemption.
 * - From idle: leaves the book immediately (principal out).
 * - From used: queues until settle (cannot exceed used − already queued).
 * Offered capital must be cancelled first.
 */
export function requestRedemption(
  buckets: CapitalBuckets,
  amountUsdc: number
): LedgerResult & { mode?: 'idle' | 'queued' } {
  const amount = roundUsdc(amountUsdc)
  if (!(amount > 0)) {
    return { ok: false, error: 'amountUsdc must be positive', buckets }
  }

  const idleTake = Math.min(amount, buckets.idleUsdc)
  const remaining = roundUsdc(amount - idleTake)
  const queueable = roundUsdc(buckets.usedUsdc - buckets.redemptionRequestedUsdc)

  if (remaining > queueable + 1e-9) {
    return {
      ok: false,
      error:
        remaining > 0 && queueable <= 0
          ? 'Committed capital cannot leave mid-cycle. Cancel an offer first, or wait for cycle release.'
          : `Can redeem ${roundUsdc(idleTake + queueable)} USDC now (idle + queued capacity); asked for ${amount}`,
      buckets,
    }
  }

  let next: CapitalBuckets = { ...buckets }
  if (idleTake > 0) {
    next = {
      ...next,
      idleUsdc: roundUsdc(next.idleUsdc - idleTake),
      suppliedUsdc: roundUsdc(next.suppliedUsdc - idleTake),
    }
  }
  if (remaining > 0) {
    next = {
      ...next,
      redemptionRequestedUsdc: roundUsdc(next.redemptionRequestedUsdc + remaining),
    }
  }

  return {
    ok: true,
    amountUsdc: amount,
    mode: remaining > 0 ? 'queued' : 'idle',
    buckets: next,
  }
}

/**
 * Settle a cycle for this position.
 * - Provider reward (pro-rata share of cycle margin) is added to earned + idle (stays as USDC reward).
 * - Queued redemption leaves with its principal (and does not keep the reward on-book — reward stays idle).
 * - Remaining used principal returns to idle.
 */
export function settleCycle(
  buckets: CapitalBuckets,
  rewardUsdc: number
): LedgerResult & { releasedUsdc: number; returnedToIdleUsdc: number } {
  const reward = roundUsdc(rewardUsdc)
  const used = buckets.usedUsdc
  const queued = Math.min(buckets.redemptionRequestedUsdc, used)
  const toIdle = roundUsdc(used - queued)

  const next: CapitalBuckets = {
    suppliedUsdc: roundUsdc(buckets.suppliedUsdc - queued + reward),
    idleUsdc: roundUsdc(buckets.idleUsdc + toIdle + reward),
    offeredUsdc: buckets.offeredUsdc,
    usedUsdc: 0,
    redemptionRequestedUsdc: 0,
    earnedUsdToday: roundUsdc(buckets.earnedUsdToday + reward),
  }

  return {
    ok: true,
    amountUsdc: used,
    buckets: next,
    releasedUsdc: queued,
    returnedToIdleUsdc: toIdle,
  }
}

export function offerEligible(offer: CapitalOffer, cycle: CycleFillContext): boolean {
  if (offer.status !== 'open') return false
  if (!(offer.amountUsdc > 0)) return false
  if (offer.corridor !== cycle.corridor) return false
  if (offer.minReturnPct > cycle.cycleReturnPct + 1e-9) return false
  if (offer.maxCommitmentHours < cycle.lockHours - 1e-9) return false
  return true
}

/**
 * Eligible first, then FIFO by offeredAtMs. Returns partial fills when demand runs out.
 */
export function fillOffersFifo(
  offers: CapitalOffer[],
  cycle: CycleFillContext
): Array<{ offer: CapitalOffer; fillUsdc: number }> {
  const eligible = offers
    .filter((o) => offerEligible(o, cycle))
    .sort((a, b) => a.offeredAtMs - b.offeredAtMs || a.id.localeCompare(b.id))

  let remaining = roundUsdc(cycle.demandUsdc)
  const fills: Array<{ offer: CapitalOffer; fillUsdc: number }> = []
  for (const offer of eligible) {
    if (remaining <= 0) break
    const fillUsdc = roundUsdc(Math.min(offer.amountUsdc, remaining))
    if (!(fillUsdc > 0)) continue
    fills.push({ offer, fillUsdc })
    remaining = roundUsdc(remaining - fillUsdc)
  }
  return fills
}

/**
 * Provider share of *vault-attributable* margin, pro-rata to capital used.
 * Default 40% — never pass desk-wide margin here; attribute first.
 */
export function providerRewardFromMargin(params: {
  marginUsdc: number
  providerSharePct?: number
  usedUsdc: number
  totalUsedUsdc: number
}): number {
  const sharePct =
    params.providerSharePct != null && Number.isFinite(params.providerSharePct)
      ? Math.max(0, Math.min(1, Number(params.providerSharePct)))
      : 0.4
  const pool = roundUsdc(Math.max(0, params.marginUsdc) * sharePct)
  if (!(params.totalUsedUsdc > 0) || !(params.usedUsdc > 0)) return 0
  return roundUsdc((pool * params.usedUsdc) / params.totalUsedUsdc)
}
