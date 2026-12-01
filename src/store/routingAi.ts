'use client'

import { create } from 'zustand'

export type RoutingAiState = 'none' | 'offered' | 'waiting' | 'connected'

export type DeskAgentMeta = {
  name: string | null
  status: 'active' | 'paused' | null
  connectedAtMs: number | null
  keySuffix: string | null
}

const CYCLE: RoutingAiState[] = ['none', 'offered', 'waiting', 'connected']

type RoutingAiStore = {
  aiState: RoutingAiState
  yourAiOpen: boolean
  agentMeta: DeskAgentMeta
  setAiState: (next: RoutingAiState) => void
  setAgentMeta: (meta: Partial<DeskAgentMeta>) => void
  cycleAiState: () => void
  setYourAiOpen: (open: boolean) => void
  disconnect: () => void
}

function parseAiParam(raw: string | null): RoutingAiState | null {
  const v = String(raw || '').trim().toLowerCase()
  if (v === 'none' || v === 'offered' || v === 'waiting' || v === 'connected') return v
  return null
}

const EMPTY_META: DeskAgentMeta = {
  name: null,
  status: null,
  connectedAtMs: null,
  keySuffix: null,
}

export const useRoutingAiStore = create<RoutingAiStore>((set, get) => ({
  // Show the offer as soon as a first paid-out exists in the feed.
  aiState: 'offered',
  yourAiOpen: false,
  agentMeta: EMPTY_META,
  setAiState: (aiState) =>
    set({
      aiState,
      yourAiOpen: aiState === 'connected' ? get().yourAiOpen : false,
    }),
  setAgentMeta: (meta) => set({ agentMeta: { ...get().agentMeta, ...meta } }),
  cycleAiState: () => {
    const cur = get().aiState
    const idx = CYCLE.indexOf(cur)
    const next = CYCLE[(idx + 1) % CYCLE.length]!
    set({ aiState: next, yourAiOpen: false })
  },
  setYourAiOpen: (yourAiOpen) => set({ yourAiOpen }),
  // After revoke, re-offer so Copy prompt can create a fresh pairing.
  disconnect: () => set({ aiState: 'offered', yourAiOpen: false, agentMeta: EMPTY_META }),
}))

export function applyRoutingAiQueryParam(raw: string | null): boolean {
  const parsed = parseAiParam(raw)
  if (!parsed) return false
  useRoutingAiStore.getState().setAiState(parsed)
  return true
}
