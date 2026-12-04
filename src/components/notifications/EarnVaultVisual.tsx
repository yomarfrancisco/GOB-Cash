'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { formatCardTopline } from '@/lib/formatCurrency'
import { checkUsdcSupplyRequest } from '@/lib/vault/supplyUsdcClient'
import { shortenSolanaAddress } from '@/lib/vault/solanaPayUrl'
import { useVaultStore, type VaultPosition, vaultHasSupply } from '@/store/vault'
import { useSupplyUsdcSheet } from '@/store/useSupplyUsdcSheet'
import { pagAccrued } from '@/lib/vault/pagRewards'
import { homeEarnExpectedUsdRaw } from '@/lib/vault/deliveryNote'
import { formatDeskMajorZar, formatEarnCardMajorUsd } from '@/lib/desk/deskMoneyFormat'
import { useFxRates } from '@/lib/exchangeRates/useFxRates'
import { usdToZar } from '@/lib/mznZar'
import { usePhantomSaLocale } from '@/lib/vault/phantomSaLocale'
import { requestVaultUsdcWithdrawal } from '@/lib/vault/requestVaultWithdrawFlow'
import { detectPhantomInstalled } from '@/lib/vault/phantomDetect'
import { recordEarnOnboardingEvent } from '@/lib/vault/earnOnboardingClient'
import { useEarnAgentStore } from '@/store/earnAgent'
import {
  isVaultCardAgentMode,
  vaultCardAgentWallet,
} from '@/lib/vault/vaultCardAgentMode'
import { ManageAgent } from './ManageAgent'
import { EarnVaultRatePanel } from './EarnVaultRatePanel'
import styles from './EarnVaultVisual.module.css'

const STARTER_DONE_KEY = 'earnGetStartedComplete'

function formatVaultMajor(amount: number): string {
  const n = Math.max(0, Number(amount) || 0)
  const { major, cents } = formatCardTopline(n)
  return cents != null ? `$${major}.${cents}` : `$${major}`
}

function formatMinorUsdLike(amount: number, unit: string): string {
  const n = Math.max(0, Number(amount) || 0)
  if (n < 0.01) return `0 ${unit}`
  if (n >= 999.995) {
    return `≈ ${Math.round(n).toLocaleString('en-US')} ${unit}`
  }
  return `≈ ${n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${unit}`
}

function formatPagFigure(amount: number): string {
  const n = Math.max(0, Number(amount) || 0)
  if (n < 0.5) return '0'
  return Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')
}

/** Same major as the home Rewards card, with + to mark earn as separate from vault supply. */
function formatHomeRewardsMajor(amount: number, asZar: boolean): string {
  if (asZar) {
    return `+${formatDeskMajorZar(amount)}`
  }
  const { major, cents } = formatEarnCardMajorUsd(amount)
  const dollars = cents != null ? `$${major}.${cents}` : `$${major}`
  return `+${dollars}`
}

/** SAST-ish label matching functions/vault expectedBy display. */
function formatArrivesBy(ms: number): string {
  const sast = new Date(ms + 2 * 3600_000)
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const day = days[sast.getUTCDay()]
  const hh = String(sast.getUTCHours()).padStart(2, '0')
  const mm = String(sast.getUTCMinutes()).padStart(2, '0')
  return `${day} ${hh}:${mm}`
}

function ArrowDownIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 3v8" />
      <path d="M5 8.5 8 11.5 11 8.5" />
    </svg>
  )
}

function ArrowUpRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 11 11 5" />
      <path d="M6 5h5v5" />
    </svg>
  )
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {open ? <path d="m4 11 5-5 5 5" /> : <path d="m4 7 5 5 5-5" />}
    </svg>
  )
}

export function earnVaultTitle(position: VaultPosition): string {
  const supplied = Math.max(0, Number(position.suppliedUsdc) || 0)
  return supplied > 0 ? `${formatVaultMajor(supplied)} in your vault.` : '$0.00 in your vault.'
}

export function earnVaultSentence(position: VaultPosition): string {
  const used = Math.max(0, Number(position.usedUsdc) || Number(position.committedUsdc) || 0)
  const available = Math.max(0, Number(position.withdrawableNowUsd) || Math.max(0, Number(position.suppliedUsdc) - used))
  return used > 0
    ? `${formatVaultMajor(used)} is funding deliveries. ${formatVaultMajor(available)} is available to withdraw.`
    : 'Deposit USDC to fund deliveries and start earning PAG.'
}

function readStarterDone(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(STARTER_DONE_KEY) === '1'
  } catch {
    return false
  }
}

function markStarterDone() {
  try {
    window.localStorage.setItem(STARTER_DONE_KEY, '1')
  } catch {
    /* ignore */
  }
}

export function EarnVaultVisual({
  onSupply,
  onWithdraw,
}: {
  onSupply: () => Promise<void> | void
  onWithdraw?: () => void
}) {
  const position = useVaultStore((s) => s.position)
  const setPendingSupply = useVaultStore((s) => s.setPendingSupply)
  const closeSupplySheet = useSupplyUsdcSheet((s) => s.close)
  const [open, setOpen] = useState(false)
  const [supplyBusy, setSupplyBusy] = useState(false)
  const [withdrawBusy, setWithdrawBusy] = useState(false)
  const [phantomDetectedLocal, setPhantomDetectedLocal] = useState(false)
  const [starterHiddenLocal] = useState(readStarterDone)
  const [rewardsFlash, setRewardsFlash] = useState<'up' | 'down' | null>(null)
  const [rewardsFlashNonce, setRewardsFlashNonce] = useState(0)
  const baselineRewardsZarRef = useRef<number | null>(null)
  const rewardsZarRef = useRef(0)
  const expandOpenRef = useRef(false)
  const onboarding = position.earnOnboarding
  const { rates: fxRates } = useFxRates(['USD'], { refreshMs: 60_000 })
  const phantomSaLocale = usePhantomSaLocale()
  const manageOpen = useEarnAgentStore((s) => s.manageOpen)
  const setManageOpen = useEarnAgentStore((s) => s.setManageOpen)
  const agent = useEarnAgentStore((s) => s.agent)
  const agentMode = isVaultCardAgentMode({ earnAgent: agent })
  const depositsPaused = position.depositsPaused === true

  useEffect(() => {
    if (!position.pendingSupply?.id) return
    let cancelled = false
    const tick = async () => {
      try {
        const res = await checkUsdcSupplyRequest(position.pendingSupply!.id)
        if (cancelled) return
        if (res.status === 'confirmed') {
          setPendingSupply(null)
          closeSupplySheet()
        }
      } catch {
        /* keep waiting */
      }
    }
    void tick()
    const t = window.setInterval(() => void tick(), 2500)
    return () => {
      cancelled = true
      window.clearInterval(t)
    }
  }, [position.pendingSupply, setPendingSupply, closeSupplySheet])

  useEffect(() => {
    const detected = detectPhantomInstalled().installed
    setPhantomDetectedLocal(detected)
    if (!detected) return
    if (onboarding?.phantomDetectedAtMs) return
    void recordEarnOnboardingEvent({
      event: 'phantom_detected',
      detail: detectPhantomInstalled().provider || undefined,
    })
  }, [onboarding?.phantomDetectedAtMs])

  const supplied = Math.max(0, Number(position.suppliedUsdc) || 0)
  const inUse = Math.max(0, Number(position.usedUsdc) || Number(position.committedUsdc) || 0)
  const idle = Math.max(0, Number(position.withdrawableNowUsd) || 0)
  const offered = Math.max(0, Number(position.offeredUsdc) || 0)
  // Offered cancels into idle on withdraw — count both as withdrawable now.
  const available =
    idle + offered > 0.005 ? idle + offered : Math.max(0, supplied - inUse)
  const hasSupply = vaultHasSupply(position)
  const hasWithdrawable = available > 0.005
  const pendingWithdraw = position.pendingUsdcWithdrawal
  const showPendingWithdraw =
    !!pendingWithdraw &&
    (pendingWithdraw.status === 'processing' ||
      pendingWithdraw.status === 'scheduled' ||
      (pendingWithdraw.status === 'paid' &&
        Date.now() - (pendingWithdraw.paidAtMs || pendingWithdraw.createdAtMs) < 48 * 3600_000))
  const humanWalletShort = position.linkedSolanaWallet
    ? shortenSolanaAddress(position.linkedSolanaWallet)
    : null
  const agentWalletRaw = vaultCardAgentWallet({
    earnAgent: agent,
    linkedSolanaWallet: position.linkedSolanaWallet,
  })
  const agentWalletShort = agentWalletRaw ? shortenSolanaAddress(agentWalletRaw) : null
  const subLineWalletLabel = agentMode
    ? `${formatMinorUsdLike(supplied, 'USDC')} · agent wallet`
    : humanWalletShort
      ? `${formatMinorUsdLike(supplied, 'USDC')} · your wallet`
      : formatMinorUsdLike(supplied, 'USDC')

  const pagTotal = pagAccrued(position)
  const hasPag = pagTotal > 0.5
  const rewardFootingUsd = inUse > 0.005 ? inUse : 0
  const homeRewardsUsd = homeEarnExpectedUsdRaw(position)
  const liveUsdPerZar =
    typeof fxRates?.rates?.USD === 'number' && fxRates.rates.USD > 0
      ? fxRates.rates.USD
      : 0
  // ZAR mark of $ rewards — moves with FX even when USD earn is flat.
  const rewardsZar = usdToZar(homeRewardsUsd, liveUsdPerZar)
  const suppliedZar = usdToZar(supplied, liveUsdPerZar)
  rewardsZarRef.current = rewardsZar
  const vaultMajorLabel = phantomSaLocale
    ? formatDeskMajorZar(suppliedZar)
    : formatVaultMajor(supplied)
  const rewardsMajorLabel = formatHomeRewardsMajor(
    phantomSaLocale ? rewardsZar : homeRewardsUsd,
    phantomSaLocale
  )

  // Flash only on the expand edge (not while open, not while collapsed).
  useEffect(() => {
    if (!open) {
      setRewardsFlash(null)
      if (expandOpenRef.current) {
        // Freeze what you last saw so the next open can show FX / earn drift.
        baselineRewardsZarRef.current = rewardsZarRef.current
      }
      expandOpenRef.current = false
      return
    }

    if (expandOpenRef.current) return
    expandOpenRef.current = true

    const prev = baselineRewardsZarRef.current
    const current = rewardsZarRef.current
    let direction: 'up' | 'down' | null = null
    if (prev != null && current < prev - 0.01) {
      direction = 'down'
    } else if (current >= 0.005) {
      // Up or flat — still flash green so expand always shows the cue.
      direction = 'up'
    }

    // Double rAF: mini card mounts with open, then animation class applies after paint.
    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        if (!direction) return
        setRewardsFlash(direction)
        setRewardsFlashNonce((n) => n + 1)
      })
    })
    return () => {
      window.cancelAnimationFrame(raf1)
      window.cancelAnimationFrame(raf2)
    }
  }, [open])

  const phantomLinked = Boolean(position.linkedSolanaWallet) || Boolean(onboarding?.phantomLinkedAtMs)
  const phantomOpened =
    Boolean(position.pendingSupply) ||
    phantomDetectedLocal ||
    Boolean(onboarding?.phantomDetectedAtMs)
  const phantomReady = phantomLinked || phantomOpened
  const progressDone = useMemo(() => {
    let done = 0
    if (phantomReady) done += 1
    if (hasSupply) done += 1
    if (hasPag) done += 1
    return done
  }, [phantomReady, hasSupply, hasPag])

  useEffect(() => {
    if (!hasPag) return
    if (onboarding?.pagEarnedAtMs) return
    void recordEarnOnboardingEvent({
      event: 'pag_earned',
      detail: String(Math.round(pagTotal)),
    })
  }, [hasPag, onboarding?.pagEarnedAtMs, pagTotal])

  useEffect(() => {
    if (progressDone < 3) return
    markStarterDone()
    if (onboarding?.checklistHiddenAtMs) return
    void recordEarnOnboardingEvent({ event: 'checklist_hidden' })
  }, [progressDone, onboarding?.checklistHiddenAtMs])

  // Part 27: hide Get started in agent mode.
  const showStarter = !agentMode && !starterHiddenLocal && !onboarding?.checklistHiddenAtMs

  const depositDisabled = agentMode || depositsPaused || supplyBusy
  const withdrawDisabled = agentMode || !hasWithdrawable || withdrawBusy

  const handleSupply = async () => {
    if (depositDisabled) return
    setSupplyBusy(true)
    try {
      await onSupply()
    } finally {
      setSupplyBusy(false)
    }
  }

  const handleWithdraw = () => {
    if (withdrawDisabled) return
    if (onWithdraw) {
      onWithdraw()
      return
    }
    setWithdrawBusy(true)
    void requestVaultUsdcWithdrawal().finally(() => setWithdrawBusy(false))
  }

  /** One status under the rewards mini card (Part 27 §4). */
  const expandStatusLine = (() => {
    if (depositsPaused) return 'Deposits paused while banks catch up.'
    if (agentMode) {
      const short = agentWalletShort || 'agent'
      return `Your agent manages this wallet · ${short}`
    }
    if (showPendingWithdraw && pendingWithdraw) {
      const amt = formatVaultMajor(pendingWithdraw.amountUsdc)
      if (pendingWithdraw.status === 'paid') return `Withdrawal of ${amt} paid.`
      if (pendingWithdraw.status === 'processing') {
        return `Withdrawal of ${amt} processing…`
      }
      return `Withdrawal of ${amt} arrives by ${formatArrivesBy(pendingWithdraw.expectedByMs)}.`
    }
    return `PAG earned on ${formatVaultMajor(rewardFootingUsd)} used this week.`
  })()

  const cardStatusLine = (() => {
    if (depositsPaused) return 'Deposits paused while banks catch up.'
    if (showPendingWithdraw && pendingWithdraw && !agentMode) {
      const amt = formatVaultMajor(pendingWithdraw.amountUsdc)
      if (pendingWithdraw.status === 'paid') return `Withdrawal of ${amt} paid.`
      if (pendingWithdraw.status === 'processing') return `Withdrawal of ${amt} processing…`
      return `Withdrawal of ${amt} arrives by ${formatArrivesBy(pendingWithdraw.expectedByMs)}.`
    }
    return null
  })()

  const earnPagBody = hasPag
    ? `${formatPagFigure(pagTotal)} PAG so far`
    : hasSupply
      ? 'Starts when your USDC funds a delivery'
      : 'Paid on USDC that delivers'
  const earnPagActive = hasSupply && !hasPag

  if (manageOpen) {
    return <ManageAgent onBack={() => setManageOpen(false)} />
  }

  return (
    <section className={styles.root} aria-label="Earn vault">
      <div className={styles.vaultShell}>
        <div className={styles.vaultCard}>
          <div className={styles.vaultBackdrop} aria-hidden />
          <div className={styles.vaultInner}>
            <div className={styles.amount}>{vaultMajorLabel}</div>
            <div className={styles.subLine}>{subLineWalletLabel}</div>
            <div className={styles.actionRow}>
              <button
                type="button"
                className={styles.cardPill}
                onClick={() => void handleSupply()}
                disabled={depositDisabled}
                aria-disabled={depositDisabled}
              >
                <span className={styles.iconBubble}><ArrowDownIcon /></span>
                Deposit
              </button>
              <button
                type="button"
                className={styles.cardPill}
                onClick={handleWithdraw}
                disabled={withdrawDisabled}
                aria-disabled={withdrawDisabled}
              >
                <span className={styles.iconBubble}><ArrowUpRightIcon /></span>
                {withdrawBusy ? 'Withdrawing…' : 'Withdraw'}
              </button>
            </div>
            {cardStatusLine ? (
              <div className={styles.withdrawStatus} role="status">
                {cardStatusLine}
              </div>
            ) : null}
            {open ? (
              <div className={styles.expanded}>
                <div className={styles.stack}>
                  <div className={styles.rewardsMini}>
                    <span className={styles.rewardsCorner} aria-hidden />
                    <div
                      key={`rewards-flash-${rewardsFlashNonce}-${rewardsFlash || 'idle'}`}
                      className={[
                        styles.rewardsMiniValue,
                        rewardsFlash === 'up' ? styles.rewardsMiniValueFlashUp : '',
                        rewardsFlash === 'down' ? styles.rewardsMiniValueFlashDown : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onAnimationEnd={() => setRewardsFlash(null)}
                    >
                      {rewardsMajorLabel}
                    </div>
                    <div className={styles.rewardsMiniLabel}>Rewards earned</div>
                  </div>
                </div>
                <div className={styles.expandCopy}>{expandStatusLine}</div>
              </div>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          className={styles.expandTab}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? 'Collapse vault details' : 'Expand vault details'}
        >
          <ChevronIcon open={open} />
        </button>
      </div>

      <EarnVaultRatePanel />

      {showStarter ? (
        <div className={styles.starterCard}>
          <div className={styles.starterHead}>
            <div className={styles.starterTitle}>Get started</div>
            <div className={styles.progressPill}>{progressDone} of 3</div>
          </div>
          <div className={styles.progressTrack} aria-hidden>
            <div className={styles.progressFill} style={{ width: `${(progressDone / 3) * 100}%` }} />
          </div>
          <div className={styles.checklist}>
            <div className={styles.checkRow}>
              <span className={`${styles.statusDot} ${phantomReady ? styles.statusDotDone : ''}`} aria-hidden />
              <div className={styles.checkCopy}>
                <div className={`${styles.checkTitle} ${phantomReady ? styles.checkTitleDone : ''}`}>Connect Phantom</div>
                <div className={styles.checkBody}>
                  {humanWalletShort ||
                    (phantomReady
                      ? position.pendingSupply
                        ? 'Phantom opened — finish deposit when ready'
                        : 'Phantom ready — deposit when you are'
                      : 'Connect a Phantom wallet to continue')}
                </div>
              </div>
              {!phantomReady ? (
                <button type="button" className={styles.startButton} onClick={() => void handleSupply()}>
                  Start
                </button>
              ) : null}
            </div>
            <div className={styles.checkRow}>
              <span className={`${styles.statusDot} ${hasSupply ? styles.statusDotDone : ''}`} aria-hidden />
              <div className={styles.checkCopy}>
                <div className={`${styles.checkTitle} ${hasSupply ? styles.checkTitleDone : ''}`}>Deposit USDC</div>
                <div className={styles.checkBody}>
                  {hasSupply ? `${formatVaultMajor(supplied)} supplied` : 'Funds deliveries'}
                </div>
              </div>
              {phantomReady && !hasSupply ? (
                <button type="button" className={styles.startButton} onClick={() => void handleSupply()}>
                  Start
                </button>
              ) : null}
            </div>
            <div className={styles.checkRow}>
              <span
                className={`${styles.statusDot} ${
                  hasPag ? styles.statusDotDone : earnPagActive ? '' : styles.statusDotLocked
                }`}
                aria-hidden
              />
              <div className={styles.checkCopy}>
                <div
                  className={`${styles.checkTitle} ${
                    hasPag ? styles.checkTitleDone : earnPagActive ? '' : styles.checkTitleLocked
                  }`}
                >
                  Earn PAG
                </div>
                <div className={`${styles.checkBody} ${hasPag || earnPagActive ? '' : styles.checkBodyMuted}`}>
                  {earnPagBody}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Part 25: Connect an agent card removed — floating AI FAB covers it. */}
    </section>
  )
}
