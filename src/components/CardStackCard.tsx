'use client'

import Image from 'next/image'
import type { StaticImageData } from 'next/image'
import { useRef, useEffect, useState } from 'react'
import SlotCounter from './SlotCounter'
import { formatCardTopline, formatEquivalenceAmount } from '@/lib/formatCurrency'
import {
  mznToZar,
  zarToMzn,
  zarToUsd,
  usdToZar,
  zarPerUsdc,
  costMznPerZar,
  sellMznPerZar,
} from '@/lib/mznZar'
import { useWalletAlloc } from '@/state/walletAlloc'
import { useWalletStore } from '@/store/wallets'
import { useAuthStore } from '@/store/auth'
import { useAppModeStore } from '@/store/appMode'
import { usePortfolioStore } from '@/store/portfolio'
import { useTweenNumber } from '@/lib/animations/useTweenNumber'
import { useTwoStageTween } from '@/lib/animations/useTwoStageTween'
import clsx from 'clsx'
import { getCardDefinition } from '@/lib/cards/cardDefinitions'
import type { FxRates } from '@/lib/exchangeRates/useFxRates'
import { applyFeeToRate } from '@/lib/exchangeRates/applyFeeToRate'
import {
  enRouteSettlementTimer,
  parseWalletUpdatedAtMs,
} from '@/lib/fx/enRouteSettlementTimer'
import { resolveEnRouteBook } from '@/lib/fx/enRouteBook'
import { useActivityStore } from '@/store/activity'
import { useVaultStore } from '@/store/vault'
import { useDeskChromeStore } from '@/store/deskChrome'
import { homeEarnExpectedUsdRaw } from '@/lib/vault/deliveryNote'
import { usePhantomSaLocale } from '@/lib/vault/phantomSaLocale'
import {
  formatDeskUsdcFlowMinor,
  formatDeskZarFlowMinor,
  formatEarnCardMajorUsd,
} from '@/lib/desk/deskMoneyFormat'

const FX_USD_ZAR_DEFAULT = 18.1

type CardType =
  | 'zwd'
  | 'savings'
  | 'yield'
  | 'mzn'
  | 'btc'
  | 'yieldSurprise'
  | 'earn'
  | 'vault'

type HealthLevel = 'good' | 'moderate' | 'caution' | 'fragile'

const HEALTH_CONFIG: Record<CardType, { level: HealthLevel; percent: number }> = {
  savings: { level: 'good', percent: 100 },
  zwd: { level: 'good', percent: 100 },
  yield: { level: 'moderate', percent: 60 },
  mzn: { level: 'good', percent: 100 },
  btc: { level: 'moderate', percent: 15 },
  yieldSurprise: { level: 'moderate', percent: 60 },
  earn: { level: 'good', percent: 100 },
  vault: { level: 'good', percent: 100 },
}

// Derive health level from percent value
function getHealthLevel(percent: number): HealthLevel {
  if (percent >= 80) return 'good'
  if (percent >= 50) return 'moderate'
  if (percent >= 25) return 'caution'
  return 'fragile'
}

// Dynamic status labels based on health level
const HEALTH_STATUS: Record<HealthLevel, string> = {
  good: 'All clear',
  moderate: 'Watching closely',
  caution: 'Moved to safety',
  fragile: 'High risk',
}

const CARD_TO_ALLOC_KEY: Record<
  CardType,
  'cashCents' | 'ethCents' | 'zwdCents' | 'mznCents' | 'btcCents' | 'earningsCents'
> = {
  savings: 'cashCents',
  zwd: 'zwdCents',
  yield: 'ethCents',
  mzn: 'mznCents',
  btc: 'btcCents',
  yieldSurprise: 'earningsCents',
  earn: 'earningsCents',
  vault: 'earningsCents',
}

const CARD_TO_SYMBOL: Record<CardType, 'CASH' | 'ETH' | 'ZWD' | 'MZN' | 'BTC' | 'USD'> = {
  savings: 'CASH',
  zwd: 'USD',
  yield: 'ETH',
  mzn: 'MZN',
  btc: 'BTC',
  yieldSurprise: 'CASH',
  earn: 'USD',
  vault: 'USD',
}

// Coin mapping for crypto cards
const COIN_BY_CARD: Record<CardType, { src: string; id: string; label: string } | null> = {
  savings: null,
  zwd: null,
  yield: { src: '/assets/eth_coin.png', id: 'coin-eth', label: 'ETH' },
  mzn: null,
  btc: { src: '/assets/Bitcoin-Logo.png', id: 'coin-btc', label: 'BTC' },
  yieldSurprise: null,
  earn: null,
  vault: null,
}

type CardStackCardProps = {
  card: {
    type: CardType
    image: string | StaticImageData
    alt: string
    width: number
    height: number
  }
  index: number
  position: number
  depth: number
  total: number
  isTop: boolean
  className: string
  onClick: () => void
  onTouchStart: (e: React.TouchEvent) => void
  onTouchEnd: (e: React.TouchEvent) => void
  style: React.CSSProperties
  flashDirection: 'up' | 'down' | null
  onFlashEnd: () => void
  isSpecialMode?: boolean
  isSpecialCard?: boolean
  onApyPillClick?: (cardType: CardType, amount: number) => void
  fxRates?: FxRates | null // Exchange rates from server
  showRatePill?: boolean
  /** UI-only bar 0–100 (MZN drip cycle, or ZAR liquid share of combined book). */
  timeBarPercent?: number | null
  /** UI-only major-unit offset applied on top of the wallet balance. */
  displayMajorOffset?: number
}

export default function CardStackCard({
  card,
  index,
  position,
  depth,
  total,
  isTop,
  className,
  onClick,
  onTouchStart,
  onTouchEnd,
  style,
  flashDirection,
  onFlashEnd,
  isSpecialMode = false,
  isSpecialCard = false,
  onApyPillClick,
  fxRates,
  showRatePill = true,
  timeBarPercent = null,
  displayMajorOffset = 0,
}: CardStackCardProps) {
  const { alloc, allocPct } = useWalletAlloc()

  // Get allocation cents for this card
  // For authed users: read directly from Firestore wallets to avoid demo values
  // Get auth state and balance mode
  const authState = useAuthStore((state) => state.getAuthState())
  const balanceMode = useAuthStore((state) => state.getBalanceMode())
  const isAuthed = useAuthStore((state) => state.isAuthed)
  const { wallets, demoMode, walletsHydrated } = useWalletStore()
  const isBalanceReady = useAppModeStore((state) => state.isBalanceReady())
  
  const allocKey = CARD_TO_ALLOC_KEY[card.type]
  
  // Map alloc key to wallet ID
  const walletIdMap: Record<string, string> = {
    cashCents: 'cashZAR',
    ethCents: 'eth',
    zwdCents: 'cashZWD',
    mznCents: 'cashMZN',
    btcCents: 'btc',
    earningsCents: 'earnings',
  }
  const walletId = walletIdMap[allocKey]
  
  // BALANCE RENDERING GATE: Single readiness gate
  // Cards must show 0/skeleton until isBalanceReady === true
  // This prevents any demo/animated balances from showing post-auth
  let cents: number
  let showPlaceholder = false
  
  if (authState === 'loading') {
    // Loading: show placeholder/skeleton, do not start demo balance animations
    showPlaceholder = true
    cents = 0
  } else if (authState === 'authed') {
    // Authed: Only show real balances if isBalanceReady (authState === 'authed' && walletsHydrated === true)
    // Force 0 until ready to prevent any demo/animated balance leaks
    // CRITICAL: Even if wallets exists, ignore it until walletsHydrated is true
    // This prevents stale wallet data from previous session from showing
    if (isBalanceReady && wallets && !demoMode && walletId) {
      // Read directly from Firestore wallets (source of truth)
      // Option A: fiatBalance only (lockedBalance shown separately if needed)
      const wallet = (wallets as any)[walletId]
      const fiatBalance = wallet?.fiatBalance ?? 0
      cents = Math.round(fiatBalance * 100)
    } else {
      // Not ready yet: show 0 (freeze until Firestore arrives)
      // CRITICAL: Ignore any wallet data until walletsHydrated is true
      // This prevents stale data from previous session or demo values from showing
      cents = 0
      if (process.env.NODE_ENV !== 'production' && !isBalanceReady) {
        console.log('[BALANCE_READY] Card balance forced to 0 (waiting for hydration)', {
          cardType: card.type,
          walletId,
          isBalanceReady,
          walletsHydrated,
          hasWallets: !!wallets,
          walletValue: wallets && walletId ? (wallets as any)[walletId]?.fiatBalance : null,
        })
      }
    }
  } else {
    // Unauthed: no preview balances — user has not committed funds yet
    cents = 0
  }
  
  const zar = cents / 100
  // TRANSIT holds booked conversion in transit; only Moz inventory is metical-denominated.
  const isMeticalAmount = card.type === 'mzn'
  const isTransitZar = card.type === 'yieldSurprise'
  const liveMzn =
    typeof fxRates?.rates?.MZN === 'number' && fxRates.rates.MZN > 0
      ? fxRates.rates.MZN
      : 0
  const sellRate = sellMznPerZar(liveMzn)
  const costRate = costMznPerZar(liveMzn)
  const liveUsdPerZar =
    typeof fxRates?.rates?.USD === 'number' && fxRates.rates.USD > 0
      ? fxRates.rates.USD
      : 1 / FX_USD_ZAR_DEFAULT
  // ZAR inventory + TRANSIT quote SELL; Moz inventory quotes COST (rate pills).
  const quotedMznPerZar =
    card.type === 'savings' || isTransitZar ? sellRate : costRate
  const walletMajor = zar
  const displayMajor = Math.max(0, walletMajor + (Number(displayMajorOffset) || 0))
  // Minor USD on inventory cards:
  // - Moz (pay-in): MZN → ZAR @ SELL → × USD API  (pre-payout book)
  // - ZAR (pay-out): ZAR → MZN @ COST → ZAR → × USD API ≡ ZAR × USD mid
  //   (realized rand after PAGA margin; cost round-trip keeps the formula explicit)
  const convertedAmount = isMeticalAmount
    ? zarToUsd(mznToZar(displayMajor, sellRate), liveUsdPerZar)
    : card.type === 'savings'
      ? zarToUsd(mznToZar(zarToMzn(displayMajor, costRate), costRate), liveUsdPerZar)
      : isTransitZar
        ? zarToMzn(displayMajor, quotedMznPerZar)
        : displayMajor / FX_USD_ZAR_DEFAULT
  const showUsdMinor = isMeticalAmount || card.type === 'savings'
  const minorCurrencyLabel = showUsdMinor
    ? isMeticalAmount
      ? 'USD in'
      : 'USD out'
    : 'MZN'
  const pct = allocPct(cents)
  
  // Generate a stable key for SlotCounter that changes when balance changes
  // This forces remount when balance updates (e.g., after payment or withdrawal)
  // Include updatedAt timestamp to catch Firestore updates even if balance value is same
  // Use rounded cents + updatedAt to avoid floating point precision issues and catch all updates
  const wallet = authState === 'authed' && isBalanceReady && walletId ? (wallets as any)[walletId] : null
  const updatedAtMillis = wallet?.updatedAt?.toMillis?.() ?? wallet?.updatedAt ?? 0
  const balanceKey = authState === 'authed' && isBalanceReady && walletId
    ? `${walletId}-${cents}-${updatedAtMillis}`
    : `${walletId}-not-ready`

  // Check if ANY card exceeds threshold - if so, apply compact sizing to ALL cards for consistency.
  // Include MZN: agents often hold large Mt with small ZAR; omitting MZN left non-admin Mt at 52px.
  // Use same source as balance display (respect isBalanceReady gate)
  let cashZAR: number
  let ethZAR: number
  let zwdZAR: number
  let cashMZN: number
  
  if (authState === 'authed') {
    // Authed: only use real values if isBalanceReady
    if (isBalanceReady && wallets && !demoMode) {
      // Ready: use Firestore values (fiatBalance only, no lockedBalance)
      cashZAR = ((wallets as any)?.cashZAR?.fiatBalance ?? 0)
      ethZAR = ((wallets as any)?.eth?.fiatBalance ?? 0)
      zwdZAR = ((wallets as any)?.cashZWD?.fiatBalance ?? 0)
      cashMZN = ((wallets as any)?.cashMZN?.fiatBalance ?? 0)
    } else {
      // Not ready yet: show 0 (don't use alloc which might have demo values)
      cashZAR = 0
      ethZAR = 0
      zwdZAR = 0
      cashMZN = 0
    }
  } else {
    // Pre-auth: use alloc (demo values for marketing)
    cashZAR = alloc.cashCents / 100
    ethZAR = alloc.ethCents / 100
    zwdZAR = alloc.zwdCents / 100
    cashMZN = (alloc.mznCents ?? 0) / 100
  }
  
  const shouldUseCompactSizing =
    cashZAR > 99999.99 ||
    ethZAR > 99999.99 ||
    zwdZAR > 99999.99 ||
    cashMZN > 99999.99 ||
    Math.abs(displayMajor) > 99999.99

  // Get portfolio data for this card
  // Use direct selector for reactivity (Zustand will re-render when holdings[symbol] changes)
  const symbol = CARD_TO_SYMBOL[card.type]
  const holding = usePortfolioStore((s) => s.holdings[symbol])
  const mznCapacityPercent = usePortfolioStore(
    (s) => s.holdings.MZN?.health ?? HEALTH_CONFIG.mzn.percent
  )
  const portfolioAllocationPct = holding?.allocationPct ?? pct
  const portfolioDisplayPct = holding?.displayPct ?? Math.round(pct)
  const portfolioHealth = holding?.health ?? HEALTH_CONFIG[card.type].percent
  const portfolioBarPercent =
    card.type === 'savings' ? 100 - mznCapacityPercent : portfolioHealth
  // Time bars (MZN / TRANSIT / ZAR) come from the day clock; other cards keep portfolio health.
  const operationalBarPercent =
    typeof timeBarPercent === 'number' && Number.isFinite(timeBarPercent)
      ? Math.max(0, Math.min(100, timeBarPercent))
      : portfolioBarPercent

  // Time bars stay pastel green; non-timed cards still map level for class compatibility.
  const healthLevel =
    card.type === 'mzn' || card.type === 'savings' || card.type === 'yieldSurprise'
      ? 'good'
      : getHealthLevel(operationalBarPercent)
  const isTimeBar =
    card.type === 'mzn' || card.type === 'savings' || card.type === 'yieldSurprise'

  // Animate allocation % with fade in/out (use displayPct for pill, allocationPct for internal calculations)
  const animatedAllocationPct = useTweenNumber(portfolioDisplayPct, {
    duration: 240,
    delay: 0,
    easing: 'easeOutCubic',
    round: (n) => Math.round(n),
  })

  // Check for reduced motion preference (client-side only)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
      setPrefersReducedMotion(mediaQuery.matches)
      const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches)
      mediaQuery.addEventListener('change', handler)
      return () => mediaQuery.removeEventListener('change', handler)
    }
  }, [])

  // TRANSIT settlement clock — earnings wallet, or last confirmed desk restock.
  const activityItems = useActivityStore((s) => s.items)
  const [routeNowMs, setRouteNowMs] = useState(() => Date.now())
  const routeBook =
    card.type === 'yieldSurprise'
      ? resolveEnRouteBook({
          earningsCents: cents,
          earningsUpdatedAtMs: parseWalletUpdatedAtMs(wallet?.updatedAt),
          earningsSettleAtMs: parseWalletUpdatedAtMs(wallet?.nextSettleAt),
          activity: activityItems.map((item) => ({
            routingAction: item.routingAction,
            title: item.title,
            status: item.status,
            awaitingConfirm: item.awaitingConfirm,
            pairedAmountValue: item.pairedAmountValue,
            amountValue: item.amount?.value,
            createdAt: item.createdAt,
            userRepliedAt: item.userRepliedAt,
          })),
          nowMs: routeNowMs,
        })
      : null

  useEffect(() => {
    if (card.type !== 'yieldSurprise' || !routeBook) return
    setRouteNowMs(Date.now())
    const id = window.setInterval(() => setRouteNowMs(Date.now()), 60_000)
    return () => window.clearInterval(id)
  }, [card.type, routeBook?.bookedAtMs, routeBook?.amountCents, routeBook?.settleAtMs, updatedAtMillis])

  const routeTimer =
    card.type === 'yieldSurprise' && routeBook
      ? enRouteSettlementTimer({
          balanceCents: routeBook.amountCents,
          bookedAtMs: routeBook.bookedAtMs,
          settleAtMs: routeBook.settleAtMs,
          nowMs: routeNowMs,
        })
      : card.type === 'yieldSurprise'
        ? enRouteSettlementTimer({
            balanceCents: 0,
            bookedAtMs: null,
            nowMs: routeNowMs,
          })
        : null

  // Health animation with two-stage tween for minimum visual delta
  // Cash: gentler movement (0.6/2.0), ETH/PEPE: standard (1.2/3.5)
  // Skip two-stage for reduced motion (just use direct value)
  const isCash = card.type === 'savings' || card.type === 'mzn'
  const healthTweenResult = useTwoStageTween(operationalBarPercent, {
    minVisualDelta: isCash ? 0.6 : 1.2,
    previewCap: isCash ? 2.0 : 3.5,
    stageADuration: 220,
    stageBDuration: 120,
    stageBDelay: 40,
    round: (n) => Math.round(n * 10) / 10,
  })
  // Time bars track the clock linearly; portfolio cards keep the two-stage tween.
  const animatedHealth =
    isTimeBar || prefersReducedMotion
      ? operationalBarPercent
      : healthTweenResult.value
  const isHealthAnimating =
    isTimeBar || prefersReducedMotion ? false : healthTweenResult.isAnimating

  // Visibility states for health bar
  const prevHealthRef = useRef(operationalBarPercent)
  const healthPulseTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const [isHealthBarChanging, setIsHealthBarChanging] = useState(false)

  // Detect health changes and trigger pulse (no numeric display)
  useEffect(() => {
    if (operationalBarPercent !== prevHealthRef.current) {
      // Only add pulse if not reduced motion
      if (!prefersReducedMotion) {
        setIsHealthBarChanging(true)

        // Clear existing timeout
        if (healthPulseTimeoutRef.current) {
          clearTimeout(healthPulseTimeoutRef.current)
        }

        // Remove pulse class after 200ms
        healthPulseTimeoutRef.current = setTimeout(() => {
          setIsHealthBarChanging(false)
        }, 200)
      }

      prevHealthRef.current = operationalBarPercent
    }

    return () => {
      if (healthPulseTimeoutRef.current) {
        clearTimeout(healthPulseTimeoutRef.current)
      }
    }
  }, [operationalBarPercent, prefersReducedMotion])

  // Map card type to target currency for exchange rate
  const CARD_TO_EXCHANGE_CURRENCY: Record<CardType, string | null> = {
    savings: null, // Base currency (ZAR), no exchange rate needed
    zwd: 'USD', // Show USD = 1 ZAR
    mzn: 'MZN', // Show MZN = 1 ZAR
    yield: null, // Crypto card, keep APY
    btc: null, // Crypto card, keep APY
    yieldSurprise: null, // Rewards pill, skip exchange rate
    earn: null,
    vault: null,
  }

  const vaultPosition = useVaultStore((s) => s.position)
  const deskChromeMode = useDeskChromeStore((s) => s.mode)
  const phantomSaLocale = usePhantomSaLocale()
  const isEarnCard = card.type === 'earn'
  const isVaultCard = card.type === 'vault'
  // Rewards (earn) always shows a major when on top — $0.00 until anything accrues.
  const showEarnAmounts = isEarnCard && isTop
  const showVaultAmounts = isVaultCard && isTop
  // Phantom desk (earn chrome): home Rewards + Vault show a live minor line.
  const showPhantomMinor = deskChromeMode === 'earn' && (showEarnAmounts || showVaultAmounts)
  // SA phone: ZAR major + USDC minor. Default: $ major + ZAR minor.
  const saPhantomFlip = phantomSaLocale && showPhantomMinor
  const liveUsdcPerZar =
    typeof fxRates?.rates?.USDC === 'number' && fxRates.rates.USDC > 0
      ? fxRates.rates.USDC
      : null
  const zarUsdcPill = zarPerUsdc(liveUsdcPerZar, liveUsdPerZar)

  // Get card definition for annual yield (fallback)
  // Map yieldSurprise/earn/vault to yield for card definition
  const cardDef = getCardDefinition(
    card.type === 'yieldSurprise' || card.type === 'earn' || card.type === 'vault'
      ? 'yield'
      : card.type
  )
  const annualYield = (cardDef.annualYieldBps ?? 938) / 100 // default 9.38% if undefined
  const formattedAnnualYield = annualYield.toFixed(2) // "9.38"

  // Determine what to display in the pill
  const getPillContent = (): { strong: string; label: string } => {
    if (card.type === 'earn' || card.type === 'vault') {
      // Prefer live USDC/ZAR; fall back to USD/ZAR (USDC ≈ USD).
      return {
        strong: `${zarUsdcPill.toFixed(2)}R/USDC`,
        label: '',
      }
    }

    if (card.type === 'yieldSurprise') {
      return {
        strong: 'ROUTE@',
        label: `${sellRate.toFixed(2)}Mt/R`,
      }
    }

    if (card.type === 'mzn') {
      // Moz inventory quotes COST / Buy Mt/R (ZAR card keeps Sell).
      return {
        strong: 'Buy',
        label: `${costRate.toFixed(2)}Mt/R`,
      }
    }

    if (card.type === 'savings') {
      return {
        strong: 'Sell',
        label: `${sellRate.toFixed(2)}Mt/R`,
      }
    }

    if (card.type === 'zwd') {
      return {
        strong: '72 MZN',
        label: '= 1 USD',
      }
    }

    // Check if this card should show exchange rate
    const targetCurrency = CARD_TO_EXCHANGE_CURRENCY[card.type]
    const rate = targetCurrency ? fxRates?.rates?.[targetCurrency] : null
    
    // Only show rate if it's a valid number (not null/undefined)
    if (targetCurrency && rate !== null && rate !== undefined && typeof rate === 'number' && !isNaN(rate)) {
      // Show exchange rate: "3.88 MZN = 1 ZAR"
      const feeBps = 0 // Platform fee (0% for now, can be configured later)
      const adjustedRate = applyFeeToRate(rate, feeBps)
      const formattedRate = adjustedRate.toFixed(2) // "3.88"
      return {
        strong: `${formattedRate} ${targetCurrency}`,
        label: '= 1 ZAR',
      }
    }

    // Fallback: Show APY (for crypto cards or if exchange rate fails/missing)
    return {
      strong: `${formattedAnnualYield}%`,
      label: 'APY',
    }
  }

  const pillContent = getPillContent()

  // COST@ / SELL@ / ROUTE@ / Earn / Vault pills are display-only — never open the keypad.
  const isRateDisplayPill =
    card.type === 'savings' ||
    card.type === 'mzn' ||
    card.type === 'yieldSurprise' ||
    card.type === 'earn' ||
    card.type === 'vault'
  const pillInteractive = Boolean(onApyPillClick) && !isRateDisplayPill

  const handlePillClick = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation()
    e.preventDefault()
    if (!pillInteractive) return
    onApyPillClick?.(card.type, zar)
  }

  const pillClassName = clsx(
    'card-allocation-pill',
    pillInteractive && 'card-allocation-pill--clickable',
    card.type === 'yieldSurprise' &&
      routeTimer?.state === 'delayed' &&
      'card-allocation-pill--en-route-delayed'
  )

  // Compose className with special mode classes
  const finalClassName = clsx(
    className,
    'card-noselect', // Prevent native long-press context menu
    isSpecialMode && !isSpecialCard && 'dimmed-for-special',
    isSpecialMode && isSpecialCard && 'credit-surprise'
  )

  return (
    <div
      key={index}
      className={finalClassName}
      onClick={onClick}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onContextMenu={(e) => {
        e.preventDefault()
      }}
      style={style}
    >
      {/* Unified card image rendering: all cards use .card-canvas with aspect-ratio: 86/54 */}
      <div className={card.type === 'yield' || card.type === 'yieldSurprise' ? 'card-canvas card-yield-rounded' : 'card-canvas'}>
        <Image
          src={card.image}
          alt={card.type === 'yield' ? 'GoB yield card' : card.type === 'yieldSurprise' ? 'GoB yield surprise card' : card.alt}
          fill
          sizes="(max-width: 768px) 88vw, 420px"
          priority={isTop}
          style={{ objectFit: 'cover', borderRadius: 'inherit' }}
          quality={92}
        />
      </div>

      {/* Coin badge at top-left for ETH/BTC */}
      {(() => {
        const coinInfo = COIN_BY_CARD[card.type]
        if (!coinInfo) return null
        return (
          <div className="card-currency-chip" aria-hidden>
            <span className="flag-wrap">
              <img
                id={coinInfo.id}
                src={coinInfo.src}
                alt={card.type === 'yield' ? 'ETH coin' : card.type === 'btc' ? 'BTC coin' : 'Crypto coin'}
                className="flag-icon"
                draggable={false}
                decoding="async"
                loading="eager"
              />
              <span className="currency-code">{coinInfo.label}</span>
            </span>
          </div>
        )
      })()}

      {/* Earn: same DM Sans topline structure as ZAR/MZN cards (incl. $0.00). */}
      {showEarnAmounts ? (
        <div className="card-amounts card-amounts--earn card-amounts--shifted" suppressHydrationWarning>
          {(() => {
            // Default: $ earn + ZAR out. SA phone: R earn + USDC out. Pill stays R/USDC.
            const earnUsd = homeEarnExpectedUsdRaw(vaultPosition)
            const zarOut = usdToZar(earnUsd, liveUsdPerZar)
            const majorAmount = saPhantomFlip ? zarOut : earnUsd
            const { major, cents } = formatEarnCardMajorUsd(majorAmount)
            const minorLabel = saPhantomFlip
              ? formatDeskUsdcFlowMinor(earnUsd, 'out')
              : formatDeskZarFlowMinor(zarOut, 'out')
            const prefix = saPhantomFlip ? 'R ' : '$ '
            return (
              <>
                <div
                  className="card-amounts__zar amount-headline amount-topline"
                  aria-label={
                    saPhantomFlip
                      ? `${zarOut.toFixed(2)} rand earned`
                      : `${earnUsd} US dollars earned`
                  }
                  suppressHydrationWarning
                >
                  <span className="amt-int card-amounts__whole" suppressHydrationWarning>
                    {prefix}
                    {major}
                  </span>
                  {cents != null ? (
                    <>
                      <span className="amt-dot card-amounts__dot" suppressHydrationWarning>
                        .
                      </span>
                      <span className="amt-cents card-amounts__cents" suppressHydrationWarning>
                        {cents}
                      </span>
                    </>
                  ) : null}
                </div>
                {showPhantomMinor ? (
                  <div
                    className="card-amounts__usdt"
                    aria-label={
                      saPhantomFlip
                        ? `approximately ${earnUsd.toFixed(2)} USDC out`
                        : `approximately ${zarOut.toFixed(2)} ZAR out`
                    }
                  >
                    <span>{minorLabel}</span>
                  </div>
                ) : null}
              </>
            )
          })()}
        </div>
      ) : null}

      {/* Vault: default $ + ZAR in; SA phone R + USDC in. Pill stays R/USDC. */}
      {showVaultAmounts ? (
        <div className="card-amounts card-amounts--earn card-amounts--shifted" suppressHydrationWarning>
          {(() => {
            const supplied = Math.max(0, Number(vaultPosition.suppliedUsdc) || 0)
            const zarIn = usdToZar(supplied, liveUsdPerZar)
            const majorAmount = saPhantomFlip ? zarIn : supplied
            const { major, cents } = formatEarnCardMajorUsd(majorAmount)
            const minorLabel = saPhantomFlip
              ? formatDeskUsdcFlowMinor(supplied, 'in')
              : formatDeskZarFlowMinor(zarIn, 'in')
            const prefix = saPhantomFlip ? 'R ' : '$ '
            return (
              <>
                <div
                  className="card-amounts__zar amount-headline amount-topline"
                  aria-label={
                    saPhantomFlip
                      ? `${zarIn.toFixed(2)} rand funded`
                      : `${supplied} US dollars funded`
                  }
                  suppressHydrationWarning
                >
                  <span className="amt-int card-amounts__whole" suppressHydrationWarning>
                    {prefix}
                    {major}
                  </span>
                  {cents != null ? (
                    <>
                      <span className="amt-dot card-amounts__dot" suppressHydrationWarning>
                        .
                      </span>
                      <span className="amt-cents card-amounts__cents" suppressHydrationWarning>
                        {cents}
                      </span>
                    </>
                  ) : null}
                </div>
                {showPhantomMinor ? (
                  <div
                    className="card-amounts__usdt"
                    aria-label={
                      saPhantomFlip
                        ? `approximately ${supplied.toFixed(2)} USDC in`
                        : `approximately ${zarIn.toFixed(2)} ZAR in`
                    }
                  >
                    <span>{minorLabel}</span>
                  </div>
                ) : null}
              </>
            )
          })()}
        </div>
      ) : null}

      {/* Amount display with SlotCounter (shifted down) - only show for top card */}
      {depth === 0 && !isEarnCard && !isVaultCard && (
        <div className={`card-amounts card-amounts--${card.type} card-amounts--shifted`} suppressHydrationWarning>
          {showPlaceholder ? (
            // Placeholder/skeleton while auth state is loading
            <>
              <div className="card-amounts__zar amount-headline" style={{ opacity: 0.5 }} suppressHydrationWarning>
                <span className="amt-int card-amounts__whole">
                  {isMeticalAmount ? 'Mt 0' : 'R 0'}
                </span>
                <span className="amt-dot card-amounts__dot">.</span>
                <span className="amt-cents card-amounts__cents">00</span>
              </div>
              <div className="card-amounts__usdt" style={{ opacity: 0.5 }} suppressHydrationWarning>
                <span>
                  {showUsdMinor
                    ? isMeticalAmount
                      ? '≈ 0 USD in'
                      : '≈ 0 USD out'
                    : '≈ 0 MZN'}
                </span>
              </div>
            </>
          ) : (
            <>
              <div
                className={clsx('card-amounts__zar amount-headline amount-topline', {
                  'flash-up': flashDirection === 'up',
                  'flash-down': flashDirection === 'down',
                  'amount-topline--compact': shouldUseCompactSizing,
                })}
                aria-label={`${displayMajor.toFixed(2)} ${
                  isMeticalAmount ? 'meticais' : 'rand'
                }`}
                onAnimationEnd={onFlashEnd}
                suppressHydrationWarning
              >
                <SlotCounter
                  key={balanceKey}
                  value={displayMajor}
                  format={formatCardTopline}
                  durationMs={isBalanceReady ? 700 : 0}
                  className="card-amounts__zar-value"
                  onStart={() => {
                    // Flash direction is already computed and set
                  }}
                  renderMajor={(major) => (
                    <span className="amt-int card-amounts__whole" suppressHydrationWarning>
                      {isMeticalAmount
                        ? `Mt ${major}`
                        : card.type === 'savings' || isTransitZar
                          ? `R ${major}`
                          : major}
                    </span>
                  )}
                  renderCents={(cents) => (
                    <>
                      <span className="amt-dot card-amounts__dot" suppressHydrationWarning>.</span>
                      <span className="amt-cents card-amounts__cents" suppressHydrationWarning>{cents}</span>
                    </>
                  )}
                />
              </div>
              <div
                className="card-amounts__usdt"
                aria-label={`approximately ${convertedAmount.toFixed(2)} ${minorCurrencyLabel}`}
                suppressHydrationWarning
              >
                <span aria-hidden>≈ </span>
                <SlotCounter
                  key={`${balanceKey}-converted-${minorCurrencyLabel}`}
                  value={convertedAmount}
                  format={formatEquivalenceAmount}
                  durationMs={isBalanceReady ? 700 : 0}
                  className="card-amounts__usdt-value"
                />
                <span style={{ marginLeft: '4px' }}>{minorCurrencyLabel}</span>
              </div>
            </>
          )}
        </div>
      )}

      {showRatePill && (
      <div
        className={pillClassName}
        onClick={handlePillClick}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        style={{ cursor: pillInteractive ? 'pointer' : 'default' }}
        aria-label={
          card.type === 'yieldSurprise' && routeTimer && routeTimer.state !== 'idle'
            ? routeTimer.ariaLabel
            : undefined
        }
      >
        <span className="card-allocation-pill__text">
          <span className="card-allocation-pill__yield-strong">
            {pillContent.strong}
          </span>
          {pillContent.label ? (
            <>
              {' '}
              <span className="card-allocation-pill__yield-label">
                {pillContent.label}
              </span>
            </>
          ) : null}
        </span>
      </div>
      )}

      <div className="card-health-group">
        <div className="card-health-bar-container">
          <div
            className={clsx(
              'card-health-bar-fill',
              `card-health-bar-fill--${healthLevel}`,
              {
                'card-health-bar-fill--time': isTimeBar,
                'card-health-bar-fill--changing': isHealthBarChanging,
                'card-health-bar-fill--minimum': operationalBarPercent <= 0,
              }
            )}
            style={{
              width: `${Math.max(
                operationalBarPercent <= 0 ? 0 : 5,
                Math.min(100, animatedHealth)
              )}%`,
            }}
          />
        </div>
      </div>
    </div>
  )
}

