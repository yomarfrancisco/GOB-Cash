'use client'

import { useEffect, useRef, useState } from 'react'
import { formatCardTopline } from '@/lib/formatCurrency'
import { checkUsdcSupplyRequest } from '@/lib/vault/supplyUsdcClient'
import { shortenSolanaAddress } from '@/lib/vault/solanaPayUrl'
import { useVaultStore, type VaultPosition } from '@/store/vault'
import { useSupplyUsdcSheet } from '@/store/useSupplyUsdcSheet'
import { homeEarnExpectedUsdRaw } from '@/lib/vault/deliveryNote'
import { formatDeskMajorZar, formatEarnCardMajorUsd } from '@/lib/desk/deskMoneyFormat'
import { useFxRates } from '@/lib/exchangeRates/useFxRates'
import { usdToZar } from '@/lib/mznZar'
import { usePhantomSaLocale } from '@/lib/vault/phantomSaLocale'
import { useEarnAgentStore } from '@/store/earnAgent'
import {
  isVaultCardAgentMode,
  vaultCardAgentWallet,
} from '@/lib/vault/vaultCardAgentMode'
import { ManageAgent } from './ManageAgent'
import { EarnVaultRatePanel } from './EarnVaultRatePanel'
import { DeliveryRiskPage } from './DeliveryRiskSheet'
import styles from './EarnVaultVisual.module.css'

const REWARDS_FLASH_BASELINE_KEY = 'earnRewardsFlashBaseline'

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

/** Same major as the home Rewards card, with + to mark earn as separate from vault supply. */
function formatHomeRewardsMajor(amount: number, asZar: boolean): string {
  if (asZar) {
    return `+${formatDeskMajorZar(amount)}`
  }
  const { major, cents } = formatEarnCardMajorUsd(amount)
  const dollars = cents != null ? `$${major}.${cents}` : `$${major}`
  return `+${dollars}`
}

function formatArrivesBy(ms: number): string {
  const sast = new Date(ms + 2 * 3600_000)
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const day = days[sast.getUTCDay()]
  const hh = String(sast.getUTCHours()).padStart(2, '0')
  const mm = String(sast.getUTCMinutes()).padStart(2, '0')
  return `${day} ${hh}:${mm}`
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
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
  const available = Math.max(
    0,
    Number(position.withdrawableNowUsd) || Math.max(0, Number(position.suppliedUsdc) - used)
  )
  return used > 0
    ? `${formatVaultMajor(used)} is funding deliveries. ${formatVaultMajor(available)} is available to withdraw.`
    : 'Your agent deposits USDC to fund deliveries.'
}

export function EarnVaultVisual(_props?: {
  onSupply?: () => Promise<void> | void
  onWithdraw?: () => void
}) {
  const position = useVaultStore((s) => s.position)
  const setPendingSupply = useVaultStore((s) => s.setPendingSupply)
  const closeSupplySheet = useSupplyUsdcSheet((s) => s.close)
  const [cardOpen, setCardOpen] = useState(false)
  const [riskOpen, setRiskOpen] = useState(false)
  const [riskMeta, setRiskMeta] = useState<{
    delayed?: boolean
    hoursLate?: number | null
  }>({})
  const [rewardsFlash, setRewardsFlash] = useState<'up' | 'down' | null>(null)
  const [rewardsFlashNonce, setRewardsFlashNonce] = useState(0)
  const rewardsMetricRef = useRef(0)
  const expandFlashRef = useRef(false)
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

  const supplied = Math.max(0, Number(position.suppliedUsdc) || 0)
  const pendingWithdraw = position.pendingUsdcWithdrawal
  const showPendingWithdraw =
    !!pendingWithdraw &&
    (pendingWithdraw.status === 'processing' ||
      pendingWithdraw.status === 'scheduled' ||
      (pendingWithdraw.status === 'paid' &&
        Date.now() - (pendingWithdraw.paidAtMs || pendingWithdraw.createdAtMs) < 48 * 3600_000))
  const agentWalletRaw = vaultCardAgentWallet({
    earnAgent: agent,
    linkedSolanaWallet: position.linkedSolanaWallet,
  })
  const agentWalletShort = agentWalletRaw ? shortenSolanaAddress(agentWalletRaw) : null
  const subLineWalletLabel = agentMode
    ? `${formatMinorUsdLike(supplied, 'USDC')} · agent wallet`
    : formatMinorUsdLike(supplied, 'USDC')

  const homeRewardsUsd = homeEarnExpectedUsdRaw(position)
  const liveUsdPerZar =
    typeof fxRates?.rates?.USD === 'number' && fxRates.rates.USD > 0
      ? fxRates.rates.USD
      : 0
  const rewardsZar = usdToZar(homeRewardsUsd, liveUsdPerZar)
  const suppliedZar = usdToZar(supplied, liveUsdPerZar)
  const rewardsMetric = phantomSaLocale ? rewardsZar : homeRewardsUsd
  rewardsMetricRef.current = rewardsMetric
  const vaultMajorLabel = phantomSaLocale
    ? formatDeskMajorZar(suppliedZar)
    : formatVaultMajor(supplied)
  const rewardsMajorLabel = formatHomeRewardsMajor(
    phantomSaLocale ? rewardsZar : homeRewardsUsd,
    phantomSaLocale
  )

  // Flash on expand: green if flat/up, red if down vs last expand baseline.
  useEffect(() => {
    if (!cardOpen) {
      setRewardsFlash(null)
      expandFlashRef.current = false
      return
    }
    if (expandFlashRef.current) return
    expandFlashRef.current = true

    const current = rewardsMetricRef.current
    let prev: number | null = null
    try {
      const raw = window.sessionStorage.getItem(REWARDS_FLASH_BASELINE_KEY)
      if (raw != null && raw !== '') {
        const n = Number(raw)
        if (Number.isFinite(n)) prev = n
      }
    } catch {
      /* ignore */
    }

    let direction: 'up' | 'down' | null = null
    if (prev != null && current < prev - 0.01) {
      direction = 'down'
    } else if (current >= 0 || prev == null) {
      // Flat or up (and first expand) → green.
      direction = 'up'
    }

    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        if (direction) {
          setRewardsFlash(direction)
          setRewardsFlashNonce((n) => n + 1)
        }
        try {
          window.sessionStorage.setItem(REWARDS_FLASH_BASELINE_KEY, String(current))
        } catch {
          /* ignore */
        }
      })
    })
    return () => {
      window.cancelAnimationFrame(raf1)
      window.cancelAnimationFrame(raf2)
    }
  }, [cardOpen])

  const cardStatusLine = (() => {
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
    return null
  })()

  if (manageOpen) {
    return <ManageAgent onBack={() => setManageOpen(false)} />
  }

  if (riskOpen) {
    return (
      <DeliveryRiskPage
        onBack={() => setRiskOpen(false)}
        delayed={riskMeta.delayed}
        hoursLate={riskMeta.hoursLate}
      />
    )
  }

  return (
    <section className={styles.root} aria-label="Earn vault">
      <div className={styles.vaultShell}>
        <div className={styles.vaultCard}>
          <div className={styles.vaultBackdrop} aria-hidden />
          <div
            className={[
              styles.vaultInner,
              !cardOpen ? styles.vaultInnerCollapsed : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <div className={styles.amount}>{vaultMajorLabel}</div>
            <div className={styles.subLine}>{subLineWalletLabel}</div>
            {cardOpen ? (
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
                {cardStatusLine ? (
                  <div className={styles.expandCopy}>{cardStatusLine}</div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          className={styles.expandTab}
          onClick={() => setCardOpen((v) => !v)}
          aria-expanded={cardOpen}
          aria-label={cardOpen ? 'Collapse vault details' : 'Expand vault details'}
        >
          <ChevronIcon open={cardOpen} />
        </button>
      </div>

      <EarnVaultRatePanel
        onOpenDeliveryRisk={(meta) => {
          setRiskMeta(meta || {})
          setRiskOpen(true)
        }}
      />
    </section>
  )
}
