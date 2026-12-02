import type { EarnAgentState } from '@/lib/vault/earnAgent'
import { isVaultAgentMode } from '@/store/earnAgent'
import type { RoutingAiState } from '@/store/routingAi'
import { displayAiClientName, type AiClientKind } from '@/lib/desk/aiClientKind'

/**
 * Part 27 vault card “agent mode”: driven by the earn vault agent **or**
 * a connected desk AI (ChatGPT / Claude / Cursor via the FAB prompt).
 */
export function isVaultCardAgentMode(params: {
  earnAgent: EarnAgentState
  deskAiState: RoutingAiState
}): boolean {
  if (isVaultAgentMode(params.earnAgent)) return true
  return params.deskAiState === 'connected'
}

export function vaultCardAgentLabel(params: {
  earnAgent: EarnAgentState
  deskName: string | null
  deskClientKind?: AiClientKind
}): string {
  if (params.earnAgent.name) return params.earnAgent.name
  return displayAiClientName(params.deskClientKind || 'unknown', params.deskName)
}

export function vaultCardAgentWallet(params: {
  earnAgent: EarnAgentState
  linkedSolanaWallet: string | null
}): string | null {
  return (
    params.earnAgent.agentWallet ||
    params.earnAgent.mandate.redeemToWallet ||
    params.linkedSolanaWallet ||
    null
  )
}

export function shortenWalletForToast(addr: string | null | undefined): string {
  const a = String(addr || '').trim()
  if (!a) return 'wallet'
  if (a.length <= 10) return a
  return `${a.slice(0, 4)}…${a.slice(-4)}`
}
