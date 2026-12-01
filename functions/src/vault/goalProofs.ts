/**
 * Phase F — Goal metrics + proof reconciliation (pure).
 */

export const PROOF_EPSILON_USDC = 0.01

export type VaultBookTotals = {
  idleUsdc: number
  offeredUsdc: number
  usedUsdc: number
}

export type GoalProofInput = {
  atMs: number
  usdcOnChain: number | null
  book: VaultBookTotals
  zarReserve: number
  mznReserve: number
  usdZar: number
  utilizationPct: number
  lockHours: number
  providerReturnPct: number | null
  connectedProviderAgents: number
  withdrawalsTotal: number
  withdrawalsAiInstructed: number
  lastCycle: {
    cycleDay: string
    filledUsdc: number
    marginUsdc: number
    status: string
    providerShareUsdc?: number | null
  } | null
  treasuryAddress: string
  usdcMint: string
}

export function liabilitiesUsdc(book: VaultBookTotals): number {
  return round6(
    Math.max(0, book.idleUsdc) + Math.max(0, book.offeredUsdc) + Math.max(0, book.usedUsdc)
  )
}

export function gapUsdc(onChain: number, liabilities: number): number {
  return round6(onChain - liabilities)
}

export function ownFloatUsdc(zarReserve: number, usdZar: number): number {
  const fx = usdZar > 0 ? usdZar : 18.1
  return round6(Math.max(0, zarReserve) / fx)
}

export function externalCapitalMultiple(usedUsdc: number, ownFloat: number): number | null {
  if (!(ownFloat > PROOF_EPSILON_USDC)) return null
  return round4(Math.max(0, usedUsdc) / ownFloat)
}

export function providerReturnPct(params: {
  filledUsdc: number
  providerShareUsdc?: number | null
  cycleReturnPct?: number | null
}): number | null {
  const filled = Math.max(0, params.filledUsdc)
  const share = Number(params.providerShareUsdc)
  if (filled > PROOF_EPSILON_USDC && Number.isFinite(share) && share >= 0) {
    return round4((100 * share) / filled)
  }
  const pct = Number(params.cycleReturnPct)
  if (Number.isFinite(pct) && pct >= 0) return round4(pct)
  return null
}

export function aiInstructedPayoutSharePct(total: number, ai: number): number | null {
  if (!(total > 0)) return null
  return round4((100 * Math.max(0, ai)) / total)
}

export function buildGoalProofPayload(input: GoalProofInput) {
  const liabilities = liabilitiesUsdc(input.book)
  const onChain = input.usdcOnChain
  const gap = onChain == null ? null : gapUsdc(onChain, liabilities)
  const reconciled =
    onChain != null && gap != null ? Math.abs(gap) <= PROOF_EPSILON_USDC : false
  const ownFloat = ownFloatUsdc(input.zarReserve, input.usdZar)
  const multiple = externalCapitalMultiple(input.book.usedUsdc, ownFloat)
  const last = input.lastCycle
  const returnPct = last
    ? providerReturnPct({
        filledUsdc: last.filledUsdc,
        providerShareUsdc: last.providerShareUsdc,
      })
    : input.providerReturnPct

  return {
    atMs: input.atMs,
    corridor: 'MZN_ZAR' as const,
    reconciled,
    treasury: {
      solanaAddress: input.treasuryAddress,
      usdcMint: input.usdcMint,
      usdcOnChain: onChain,
      solscanAccountUrl: `https://solscan.io/account/${input.treasuryAddress}`,
    },
    vaultBook: {
      idleUsdc: round6(input.book.idleUsdc),
      offeredUsdc: round6(input.book.offeredUsdc),
      usedUsdc: round6(input.book.usedUsdc),
      liabilitiesUsdc: liabilities,
      gapUsdc: gap,
    },
    reserves: {
      zar: round2(input.zarReserve),
      mzn: round2(input.mznReserve),
    },
    goal: {
      externalCapitalMultiple: multiple,
      ownFloatUsdc: ownFloat,
      utilizationPct: round4(input.utilizationPct),
      typicalLockHours: input.lockHours,
      providerReturnPctLastCycle: returnPct ?? input.providerReturnPct,
      connectedProviderAgents: input.connectedProviderAgents,
      aiInstructedPayoutSharePct: aiInstructedPayoutSharePct(
        input.withdrawalsTotal,
        input.withdrawalsAiInstructed
      ),
      withdrawalsTotal: input.withdrawalsTotal,
      withdrawalsAiInstructed: input.withdrawalsAiInstructed,
    },
    lastCycle: last,
  }
}

function round6(n: number): number {
  return Math.round((Number(n) || 0) * 1e6) / 1e6
}
function round4(n: number): number {
  return Math.round((Number(n) || 0) * 1e4) / 1e4
}
function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100
}
