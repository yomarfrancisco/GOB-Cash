/**
 * Desk sheet chrome: Desk vs Earn. Calculator is an action, not a sheet mode.
 * Home side (Send ↔ Fund card stacks) stays in sync with chrome + localStorage.
 */
import { create } from 'zustand'

export type DeskChromeMode = 'desk' | 'earn'
export type HomeSide = 'send' | 'fund'
/** Finger swipe stays snappy; FAB double-tap uses a slower readable slide. */
export type HomeSideMotion = 'swipe' | 'fab'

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
  /** How the latest side change should animate. */
  homeSideMotion: HomeSideMotion
  setMode: (mode: DeskChromeMode, motion?: HomeSideMotion) => void
  setHomeSide: (side: HomeSide, motion?: HomeSideMotion) => void
  setHomeSideProgress: (progress: number) => void
  setHomeSideMotion: (motion: HomeSideMotion) => void
  resetToDesk: () => void
  hydrateHomeSide: () => void
}

export const useDeskChromeStore = create<DeskChromeState>((set, get) => ({
  mode: 'desk',
  homeSide: 'send',
  homeSideProgress: 0,
  homeSideMotion: 'swipe',
  setMode: (mode, motion = 'swipe') => {
    const homeSide = sideForMode(mode)
    writeStoredHomeSide(homeSide)
    set({
      mode,
      homeSide,
      homeSideProgress: homeSide === 'fund' ? 1 : 0,
      homeSideMotion: motion,
    })
  },
  setHomeSide: (side, motion = 'swipe') => {
    writeStoredHomeSide(side)
    set({
      homeSide: side,
      mode: modeForSide(side),
      homeSideProgress: side === 'fund' ? 1 : 0,
      homeSideMotion: motion,
    })
  },
  setHomeSideProgress: (progress) => {
    const p = Math.max(0, Math.min(1, progress))
    set({ homeSideProgress: p })
  },
  setHomeSideMotion: (motion) => set({ homeSideMotion: motion }),
  resetToDesk: () => {
    writeStoredHomeSide('send')
    set({ mode: 'desk', homeSide: 'send', homeSideProgress: 0, homeSideMotion: 'swipe' })
  },
  hydrateHomeSide: () => {
    const side = readStoredHomeSide()
    const cur = get().homeSide
    if (side === cur) return
    set({
      homeSide: side,
      mode: modeForSide(side),
      homeSideProgress: side === 'fund' ? 1 : 0,
      homeSideMotion: 'swipe',
    })
  },
}))
