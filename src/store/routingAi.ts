'use client'

import { create } from 'zustand'

export type RoutingAiState = 'none' | 'offered' | 'waiting' | 'connected'

const CYCLE: RoutingAiState[] = ['none', 'offered', 'waiting', 'connected']

type RoutingAiStore = {
  aiState: RoutingAiState
  yourAiOpen: boolean
  setAiState: (next: RoutingAiState) => void
  cycleAiState: () => void
  setYourAiOpen: (open: boolean) => void
  disconnect: () => void
}

function parseAiParam(raw: string | null): RoutingAiState | null {
  const v = String(raw || '').trim().toLowerCase()
  if (v === 'none' || v === 'offered' || v === 'waiting' || v === 'connected') return v
  return null
}

export const useRoutingAiStore = create<RoutingAiStore>((set, get) => ({
  // Mock default: show the offer as soon as a first paid-out exists in the feed.
  aiState: 'offered',
  yourAiOpen: false,
  setAiState: (aiState) =>
    set({
      aiState,
      yourAiOpen: aiState === 'connected' ? get().yourAiOpen : false,
    }),
  cycleAiState: () => {
    const cur = get().aiState
    const idx = CYCLE.indexOf(cur)
    const next = CYCLE[(idx + 1) % CYCLE.length]!
    set({ aiState: next, yourAiOpen: false })
  },
  setYourAiOpen: (yourAiOpen) => set({ yourAiOpen }),
  disconnect: () => set({ aiState: 'none', yourAiOpen: false }),
}))

export function applyRoutingAiQueryParam(raw: string | null): boolean {
  const parsed = parseAiParam(raw)
  if (!parsed) return false
  useRoutingAiStore.getState().setAiState(parsed)
  return true
}
