'use client'

import { create } from 'zustand'
import {
  EMPTY_EARN_AGENT,
  type EarnAgentState,
} from '@/lib/vault/earnAgent'

export type VaultAgentModeToast = {
  id: string
  message: string
}

type EarnAgentStore = {
  agent: EarnAgentState
  manageOpen: boolean
  /** Local waiting prompt/code until Firestore catches up or expires. */
  waitingPrompt: string | null
  waitingCode: string | null
  /** Part 27 Stage 5 — top drop-down when switching into agent mode. */
  agentModeToast: VaultAgentModeToast | null
  setAgent: (next: EarnAgentState) => void
  setManageOpen: (open: boolean) => void
  setWaiting: (params: { prompt: string; code: string } | null) => void
  showAgentModeToast: (message: string) => void
  clearAgentModeToast: () => void
  reset: () => void
}

export function isVaultAgentMode(agent: EarnAgentState): boolean {
  return agent.status === 'active' || agent.status === 'paused'
}

export const useEarnAgentStore = create<EarnAgentStore>((set, get) => ({
  agent: { ...EMPTY_EARN_AGENT },
  manageOpen: false,
  waitingPrompt: null,
  waitingCode: null,
  agentModeToast: null,
  setAgent: (agent) => {
    const prev = get().agent
    const wasMode = isVaultAgentMode(prev)
    const nextMode = isVaultAgentMode(agent)
    set({ agent })
    if (!wasMode && nextMode) {
      const name = agent.name || 'AI'
      const addr = agent.agentWallet || agent.mandate.redeemToWallet
      const short =
        addr && addr.length > 10 ? `${addr.slice(0, 4)}…${addr.slice(-4)}` : addr || 'wallet'
      get().showAgentModeToast(`Now showing your agent's wallet · ${name} · ${short}`)
    }
  },
  setManageOpen: (manageOpen) => set({ manageOpen }),
  setWaiting: (params) =>
    set(
      params
        ? { waitingPrompt: params.prompt, waitingCode: params.code }
        : { waitingPrompt: null, waitingCode: null }
    ),
  showAgentModeToast: (message) =>
    set({
      agentModeToast: {
        id: `vault-agent-toast-${Date.now()}`,
        message,
      },
    }),
  clearAgentModeToast: () => set({ agentModeToast: null }),
  reset: () =>
    set({
      agent: { ...EMPTY_EARN_AGENT },
      manageOpen: false,
      waitingPrompt: null,
      waitingCode: null,
      agentModeToast: null,
    }),
}))
