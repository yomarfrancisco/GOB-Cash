/**
 * Desk sheet chrome: Desk vs Earn. Calculator is an action, not a sheet mode.
 * Home side (Send ↔ Fund card stacks) stays in sync with chrome + localStorage.
 */
import { create } from 'zustand'

export type DeskChromeMode = 'desk' | 'earn'
export type HomeSide = 'send' | 'fund'

const HOME_SIDE_KEY = 'paga-home-side'

function readStoredHomeSide(): HomeSide {
  if (typeof window === 'undefined') return 'send'
  try {
    const raw = localStorage.getItem(HOME_SIDE_KEY)
    return raw === 'fund' ? 'fund' : 'send'
  } catch {
    return 'send'
  }
}

function writeStoredHomeSide(side: HomeSide) {
  try {
    localStorage.setItem(HOME_SIDE_KEY, side)
  } catch {
    // private mode
  }
}

function modeForSide(side: HomeSide): DeskChromeMode {
  return side === 'fund' ? 'earn' : 'desk'
}

function sideForMode(mode: DeskChromeMode): HomeSide {
  return mode === 'earn' ? 'fund' : 'send'
}

type DeskChromeState = {
  mode: DeskChromeMode
  homeSide: HomeSide
  /** 0 = Send, 1 = Fund — includes mid-drag for FAB crossfade. */
  homeSideProgress: number
  setMode: (mode: DeskChromeMode) => void
  setHomeSide: (side: HomeSide) => void
  setHomeSideProgress: (progress: number) => void
  resetToDesk: () => void
  hydrateHomeSide: () => void
}

export const useDeskChromeStore = create<DeskChromeState>((set, get) => ({
  mode: 'desk',
  homeSide: 'send',
  homeSideProgress: 0,
  setMode: (mode) => {
    const homeSide = sideForMode(mode)
    writeStoredHomeSide(homeSide)
    set({
      mode,
      homeSide,
      homeSideProgress: homeSide === 'fund' ? 1 : 0,
    })
  },
  setHomeSide: (side) => {
    writeStoredHomeSide(side)
    set({
      homeSide: side,
      mode: modeForSide(side),
      homeSideProgress: side === 'fund' ? 1 : 0,
    })
  },
  setHomeSideProgress: (progress) => {
    const p = Math.max(0, Math.min(1, progress))
    set({ homeSideProgress: p })
  },
  resetToDesk: () => {
    writeStoredHomeSide('send')
    set({ mode: 'desk', homeSide: 'send', homeSideProgress: 0 })
  },
  hydrateHomeSide: () => {
    const side = readStoredHomeSide()
    const cur = get().homeSide
    if (side === cur) return
    set({
      homeSide: side,
      mode: modeForSide(side),
      homeSideProgress: side === 'fund' ? 1 : 0,
    })
  },
}))
