/**
 * Phase C — opportunity / rate snapshots for agents (read path).
 */

import { liveLiquidityRatePct } from './liquidityRateCurve'

export const OPPORTUNITY_CORRIDOR = 'MZN_ZAR' as const

export type OpportunitySnapshot = {
  atMs: number
  cycleDay: string
  corridor: typeof OPPORTUNITY_CORRIDOR
  cycleReturnPct: number
  lockHours: number
  cutoff: string
  returnAt: string
  demandUsdc: number
  openOfferUsdc: number
  filledUsdc: number
  /** filled / max(demand, filled) — how much of desk demand was covered by providers. */
  utilizationPct: number
  status: 'open' | 'committed' | 'settled' | 'preopen'
  expectedMarginUsdc: number | null
  realizedMarginUsdc: number | null
  shortfallZar: number | null
  usdZar: number | null
}

export function utilizationPct(filledUsdc: number, demandUsdc: number): number {
  const filled = Math.max(0, Number(filledUsdc) || 0)
  const demand = Math.max(0, Number(demandUsdc) || 0)
  const denom = Math.max(filled, demand)
  if (!(denom > 0)) return 0
  return Math.round((100 * filled) / denom * 100) / 100
}

/**
 * Live supplier daily return — liquidity curve (≈0.55–1.2% band with seasonality).
 * Mirrors src/lib/vault/liquidityRateCurve.ts / deliveryNote.liveNoteRatePct.
 */
export function liveCycleReturnPct(atMs: number = Date.now()): number {
  return liveLiquidityRatePct(atMs)
}

export function defaultLockHours(): number {
  return 18
}

export function buildOpportunitySnapshot(params: {
  atMs?: number
  cycleDay: string
  cycleReturnPct?: number
  lockHours?: number
  demandUsdc?: number
  openOfferUsdc?: number
  filledUsdc?: number
  status?: OpportunitySnapshot['status']
  expectedMarginUsdc?: number | null
  realizedMarginUsdc?: number | null
  shortfallZar?: number | null
  usdZar?: number | null
}): OpportunitySnapshot {
  const atMs = params.atMs ?? Date.now()
  const demandUsdc = Math.max(0, Number(params.demandUsdc) || 0)
  const filledUsdc = Math.max(0, Number(params.filledUsdc) || 0)
  const openOfferUsdc = Math.max(0, Number(params.openOfferUsdc) || 0)
  const cycleReturnPct =
    params.cycleReturnPct != null && Number.isFinite(Number(params.cycleReturnPct))
      ? Number(params.cycleReturnPct)
      : liveCycleReturnPct(atMs)
  return {
    atMs,
    cycleDay: params.cycleDay,
    corridor: OPPORTUNITY_CORRIDOR,
    cycleReturnPct,
    lockHours: params.lockHours ?? defaultLockHours(),
    cutoff: '15:00 SAST',
    returnAt: '09:00 SAST next day',
    demandUsdc,
    openOfferUsdc,
    filledUsdc,
    utilizationPct: utilizationPct(filledUsdc, demandUsdc),
    status: params.status || 'preopen',
    expectedMarginUsdc:
      params.expectedMarginUsdc == null ? null : Number(params.expectedMarginUsdc),
    realizedMarginUsdc:
      params.realizedMarginUsdc == null ? null : Number(params.realizedMarginUsdc),
    shortfallZar: params.shortfallZar == null ? null : Number(params.shortfallZar),
    usdZar: params.usdZar == null ? null : Number(params.usdZar),
  }
}

/** Agent-facing opportunity card (current + recent history). */
export function opportunityFeedPayload(
  current: OpportunitySnapshot,
  history: OpportunitySnapshot[],
  mandate: unknown
) {
  return {
    ok: true as const,
    opportunity: current,
    opportunities: [current],
    history: history.slice(0, 14),
    mandate,
    note:
      'Offer idle USDC with tool supply (amountUsdc). Fills are mandate-eligible then FIFO. Rates are variable — not a fixed APY.',
  }
}
