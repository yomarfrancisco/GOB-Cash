import type { EarnAgentState } from '@/lib/vault/earnAgent'
import { isVaultAgentMode } from '@/store/earnAgent'
import { displayAiClientName, type AiClientKind } from '@/lib/desk/aiClientKind'

/**
 * Part 28 — vault card “agent mode” is driven only by the earn vault agent
 * (Cursor / OpenClaw / Claude Code). Desk AI no longer flips the vault card.
 */
export function isVaultCardAgentMode(params: {
  earnAgent: EarnAgentState
}): boolean {
  return isVaultAgentMode(params.earnAgent)
}

export function vaultCardAgentLabel(params: {
  earnAgent: EarnAgentState
}): string {
  if (params.earnAgent.name) return params.earnAgent.name
  return displayAiClientName('cursor', 'Cursor')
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

export function vaultCardAgentKind(params: {
  earnAgent: EarnAgentState
}): AiClientKind {
  const n = String(params.earnAgent.name || '')
    .trim()
    .toLowerCase()
  if (n.includes('openclaw') || n.includes('claw')) return 'openclaw'
  if (n.includes('cursor')) return 'cursor'
  // Default vault pairing surface is Cursor.
  return 'cursor'
}

export function shortenWalletForToast(addr: string | null | undefined): string {
  const a = String(addr || '').trim()
  if (!a) return 'wallet'
  if (a.length <= 10) return a
  return `${a.slice(0, 4)}…${a.slice(-4)}`
}
