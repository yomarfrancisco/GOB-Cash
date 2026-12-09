/**
 * Client helpers for the unified agent header + journey.
 * Scope display must match what the server would allow.
 */
import type { EarnAgentState } from '@/lib/vault/earnAgent'
import type { RoutingAiState } from '@/store/routingAi'

/** Connected = desk AI paired and/or vault agent active (same pairing after unify). */
export function isAgentConnected(params: {
  deskAiState: RoutingAiState
  earnAgent: EarnAgentState
}): boolean {
  if (params.deskAiState === 'connected') return true
  const s = params.earnAgent.status
  return s === 'active' || s === 'paused'
}

/**
 * Allocate USDC is On only when the owner has a registered agent wallet
 * and an active/paused capital agent with a positive max allocation.
 * Matches server vault.allocate (approved wallet + active mandate).
 */
export function isVaultAllocateOn(earnAgent: EarnAgentState): boolean {
  const s = earnAgent.status
  if (s !== 'active' && s !== 'paused') return false
  const wallet = earnAgent.agentWallet
  if (!wallet || String(wallet).trim().length < 32) return false
  return Number(earnAgent.mandate?.maxAllocationUsdc) > 0
}

export function isAgentWaiting(params: {
  deskAiState: RoutingAiState
  earnAgent: EarnAgentState
  waitingPrompt: string | null
}): boolean {
  if (params.deskAiState === 'waiting') return true
  return params.earnAgent.status === 'waiting' || Boolean(params.waitingPrompt)
}
