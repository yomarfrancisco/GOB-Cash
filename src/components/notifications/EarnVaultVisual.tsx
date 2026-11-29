'use client'

import Image from 'next/image'
import { useEffect, useMemo, useState } from 'react'
import { formatCardTopline } from '@/lib/formatCurrency'
import { sellMznPerUsd } from '@/lib/mznZar'
import { checkUsdcSupplyRequest } from '@/lib/vault/supplyUsdcClient'
import { shortenSolanaAddress } from '@/lib/vault/solanaPayUrl'
import { useVaultStore, type VaultPosition, vaultHasSupply } from '@/store/vault'
import { useSupplyUsdcSheet } from '@/store/useSupplyUsdcSheet'
import { useNotificationStore } from '@/store/notifications'
import { useFxRates } from '@/lib/exchangeRates/useFxRates'
import { pagAccrued, pagRatePerUsd, pagUsdEquivalent } from '@/lib/vault/pagRewards'
import { noteReturnAtMs } from '@/lib/vault/deliveryNote'
import { sastParts } from '@/lib/routing/routingTime'
import { requestVaultWithdrawFlow } from '@/lib/vault/requestVaultWithdrawFlow'
import styles from './EarnVaultVisual.module.css'

const WD_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const FX_USD_ZAR_DEFAULT = 18.1

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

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

function formatPagAmount(amount: number): string {
  const n = Math.max(0, Number(amount) || 0)
  if (n < 0.5) return '0 PAG'
  return `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')} PAG`
}

function formatSmallUsd(amount: number): string {
  return `≈ $${Math.max(0, Number(amount) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function formatTileUsd(amount: number): string {
  const n = Math.max(0, Number(amount) || 0)
  if (n >= 999.995) return `$${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')}`
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatBackLabel(ms: number | null): string {
  if (!ms) return 'Back soon'
  const p = sastParts(ms)
  return `Back ${WD_SHORT[p.weekday]} ${pad2(p.hour)}:${pad2(p.minute)}`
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
    ? `${formatTileUsd(used)} is funding deliveries. ${formatTileUsd(available)} is available to withdraw.`
    : 'Deposit USDC to fund deliveries and start earning PAG.'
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
  const pushNotification = useNotificationStore((s) => s.pushNotification)
  const { rates: fxRates } = useFxRates(['MZN', 'USD'])
  const [open, setOpen] = useState(false)
  const [supplyBusy, setSupplyBusy] = useState(false)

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
  const inUse = Math.max(0, Number(position.usedUsdc) || Number(position.committedUsdc) || 0)
  const available = Math.max(0, Number(position.withdrawableNowUsd) || Math.max(0, supplied - inUse))
  const hasSupply = vaultHasSupply(position)
  const hasWithdrawable = available > 0.005
  const linkedWallet = position.linkedSolanaWallet ? shortenSolanaAddress(position.linkedSolanaWallet) : null

  const liveMzn = typeof fxRates?.rates?.MZN === 'number' && fxRates.rates.MZN > 0 ? fxRates.rates.MZN : 0
  const liveUsdPerZar = typeof fxRates?.rates?.USD === 'number' && fxRates.rates.USD > 0 ? fxRates.rates.USD : 1 / FX_USD_ZAR_DEFAULT
  const mtPerUsd = sellMznPerUsd(liveMzn, liveUsdPerZar)
  const pagRate = pagRatePerUsd(mtPerUsd)
  const pagTotal = pagAccrued(position)
  const pagUsd = pagUsdEquivalent(position, mtPerUsd)
  const rewardFootingUsd = inUse > 0.005 ? inUse : 0
  const backAtMs = position.backAtMs || (position.suppliedAtMs ? noteReturnAtMs(position.suppliedAtMs) : null)

  const phantomConnected = Boolean(position.linkedSolanaWallet)
  const progressDone = useMemo(() => {
    let done = 0
    if (phantomConnected) done += 1
    if (hasSupply) done += 1
    if (pagTotal > 0.5) done += 1
    return done
  }, [phantomConnected, hasSupply, pagTotal])
  const claimLooksEnabled = pagTotal > 0.5

  const handleSupply = async () => {
    if (supplyBusy) return
    setSupplyBusy(true)
    try {
      await onSupply()
    } finally {
      setSupplyBusy(false)
    }
  }

  const handleClaim = () => {
    pushNotification({
      kind: 'ai_trade',
      title: 'Claiming opens when PAG launches.',
      body: 'Claiming opens when PAG launches.',
      skipActivityStore: true,
      actor: { type: 'ai_manager', avatar: '/assets/bear_square.jpg', name: 'Rewards Manager' },
      autoDismissMs: 2600,
    })
  }

  const handleWithdraw = () => {
    if (!hasWithdrawable) return
    if (onWithdraw) {
      onWithdraw()
      return
    }
    requestVaultWithdrawFlow()
  }

  return (
    <section className={styles.root} aria-label="Earn vault and rewards">
      <div className={styles.vaultShell}>
        <div className={styles.vaultCard}>
          <div className={styles.vaultBackdrop} aria-hidden />
          <div className={styles.vaultInner}>
            <div className={styles.vaultWordmark}>VAULT</div>
            <div className={styles.amount}>{formatVaultMajor(supplied)}</div>
            <div className={styles.subLine}>{formatMinorUsdLike(supplied, 'USDC')}</div>
            <div className={styles.actionRow}>
              <button type="button" className={styles.cardPill} onClick={() => void handleSupply()} disabled={supplyBusy}>
                <span className={styles.iconBubble}><ArrowDownIcon /></span>
                Deposit
              </button>
              <button type="button" className={styles.cardPill} onClick={handleWithdraw} disabled={!hasWithdrawable}>
                <span className={styles.iconBubble}><ArrowUpRightIcon /></span>
                Withdraw
              </button>
            </div>
            {open ? (
              <div className={styles.expanded}>
                <div className={styles.divider} />
                <div className={styles.tileRow}>
                  <div className={styles.tile} style={{ ['--tile-accent' as string]: '#AB9FF2' }}>
                    <span className={styles.tileCorner} aria-hidden />
                    <div className={styles.tileValue}>{formatTileUsd(inUse)}</div>
                    <div className={styles.tileLabel}>In use</div>
                    <div className={styles.tileMeta}>{formatBackLabel(backAtMs)}</div>
                  </div>
                  <div className={styles.tile} style={{ ['--tile-accent' as string]: '#9BDBC1' }}>
                    <span className={styles.tileCorner} aria-hidden />
                    <div className={styles.tileValue}>{formatTileUsd(available)}</div>
                    <div className={styles.tileLabel}>Available</div>
                    <div className={styles.tileMeta}>Withdraw any time</div>
                  </div>
                </div>
                <div className={styles.expandCopy}>Withdraw anything not funding a delivery</div>
              </div>
            ) : null}
          </div>
        </div>
        <button type="button" className={styles.expandTab} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={open ? 'Collapse vault details' : 'Expand vault details'}>
          <ChevronIcon open={open} />
        </button>
      </div>

      <div className={styles.rewardsCard}>
        <div className={styles.rewardsTop}>
          <div className={styles.rewardsAvatar}>
            <Image src="/assets/cards/card_rewardsA.jpg" alt="" width={44} height={44} className={styles.rewardsAvatarImg} unoptimized />
          </div>
          <div className={styles.rewardsMeta}>
            <div className={styles.rewardsLabel}>Rewards</div>
            <div className={styles.rewardsValue}>{formatPagAmount(pagTotal)}</div>
          </div>
          <button
            type="button"
            className={`${styles.claimButton} ${claimLooksEnabled ? '' : styles.claimDisabled}`}
            onClick={handleClaim}
          >
            Claim
          </button>
        </div>
        <div className={styles.rewardsRow}>
          <div className={styles.rewardsUsd}>{formatSmallUsd(pagUsd)}</div>
          <div className={styles.ratePill}>{pagRate.toFixed(2)} PAG/$</div>
        </div>
        <div className={styles.rewardsFooter}>
          {rewardFootingUsd > 0.005
            ? `Earned on ${formatTileUsd(rewardFootingUsd)} that funded deliveries this week.`
            : 'PAG builds up on every dollar of yours that funds a delivery.'}
        </div>
      </div>

      {progressDone < 3 ? (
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
              <span className={`${styles.statusDot} ${phantomConnected ? styles.statusDotDone : ''}`} aria-hidden />
              <div className={styles.checkCopy}>
                <div className={`${styles.checkTitle} ${phantomConnected ? styles.checkTitleDone : ''}`}>Connect Phantom</div>
                <div className={styles.checkBody}>{linkedWallet || 'Connect a Phantom wallet to continue'}</div>
              </div>
            </div>
            <div className={styles.checkRow}>
              <span className={`${styles.statusDot} ${hasSupply ? styles.statusDotDone : ''}`} aria-hidden />
              <div className={styles.checkCopy}>
                <div className={`${styles.checkTitle} ${hasSupply ? styles.checkTitleDone : ''}`}>Deposit USDC</div>
                <div className={styles.checkBody}>Funds tomorrow&apos;s deliveries</div>
              </div>
              {!hasSupply ? (
                <button type="button" className={styles.startButton} onClick={() => void handleSupply()}>
                  Start
                </button>
              ) : null}
            </div>
            <div className={styles.checkRow}>
              <span className={`${styles.statusDot} ${claimLooksEnabled ? styles.statusDotDone : styles.statusDotLocked}`} aria-hidden />
              <div className={styles.checkCopy}>
                <div className={`${styles.checkTitle} ${claimLooksEnabled ? styles.checkTitleDone : styles.checkTitleLocked}`}>Earn PAG</div>
                <div className={`${styles.checkBody} ${claimLooksEnabled ? '' : styles.checkBodyMuted}`}>Paid on USDC that delivers</div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
