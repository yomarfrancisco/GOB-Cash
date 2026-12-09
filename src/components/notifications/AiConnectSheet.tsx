'use client'

import { useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import { Check, Copy, Eye, Coins, ArrowRight } from 'lucide-react'
import { useDeskChromeStore } from '@/store/deskChrome'
import { useRoutingAiStore } from '@/store/routingAi'
import { useEarnAgentStore } from '@/store/earnAgent'
import { cancelDeskAiWaiting, copyDeskAiPrompt } from '@/lib/desk/copyDeskAiPrompt'
import { cancelVaultAiWaiting, copyVaultAiPrompt } from '@/lib/vault/copyVaultAiPrompt'
import { revokeDeskAgent } from '@/lib/desk/routingAgentClient'
import {
  revokeAgent,
  updateAgentMandate,
  createAgentPairing,
} from '@/lib/vault/earnAgentClient'
import { formatUsdNbsp } from '@/lib/vault/earnAgent'
import { shortenSolanaAddress } from '@/lib/vault/solanaPayUrl'
import { displayAiClientName, inferAiClientKind } from '@/lib/desk/aiClientKind'
import {
  isAgentConnected,
  isAgentWaiting,
  isVaultAllocateOn,
} from '@/lib/agent/agentConnection'
import { AgentLogoStack } from './AgentLogoStack'
import styles from './AiConnectSheet.module.css'

type CopyPhase = 'idle' | 'preparing' | 'copied'

function CopyIcon() {
  return <Copy size={16} strokeWidth={2.2} aria-hidden />
}

/**
 * Unified agent journey from the header button (same UI on every desk).
 * Steps: Connect → Waiting → Your agent → Set limits.
 */
export function AiConnectSheet() {
  const chromeMode = useDeskChromeStore((s) => s.mode)
  const aiSheet = useRoutingAiStore((s) => s.aiSheet)
  const setAiSheet = useRoutingAiStore((s) => s.setAiSheet)
  const deskAiState = useRoutingAiStore((s) => s.aiState)
  const deskMeta = useRoutingAiStore((s) => s.agentMeta)
  const deskExpiresAtMs = useRoutingAiStore((s) => s.pairingExpiresAtMs)
  const disconnectDesk = useRoutingAiStore((s) => s.disconnect)
  const earnAgent = useEarnAgentStore((s) => s.agent)
  const setEarnAgent = useEarnAgentStore((s) => s.setAgent)
  const waitingPrompt = useEarnAgentStore((s) => s.waitingPrompt)
  const setWaiting = useEarnAgentStore((s) => s.setWaiting)

  const [offerPhase, setOfferPhase] = useState<CopyPhase>('idle')
  const [againPhase, setAgainPhase] = useState<CopyPhase>('idle')
  const [busy, setBusy] = useState(false)
  const [maxAlloc, setMaxAlloc] = useState('20000')
  const [cycleHours, setCycleHours] = useState('24')

  const connected = isAgentConnected({ deskAiState, earnAgent })
  const waiting = isAgentWaiting({ deskAiState, earnAgent, waitingPrompt })
  const allocateOn = isVaultAllocateOn(earnAgent)
  const pairingExpiresAtMs =
    earnAgent.pairingExpiresAtMs ?? deskExpiresAtMs

  const clientName = useMemo(() => {
    const kind =
      deskMeta.clientKind !== 'unknown'
        ? deskMeta.clientKind
        : inferAiClientKind(earnAgent.name || deskMeta.name)
    return displayAiClientName(kind, earnAgent.name || deskMeta.name)
  }, [deskMeta, earnAgent.name])

  const walletShort = earnAgent.agentWallet
    ? shortenSolanaAddress(earnAgent.agentWallet)
    : null

  // Pairing landed while waiting → Your agent.
  useEffect(() => {
    if (!connected) return
    if (aiSheet === 'waiting' || aiSheet === 'offer') {
      setAiSheet('agent')
    }
  }, [connected, aiSheet, setAiSheet])

  useEffect(() => {
    if (aiSheet === 'offer') setOfferPhase('idle')
    if (aiSheet === 'waiting') setAgainPhase('idle')
    if (aiSheet === 'limits') {
      setMaxAlloc(String(earnAgent.mandate.maxAllocationUsdc || 20000))
      setCycleHours(String(earnAgent.mandate.maxCommitmentHours || 24))
    }
  }, [aiSheet, earnAgent.mandate.maxAllocationUsdc, earnAgent.mandate.maxCommitmentHours])

  useEffect(() => {
    if (aiSheet !== 'waiting' && !waiting) return
    if (pairingExpiresAtMs == null) return
    const id = window.setInterval(() => {
      if (Date.now() >= pairingExpiresAtMs) {
        void (chromeMode === 'earn' ? cancelVaultAiWaiting() : cancelDeskAiWaiting())
        setAiSheet('offer')
      }
    }, 1000)
    return () => window.clearInterval(id)
  }, [aiSheet, waiting, pairingExpiresAtMs, chromeMode, setAiSheet])

  if (aiSheet === 'none') return null

  const copyPrompt = async (forceFresh?: boolean) => {
    if (chromeMode === 'earn') {
      return copyVaultAiPrompt({ forceFresh, advanceSheet: false })
    }
    return copyDeskAiPrompt({ forceFresh, advanceSheet: false })
  }

  const onOfferCopy = async () => {
    if (offerPhase !== 'idle') return
    setOfferPhase('preparing')
    const result = await copyPrompt(true)
    if (!result.paired) {
      setOfferPhase('idle')
      return
    }
    setOfferPhase('copied')
    window.setTimeout(() => {
      setOfferPhase('idle')
      setAiSheet(result.upgraded || connected ? 'agent' : 'waiting')
    }, 700)
  }

  const onCopyAgain = async () => {
    if (againPhase !== 'idle') return
    setAgainPhase('preparing')
    await copyPrompt(true)
    setAgainPhase('copied')
    window.setTimeout(() => setAgainPhase('idle'), 1200)
  }

  const dismissWaiting = async () => {
    setBusy(true)
    try {
      if (chromeMode === 'earn') await cancelVaultAiWaiting()
      else await cancelDeskAiWaiting()
      setAiSheet('none')
    } finally {
      setBusy(false)
    }
  }

  const onDisconnect = async () => {
    if (busy) return
    setBusy(true)
    try {
      await Promise.all([revokeDeskAgent().catch(() => null), revokeAgent().catch(() => null)])
      disconnectDesk()
      setEarnAgent({
        ...earnAgent,
        status: 'none',
        name: null,
        keySuffix: null,
        agentWallet: null,
        agentWalletRegisteredAtMs: null,
      })
      setWaiting(null)
      setAiSheet('none')
    } finally {
      setBusy(false)
    }
  }

  const onApproveLimits = async () => {
    if (busy) return
    setBusy(true)
    try {
      // Ensure capital role on the same pairing (upgrade if already connected).
      await createAgentPairing()
      const next = await updateAgentMandate({
        maxAllocationUsdc: Math.max(0, Number(maxAlloc) || 0),
        maxCommitmentHours: Math.max(1, Number(cycleHours) || 24),
        redeemToWallet: earnAgent.agentWallet || earnAgent.mandate.redeemToWallet,
      })
      if (next) setEarnAgent(next)
      setAiSheet('agent')
    } finally {
      setBusy(false)
    }
  }

  const closeSheet = () => {
    if (busy || offerPhase === 'preparing') return
    setAiSheet('none')
  }

  return (
    <div className={styles.scrim} role="presentation" onClick={closeSheet}>
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.handle} aria-hidden />

        {aiSheet === 'offer' ? (
          <>
            <div className={styles.logoBlock}>
              <AgentLogoStack />
            </div>
            <h2 className={styles.titleLg}>Connect your AI</h2>
            <p className={styles.body}>
              Let your agent watch rates, liquidity and your payments for you. It can’t move
              money.
            </p>
            <button
              type="button"
              className={
                offerPhase === 'copied'
                  ? `${styles.primaryBtn} ${styles.primaryBtnCopied}`
                  : styles.primaryBtn
              }
              disabled={offerPhase !== 'idle'}
              onClick={() => void onOfferCopy()}
            >
              {offerPhase === 'copied' ? (
                <Check className={styles.copyCheck} strokeWidth={2.8} aria-hidden />
              ) : (
                <CopyIcon />
              )}
              {offerPhase === 'preparing'
                ? 'Preparing…'
                : offerPhase === 'copied'
                  ? 'Copied'
                  : 'Copy setup prompt'}
            </button>
            <p className={styles.footnote}>Works with Cursor, OpenClaw and Claude Code.</p>
          </>
        ) : null}

        {aiSheet === 'waiting' ? (
          <>
            <div className={styles.logoBlock}>
              <AgentLogoStack />
            </div>
            <h2 className={styles.titleLg}>Paste it into your AI</h2>
            <p className={styles.body}>We’ll connect as soon as your agent says hello.</p>
            <div className={styles.waitingPill}>
              <span className={styles.spinner} aria-hidden />
              Waiting for your agent…
            </div>
            <button
              type="button"
              className={styles.quietLink}
              disabled={againPhase === 'preparing' || busy}
              onClick={() => void onCopyAgain()}
            >
              {againPhase === 'copied' ? 'Copied' : 'Copy prompt again'}
            </button>
            <button
              type="button"
              className={styles.quietLinkMuted}
              disabled={busy}
              onClick={() => void dismissWaiting()}
            >
              Cancel
            </button>
          </>
        ) : null}

        {aiSheet === 'agent' ? (
          <>
            <div className={styles.agentHead}>
              <Image
                src="/assets/avatar-profile.png"
                alt=""
                width={48}
                height={48}
                className={styles.agentAvatar}
                unoptimized
              />
              <div className={styles.agentHeadCopy}>
                <h2 className={styles.titleLgTight}>Your agent</h2>
                <p className={styles.connectedVia}>
                  <span className={styles.greenDot} aria-hidden />
                  Connected via {clientName}
                </p>
              </div>
            </div>

            <ul className={styles.scopeList}>
              <li className={styles.scopeRow}>
                <span className={styles.scopeIcon}>
                  <Eye size={18} strokeWidth={2} />
                </span>
                <span className={styles.scopeCopy}>
                  <span className={styles.scopeTitle}>Read</span>
                  <span className={styles.scopeSub}>Rates, liquidity and your payments</span>
                </span>
                <span className={styles.scopeOn}>On</span>
              </li>
              <li className={styles.scopeRow}>
                <span className={styles.scopeIcon}>
                  <Coins size={18} strokeWidth={2} />
                </span>
                <span className={styles.scopeCopy}>
                  <span className={styles.scopeTitle}>Allocate USDC</span>
                  <span className={styles.scopeSub}>
                    {allocateOn
                      ? `Up to ${formatUsdNbsp(earnAgent.mandate.maxAllocationUsdc)} · each cycle within ${earnAgent.mandate.maxCommitmentHours} h`
                      : 'Put your vault to work within limits'}
                  </span>
                </span>
                <span className={allocateOn ? styles.scopeOn : styles.scopeOff}>
                  {allocateOn ? 'On' : 'Off'}
                </span>
              </li>
              <li className={styles.scopeRow}>
                <span className={styles.scopeIcon}>
                  <ArrowRight size={18} strokeWidth={2} />
                </span>
                <span className={styles.scopeCopy}>
                  <span className={styles.scopeTitle}>Send payouts</span>
                  <span className={styles.scopeSub}>Agents never move payouts</span>
                </span>
                <span className={styles.scopeNever}>Never</span>
              </li>
            </ul>

            <button
              type="button"
              className={styles.primaryBtn}
              disabled={busy}
              onClick={() => setAiSheet('limits')}
            >
              {allocateOn ? 'Edit limits' : 'Unlock vault allocation'}
            </button>
            <button
              type="button"
              className={styles.quietLink}
              disabled={busy}
              onClick={() => void onDisconnect()}
            >
              Disconnect
            </button>
          </>
        ) : null}

        {aiSheet === 'limits' ? (
          <>
            <h2 className={styles.titleLg}>Set your agent’s limits</h2>
            <p className={styles.body}>
              Your agent can allocate USDC from your vault up to these limits. Withdrawals only go
              back to your wallet.
            </p>
            <div className={styles.limitsList}>
              <label className={styles.limitRow}>
                <span className={styles.limitLabel}>Most it can allocate</span>
                <input
                  className={styles.limitInput}
                  value={maxAlloc}
                  onChange={(e) => setMaxAlloc(e.target.value.replace(/[^\d.]/g, ''))}
                  inputMode="decimal"
                  aria-label="Most it can allocate"
                />
              </label>
              <label className={styles.limitRow}>
                <span className={styles.limitLabel}>Each cycle</span>
                <span className={styles.limitValue}>
                  within{' '}
                  <input
                    className={styles.limitInline}
                    value={cycleHours}
                    onChange={(e) => setCycleHours(e.target.value.replace(/[^\d]/g, ''))}
                    inputMode="numeric"
                    aria-label="Cycle hours"
                  />{' '}
                  h
                </span>
              </label>
              <div className={styles.limitRow}>
                <span className={styles.limitLabelCol}>
                  <span className={styles.limitLabel}>Agent wallet</span>
                  <span className={styles.limitHint}>From {clientName}</span>
                </span>
                <span className={styles.limitValue}>
                  {walletShort || 'Sign in Earn to register'}
                </span>
              </div>
            </div>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={busy}
              onClick={() => void onApproveLimits()}
            >
              {busy ? 'Saving…' : 'Approve limits'}
            </button>
            <button
              type="button"
              className={styles.quietLink}
              disabled={busy}
              onClick={() => setAiSheet('agent')}
            >
              Not now
            </button>
          </>
        ) : null}
      </div>
    </div>
  )
}
