'use client'

import { create } from 'zustand'
import { inferAiClientKind, type AiClientKind } from '@/lib/desk/aiClientKind'

export type RoutingAiState = 'none' | 'offered' | 'waiting' | 'connected'

export type DeskAgentMeta = {
  name: string | null
  status: 'active' | 'paused' | null
  connectedAtMs: number | null
  keySuffix: string | null
  clientKind: AiClientKind
}

const CYCLE: RoutingAiState[] = ['none', 'offered', 'waiting', 'connected']

type RoutingAiStore = {
  aiState: RoutingAiState
  yourAiOpen: boolean
  agentMeta: DeskAgentMeta
  /** Live pairing code expiry (waiting). */
  pairingExpiresAtMs: number | null
  /** Last copied prompt — pin / offer can re-copy without new code when still waiting. */
  lastPrompt: string | null
  /** Offer message currently intersecting the viewport. */
  offerInView: boolean
  setAiState: (next: RoutingAiState) => void
  setAgentMeta: (meta: Partial<DeskAgentMeta>) => void
  setPairingExpiresAtMs: (ms: number | null) => void
  setLastPrompt: (prompt: string | null) => void
  setOfferInView: (inView: boolean) => void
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
  clientKind: 'unknown',
}

function mockMetaForState(aiState: RoutingAiState): DeskAgentMeta {
  if (aiState !== 'connected') return EMPTY_META
  return {
    name: 'Claude',
    status: 'active',
    connectedAtMs: Date.now(),
    keySuffix: 'mock',
    clientKind: 'claude',
  }
}

export const useRoutingAiStore = create<RoutingAiStore>((set, get) => ({
  // Show the offer as soon as a first paid-out exists in the feed.
  aiState: 'offered',
  yourAiOpen: false,
  agentMeta: EMPTY_META,
  pairingExpiresAtMs: null,
  lastPrompt: null,
  offerInView: false,
  setAiState: (aiState) =>
    set({
      aiState,
      yourAiOpen: aiState === 'connected' ? get().yourAiOpen : false,
      pairingExpiresAtMs: aiState === 'waiting' ? get().pairingExpiresAtMs : null,
    }),
  setAgentMeta: (meta) => {
    const next = { ...get().agentMeta, ...meta }
    if (meta.name != null && meta.clientKind == null) {
      next.clientKind = inferAiClientKind(meta.name)
    }
    set({ agentMeta: next })
  },
  setPairingExpiresAtMs: (pairingExpiresAtMs) => set({ pairingExpiresAtMs }),
  setLastPrompt: (lastPrompt) => set({ lastPrompt }),
  setOfferInView: (offerInView) => set({ offerInView }),
  cycleAiState: () => {
    const cur = get().aiState
    const idx = CYCLE.indexOf(cur)
    const next = CYCLE[(idx + 1) % CYCLE.length]!
    const patch: Partial<RoutingAiStore> = {
      aiState: next,
      yourAiOpen: false,
      agentMeta: mockMetaForState(next),
      pairingExpiresAtMs: next === 'waiting' ? Date.now() + 15 * 60 * 1000 : null,
    }
    set(patch)
  },
  setYourAiOpen: (yourAiOpen) => set({ yourAiOpen }),
  // After revoke, re-offer so Copy prompt can create a fresh pairing.
  disconnect: () =>
    set({
      aiState: 'offered',
      yourAiOpen: false,
      agentMeta: EMPTY_META,
      pairingExpiresAtMs: null,
      lastPrompt: null,
    }),
}))

export function applyRoutingAiQueryParam(raw: string | null): boolean {
  const parsed = parseAiParam(raw)
  if (!parsed) return false
  const store = useRoutingAiStore.getState()
  store.setAiState(parsed)
  store.setAgentMeta(mockMetaForState(parsed))
  store.setPairingExpiresAtMs(parsed === 'waiting' ? Date.now() + 15 * 60 * 1000 : null)
  return true
}
