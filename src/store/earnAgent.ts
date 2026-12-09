'use client'

import { create } from 'zustand'
import {
  EMPTY_EARN_AGENT,
  type EarnAgentState,
} from '@/lib/vault/earnAgent'

type EarnAgentStore = {
  agent: EarnAgentState
  manageOpen: boolean
  /** Local waiting prompt/code until Firestore catches up or expires. */
  waitingPrompt: string | null
  waitingCode: string | null
  setAgent: (next: EarnAgentState) => void
  setManageOpen: (open: boolean) => void
  setWaiting: (params: { prompt: string; code: string } | null) => void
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
  setAgent: (agent) => {
    const prev = get().agent
    const wasMode = isVaultAgentMode(prev)
    const nextMode = isVaultAgentMode(agent)
    const prevSiws = prev.pendingSiws?.message || null
    const nextSiws = agent.pendingSiws?.message || null
    set({ agent })
    if (!wasMode && nextMode) {
      // Keep desk AI store in sync — one pairing, one header state.
      void import('@/store/routingAi').then(({ useRoutingAiStore }) => {
        const ai = useRoutingAiStore.getState()
        ai.setAiState('connected')
        ai.setAgentMeta({
          name: agent.name,
          status: agent.status === 'paused' ? 'paused' : 'active',
          keySuffix: agent.keySuffix,
          connectedAtMs: Date.now(),
        })
        if (ai.aiSheet === 'waiting' || ai.aiSheet === 'offer') {
          ai.setAiSheet('agent')
        }
      })
      // Lazy import avoids store ↔ toast cycles at module load.
      void Promise.all([
        import('@/lib/vault/showVaultAgentModeToast'),
        import('@/lib/desk/aiClientKind'),
      ]).then(([toastMod, kindMod]) => {
        toastMod.showVaultAgentModeToast({
          name: agent.name,
          clientKind: kindMod.inferAiClientKind(agent.name),
          wallet: agent.agentWallet || agent.mandate.redeemToWallet,
        })
      })
    }
    if (nextSiws && nextSiws !== prevSiws) {
      void import('@/store/notifications').then(({ useNotificationStore }) => {
        useNotificationStore.getState().pushNotification({
          kind: 'mode-change',
          title: 'Sign with Phantom',
          body: 'Your vault agent needs approval — open Earn.',
          skipActivityStore: true,
          autoDismissMs: 4000,
          actor: { type: 'system', name: 'PAGA' },
        })
      })
    }
  },
  setManageOpen: (manageOpen) => set({ manageOpen }),
  setWaiting: (params) =>
    set(
      params
        ? { waitingPrompt: params.prompt, waitingCode: params.code }
        : { waitingPrompt: null, waitingCode: null }
    ),
  reset: () =>
    set({
      agent: { ...EMPTY_EARN_AGENT },
      manageOpen: false,
      waitingPrompt: null,
      waitingCode: null,
    }),
}))
