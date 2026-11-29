import type { VaultPosition } from '@/store/vault'

/**
 * Temporary off-chain PAG accrual model.
 *
 * If Firestore starts sending `pagAccrued`, the UI uses that directly.
 * Until then we derive a fallback from USDC actually used for deliveries
 * so the claim path can later switch to an on-chain mint/transfer without
 * changing the component contract.
 */
const FALLBACK_PAG_PER_USED_USDC = 1240 / 3000

export function pagRatePerUsd(mtPerUsd: number): number {
  const n = Number(mtPerUsd) || 0
  return n > 0 ? n : 0
}

export function pagAccrued(position: VaultPosition): number {
  const stored = Number((position as VaultPosition & { pagAccrued?: number }).pagAccrued) || 0
  if (stored > 0) return stored
  const used = Math.max(0, Number(position.usedUsdc) || Number(position.committedUsdc) || 0)
  if (!(used > 0)) return 0
  return used * FALLBACK_PAG_PER_USED_USDC
}

export function pagUsdEquivalent(position: VaultPosition, mtPerUsd: number): number {
  const pag = pagAccrued(position)
  const rate = pagRatePerUsd(mtPerUsd)
  if (!(pag > 0) || !(rate > 0)) return 0
  return pag / rate
}
