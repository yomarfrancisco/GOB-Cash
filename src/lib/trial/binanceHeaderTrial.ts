/**
 * Temporary Binance header / home-button trial (not live branding).
 *
 * Phantom stays the product default. Assets live under
 * `/public/assets/trial/binance-header-options/{A,B,C,D,F}/` — separate from
 * `/public/assets/phantom-*`.
 *
 * Preferred trial to toggle to later: C (yellow on black).
 * Change only `BINANCE_HEADER_TRIAL_ACTIVE` below (usually `phantom` or `C`).
 */

export const BINANCE_HEADER_TRIAL_ORDER = ['phantom', 'A', 'B', 'C', 'D', 'F'] as const

export type BinanceHeaderTrialOption = (typeof BINANCE_HEADER_TRIAL_ORDER)[number]

/** Preferred Binance look when we flip off Phantom for a trial. */
export const BINANCE_HEADER_TRIAL_PREFERRED: BinanceHeaderTrialOption = 'C'

/** Currently showing. Live default: phantom. */
export const BINANCE_HEADER_TRIAL_ACTIVE: BinanceHeaderTrialOption = 'phantom'

export const BINANCE_YELLOW = '#F0B90B'
export const BINANCE_NEAR_BLACK = '#181A20'
export const PHANTOM_PURPLE = '#AB9FF2'

const ASSET_ROOT = '/assets/trial/binance-header-options'

type TrialLetter = Exclude<BinanceHeaderTrialOption, 'phantom'>

type OptionChrome = {
  /** Header / FAB background when Earn / Binance mode is on. */
  onBackground: string
  /** Mark colour is baked into the PNG; path only. */
  onMarkFile: string
  offMarkFile: string
  /** Optical mark size inside the 57×57 header tile (pt-ish px). */
  headerMarkPx: number
  /** Optical mark size inside the round home FAB. */
  homeMarkPx: number
}

const OPTION_CHROME: Record<TrialLetter, OptionChrome> = {
  A: {
    onBackground: BINANCE_YELLOW,
    onMarkFile: 'mark-181A20-512.png',
    offMarkFile: 'mark-off-8A8A92-512.png',
    headerMarkPx: 28,
    homeMarkPx: 38,
  },
  B: {
    onBackground: BINANCE_YELLOW,
    onMarkFile: 'mark-FFFFFF-512.png',
    offMarkFile: 'mark-off-8A8A92-512.png',
    headerMarkPx: 28,
    homeMarkPx: 38,
  },
  C: {
    onBackground: BINANCE_NEAR_BLACK,
    onMarkFile: 'mark-F0B90B-512.png',
    offMarkFile: 'mark-off-8A8A92-512.png',
    headerMarkPx: 28,
    homeMarkPx: 38,
  },
  D: {
    onBackground: '#FFFFFF',
    onMarkFile: 'mark-F0B90B-512.png',
    offMarkFile: 'mark-off-8A8A92-512.png',
    headerMarkPx: 28,
    homeMarkPx: 38,
  },
  F: {
    onBackground: BINANCE_YELLOW,
    onMarkFile: 'mark-181A20-512.png',
    offMarkFile: 'mark-off-8A8A92-512.png',
    headerMarkPx: 22,
    homeMarkPx: 30,
  },
}

export function isBinanceHeaderTrialActive(
  option: BinanceHeaderTrialOption = BINANCE_HEADER_TRIAL_ACTIVE
): option is TrialLetter {
  return option !== 'phantom'
}

export function binanceHeaderTrialLabel(
  option: BinanceHeaderTrialOption = BINANCE_HEADER_TRIAL_ACTIVE
): string {
  if (option === 'phantom') return 'Phantom (live default)'
  const names: Record<TrialLetter, string> = {
    A: 'A — black on yellow',
    B: 'B — white on yellow',
    C: 'C — yellow on black',
    D: 'D — yellow on white',
    F: 'F — black on yellow (small mark)',
  }
  return `Trial ${names[option]}`
}

export function nextBinanceHeaderTrialOption(
  current: BinanceHeaderTrialOption = BINANCE_HEADER_TRIAL_ACTIVE
): BinanceHeaderTrialOption {
  const i = BINANCE_HEADER_TRIAL_ORDER.indexOf(current)
  const next = BINANCE_HEADER_TRIAL_ORDER[(i + 1) % BINANCE_HEADER_TRIAL_ORDER.length]
  return next
}

export function getBinanceHeaderTrialChrome(
  option: BinanceHeaderTrialOption = BINANCE_HEADER_TRIAL_ACTIVE
): OptionChrome | null {
  if (!isBinanceHeaderTrialActive(option)) return null
  return OPTION_CHROME[option]
}

export function binanceTrialMarkSrc(
  option: TrialLetter,
  state: 'on' | 'off'
): string {
  const chrome = OPTION_CHROME[option]
  const file = state === 'on' ? chrome.onMarkFile : chrome.offMarkFile
  return `${ASSET_ROOT}/${option}/${file}`
}

/** Full composed tiles kept for reference / alternate use — not wired into chrome. */
export function binanceTrialTileSrc(
  option: TrialLetter,
  state: 'on' | 'off',
  density: '' | '@2x' | '@3x' = ''
): string {
  const base = state === 'on' ? 'header-tile-on' : 'header-tile-off'
  return `${ASSET_ROOT}/${option}/${base}${density}.png`
}

export function binanceTrialHomeButtonSrc(
  option: TrialLetter,
  density: '' | '@2x' | '@3x' = ''
): string {
  return `${ASSET_ROOT}/${option}/home-button${density}.png`
}
