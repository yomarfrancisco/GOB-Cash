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

export const useEarnAgentStore = create<EarnAgentStore>((set) => ({
  agent: { ...EMPTY_EARN_AGENT },
  manageOpen: false,
  waitingPrompt: null,
  waitingCode: null,
  setAgent: (agent) => set({ agent }),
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
