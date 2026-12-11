'use client'

import type { CSSProperties } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'
import { DeskLampIcon } from '@/components/icons/DeskLampIcon'
import { EarnModeMark, earnHomeMarkWidth } from '@/components/icons/EarnModeMark'
import { useAiFabHighlightStore } from '@/state/aiFabHighlight'
import { useAuthStore } from '@/store/auth'
import { FAB_SAFE_AVATAR, resolveFabAvatarUrl } from '@/lib/avatarAssets'
import { prefetchAuthImages } from '@/lib/prefetchAuthImages'
import { useNotificationsStore } from '@/state/notifications'
import { useDeskChromeStore } from '@/store/deskChrome'
import {
  BINANCE_HEADER_TRIAL_ACTIVE,
  getBinanceHeaderTrialChrome,
  isBinanceHeaderTrialActive,
} from '@/lib/trial/binanceHeaderTrial'
import '@/styles/bottom-glass.css'
import '@/styles/home-card-sides.css'

interface BottomGlassBarProps {
  currentPath?: string
  /** Optional override. Default: open the routing desk. */
  onDollarClick?: () => void
  onRequestAgent?: () => void // Deprecated: no longer used, kept for backward compatibility
  conversionDestination?: 'ZAR' | 'MZN'
}

export default function BottomGlassBar({ currentPath = '/', onDollarClick }: BottomGlassBarProps) {
  const router = useRouter()
  const isHome = currentPath === '/'
  const { isAuthed, requireAuth } = useAuthStore()
  const openNotifications = useNotificationsStore((state) => state.openNotifications)
  const deskMode = useDeskChromeStore((s) => s.mode)
  const homeSideProgress = useDeskChromeStore((s) => s.homeSideProgress)
  const isEarnFab = deskMode === 'earn' || homeSideProgress >= 0.5
  const isHighlighted = useAiFabHighlightStore((state) => state.isHighlighted)
  const lastAvatar = useAiFabHighlightStore((state) => state.lastAvatar)
  const lampOpacity = 1 - homeSideProgress
  const ghostOpacity = homeSideProgress
  const trialChrome =
    isBinanceHeaderTrialActive(BINANCE_HEADER_TRIAL_ACTIVE) && isEarnFab
      ? getBinanceHeaderTrialChrome()
      : null
  const earnMarkWidth = isBinanceHeaderTrialActive(BINANCE_HEADER_TRIAL_ACTIVE)
    ? earnHomeMarkWidth()
    : 34

  const openRoutingDesk = () => {
    if (!isHome) {
      router.replace('/')
    }
    // Keep last desk/earn chrome so the FAB and sheet reopen in the same mode.
    openNotifications()
  }

  const handleCenterButtonClick = () => {
    if (onDollarClick) {
      onDollarClick()
      return
    }

    // Auth only — never auto-open the desk after signup/sign-in.
    // Desk opens only from an intentional FAB tap while already signed in.
    if (!isAuthed) {
      requireAuth(() => {})
      return
    }

    openRoutingDesk()
  }

  const fab = (
    <div className="dollar-sign-container" style={{ position: 'relative' }}>
      <button
        className={clsx('dollar-sign-contained', 'fab-dollar', {
          'is-manual': isAuthed,
          'is-autonomous': !isAuthed,
          'fab-highlighted': isHighlighted,
          'fab-dollar--earn': isEarnFab,
          'fab-dollar--binance-trial': Boolean(trialChrome),
        })}
        style={
          trialChrome
            ? ({
                ['--fab-binance-trial-bg' as string]: trialChrome.onBackground,
              } as CSSProperties)
            : undefined
        }
        aria-label={isEarnFab ? 'Open Earn desk' : 'Open FX desk'}
        onClick={handleCenterButtonClick}
        onMouseEnter={() => {
          if (!isAuthed) prefetchAuthImages()
        }}
        onTouchStart={() => {
          if (!isAuthed) prefetchAuthImages()
        }}
        type="button"
      >
        <div className="fab-content-base fab-icon-crossfade" aria-hidden>
          <span className="fab-icon-layer" style={{ opacity: lampOpacity }}>
            <DeskLampIcon size={32} className="fab-desk-glyph" />
          </span>
          <span className="fab-icon-layer" style={{ opacity: ghostOpacity }}>
            <EarnModeMark width={earnMarkWidth} className="fab-desk-glyph" active />
          </span>
        </div>
        <div
          className={clsx('fab-content-overlay', {
            'fab-content-overlay--visible': isHighlighted,
          })}
        >
          <div className="fab-avatar-container">
            <Image
              src={resolveFabAvatarUrl(lastAvatar) || FAB_SAFE_AVATAR}
              alt="FAB avatar"
              width={72}
              height={72}
              className="fab-avatar-image"
              unoptimized
            />
          </div>
        </div>
      </button>
      <div className="nav-label" aria-hidden="true" />
    </div>
  )

  return (
    <div className="bottom-menu">
      <div className="bottomBarFrame">
        <div className="bottom-glass-wrapper bottom-glass-wrapper-mobile">
          <div className="bottom-glass-offset">
            <Image
              src="/assets/core/glass-bottom-2.png"
              alt=""
              className="bottom-glass-texture"
              width={700}
              height={600}
              unoptimized
            />
          </div>
        </div>
        <div className="nav-container nav-container-mobile">{fab}</div>
      </div>
      <div className="bottom-menu-container bottom-menu-container-desktop">
        <div className="bottom-glass-wrapper bottom-glass-wrapper-desktop">
          <Image
            src="/assets/core/glass-bottom-2.png"
            alt=""
            className="bottom-glass-texture"
            width={700}
            height={600}
            unoptimized
          />
        </div>
        <div className="nav-container nav-container-desktop">{fab}</div>
      </div>
    </div>
  )
}
