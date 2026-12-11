'use client'

import { PhantomGhostIcon } from '@/components/icons/PhantomGhostIcon'
import {
  BINANCE_HEADER_TRIAL_ACTIVE,
  binanceTrialMarkSrc,
  getBinanceHeaderTrialChrome,
  isBinanceHeaderTrialActive,
} from '@/lib/trial/binanceHeaderTrial'

/**
 * Phantom / Binance trial mark for the Earn header tile and home FAB.
 * Lamp / routing side is never drawn here — keep DeskLampIcon for that.
 */
export function EarnModeMark({
  width = 33,
  className,
  /** Header: on when Earn selected; FAB: on when showing the earn/Phantom side. */
  active = true,
}: {
  width?: number
  className?: string
  active?: boolean
}) {
  const option = BINANCE_HEADER_TRIAL_ACTIVE
  if (!isBinanceHeaderTrialActive(option)) {
    return <PhantomGhostIcon width={width} className={className} />
  }

  const chrome = getBinanceHeaderTrialChrome(option)
  if (!chrome) {
    return <PhantomGhostIcon width={width} className={className} />
  }

  const markPx = width
  const src = binanceTrialMarkSrc(option, active ? 'on' : 'off')

  return (
    // eslint-disable-next-line @next/next/no-img-element -- trial PNGs; avoid Image layout quirks in FAB/header
    <img
      src={src}
      alt=""
      width={markPx}
      height={markPx}
      className={className}
      draggable={false}
      aria-hidden
      style={{
        width: markPx,
        height: markPx,
        objectFit: 'contain',
        display: 'block',
        flexShrink: 0,
        pointerEvents: 'none',
      }}
    />
  )
}

/** Suggested mark size for the current trial option in the header tile. */
export function earnHeaderMarkWidth(): number {
  const chrome = getBinanceHeaderTrialChrome()
  return chrome?.headerMarkPx ?? 33
}

/** Suggested mark size for the current trial option in the home FAB. */
export function earnHomeMarkWidth(): number {
  const chrome = getBinanceHeaderTrialChrome()
  return chrome?.homeMarkPx ?? 34
}
