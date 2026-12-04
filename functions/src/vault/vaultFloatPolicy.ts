/**
 * Desk float vs vault float — ceilings, cutoff, and reward attribution.
 * @see docs/vault-float-margin-attribution.md
 */
import { DAILY_LIQUID_ZAR_CAP } from '../treasury/dailyLiquidZar'

/** Per-user same-day liquid ZAR covered by desk float (routing + own books). */
export const DESK_FLOAT_CEILING_ZAR = DAILY_LIQUID_ZAR_CAP // 100_000

/** Share of *vault-attributable* margin paid to providers (rest stays with PAGA). */
export const VAULT_PROVIDER_SHARE_PCT = 0.4

/** SAST hour after which vault USDC cannot augment same-day payout. */
export const VAULT_SAME_DAY_CUTOFF_HOUR_SAST = 15

function roundUsdc(n: number): number {
  return Math.round(Math.max(0, n) * 1e6) / 1e6
}

/**
 * Margin that may be shared with vault providers.
 * Until legs are tagged desk|vault: never more than used × return%.
 * Desk / floatless margin stays with PAGA.
 */
export function vaultAttributableMarginUsdc(params: {
  marginTotalUsdc: number
  totalVaultUsedUsdc: number
  cycleReturnPct: number
}): number {
  const total = Math.max(0, Number(params.marginTotalUsdc) || 0)
  const used = Math.max(0, Number(params.totalVaultUsedUsdc) || 0)
  const pct = Math.max(0, Number(params.cycleReturnPct) || 0)
  if (!(used > 0) || !(pct > 0)) return 0
  const floor = roundUsdc(used * (pct / 100))
  return roundUsdc(Math.min(total, floor))
}

export function providerPoolFromVaultMargin(params: {
  marginVaultUsdc: number
  providerSharePct?: number
}): number {
  const share =
    params.providerSharePct != null && Number.isFinite(params.providerSharePct)
      ? Math.max(0, Math.min(1, Number(params.providerSharePct)))
      : VAULT_PROVIDER_SHARE_PCT
  return roundUsdc(Math.max(0, Number(params.marginVaultUsdc) || 0) * share)
}

/** True when SAST clock is strictly before the same-day vault cutoff (15:00). */
export function isBeforeVaultSameDayCutoff(nowMs: number): boolean {
  const sast = new Date(nowMs + 2 * 3600_000)
  return sast.getUTCHours() < VAULT_SAME_DAY_CUTOFF_HOUR_SAST
}
