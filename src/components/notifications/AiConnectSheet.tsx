'use client'

import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { useDeskChromeStore } from '@/store/deskChrome'
import { useRoutingAiStore } from '@/store/routingAi'
import { useEarnAgentStore } from '@/store/earnAgent'
import { cancelDeskAiWaiting, copyDeskAiPrompt } from '@/lib/desk/copyDeskAiPrompt'
import { cancelVaultAiWaiting, copyVaultAiPrompt } from '@/lib/vault/copyVaultAiPrompt'
import { AgentLogoStack } from './AgentLogoStack'
import styles from './AiConnectSheet.module.css'

type CopyPhase = 'idle' | 'preparing' | 'copied'

function formatCountdown(msLeft: number): string {
  const total = Math.max(0, Math.ceil(msLeft / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function CopyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="8" y="8" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M6 16V6.8A1.8 1.8 0 0 1 7.8 5H16"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** Part 28 — desk vs vault offer + waiting sheets above the FAB. */
export function AiConnectSheet() {
  const chromeMode = useDeskChromeStore((s) => s.mode)
  const isVault = chromeMode === 'earn'
  const aiSheet = useRoutingAiStore((s) => s.aiSheet)
  const setAiSheet = useRoutingAiStore((s) => s.setAiSheet)
  const deskAiState = useRoutingAiStore((s) => s.aiState)
  const deskExpiresAtMs = useRoutingAiStore((s) => s.pairingExpiresAtMs)
  const earnAgent = useEarnAgentStore((s) => s.agent)
  const waitingPrompt = useEarnAgentStore((s) => s.waitingPrompt)
  const [offerPhase, setOfferPhase] = useState<CopyPhase>('idle')
  const [againPhase, setAgainPhase] = useState<CopyPhase>('idle')
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [cancelling, setCancelling] = useState(false)

  const vaultWaiting = earnAgent.status === 'waiting' || Boolean(waitingPrompt)
  const vaultExpiresAtMs = earnAgent.pairingExpiresAtMs
  const waitingActive = isVault
    ? vaultWaiting
    : deskAiState === 'waiting'
  const pairingExpiresAtMs = isVault ? vaultExpiresAtMs : deskExpiresAtMs

  useEffect(() => {
    if (!isVault && deskAiState === 'connected' && aiSheet !== 'none') {
      setAiSheet('none')
    }
  }, [isVault, deskAiState, aiSheet, setAiSheet])

  useEffect(() => {
    if (
      isVault &&
      (earnAgent.status === 'active' || earnAgent.status === 'paused') &&
      aiSheet !== 'none'
    ) {
      setAiSheet('none')
    }
  }, [isVault, earnAgent.status, aiSheet, setAiSheet])

  useEffect(() => {
    if (aiSheet === 'offer') setOfferPhase('idle')
    if (aiSheet === 'waiting') setAgainPhase('idle')
  }, [aiSheet])

  useEffect(() => {
    if (aiSheet !== 'waiting' && !waitingActive) return
    const id = window.setInterval(() => setNowMs(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [aiSheet, waitingActive])

  useEffect(() => {
    if (!waitingActive || pairingExpiresAtMs == null) return
    if (nowMs < pairingExpiresAtMs) return
    if (isVault) void cancelVaultAiWaiting()
    else void cancelDeskAiWaiting()
  }, [waitingActive, pairingExpiresAtMs, nowMs, isVault])

  if (aiSheet === 'none') return null

  const dismiss = () => {
    if (offerPhase === 'preparing' || offerPhase === 'copied' || cancelling) return
    if (aiSheet === 'waiting' || waitingActive) {
      setCancelling(true)
      const cancel = isVault ? cancelVaultAiWaiting() : cancelDeskAiWaiting()
      void cancel.finally(() => {
        setCancelling(false)
        setAiSheet('none')
      })
      return
    }
    setAiSheet('none')
  }

  const onOfferCopy = async () => {
    if (offerPhase !== 'idle') return
    setOfferPhase('preparing')
    const result = isVault
      ? await copyVaultAiPrompt({ forceFresh: false, advanceSheet: false })
      : await copyDeskAiPrompt({ forceFresh: false, advanceSheet: false })
    if (!result.paired) {
      setOfferPhase('idle')
      return
    }
    if (result.copied) {
      setOfferPhase('copied')
      window.setTimeout(() => {
        useRoutingAiStore.getState().setAiSheet('waiting')
      }, 700)
      return
    }
    useRoutingAiStore.getState().setAiSheet('waiting')
  }

  const onCopyAgain = async () => {
    if (againPhase !== 'idle') return
    if (isVault) {
      const earn = useEarnAgentStore.getState()
      const needsPrepare =
        !earn.waitingPrompt ||
        earn.agent.pairingExpiresAtMs == null ||
        earn.agent.pairingExpiresAtMs - Date.now() < 30_000
      if (needsPrepare) setAgainPhase('preparing')
      const result = await copyVaultAiPrompt({ forceFresh: false, advanceSheet: true })
      if (!result.copied) {
        setAgainPhase('idle')
        return
      }
    } else {
      const store = useRoutingAiStore.getState()
      const needsPrepare =
        !store.lastPrompt ||
        store.pairingExpiresAtMs == null ||
        store.pairingExpiresAtMs - Date.now() < 30_000
      if (needsPrepare) setAgainPhase('preparing')
      const result = await copyDeskAiPrompt({ forceFresh: false, advanceSheet: true })
      if (!result.copied) {
        setAgainPhase('idle')
        return
      }
    }
    setAgainPhase('copied')
    window.setTimeout(() => setAgainPhase('idle'), 1200)
  }

  const title = isVault ? 'Let an agent manage your vault.' : 'Ask your AI about your desk.'
  const body = isVault
    ? 'Paste into Cursor, OpenClaw or Claude. It checks capacity and your position, deposits within your limits, and withdraws to its own wallet only. Same MCP as routing — upgrades your existing pairing.'
    : 'Paste into Cursor, OpenClaw or Claude. It can see your rates and payments. Same MCP unlocks vault tools once your wallet and mandate are ready.'

  return (
    <div className={styles.scrim} role="presentation" onClick={dismiss}>
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        {aiSheet === 'offer' ? (
          <>
            <div className={styles.header}>
              <AgentLogoStack variant={isVault ? 'vault' : 'desk'} />
              <h2 className={styles.title}>{title}</h2>
            </div>
            <p className={styles.body}>{body}</p>
            <button
              type="button"
              className={
                offerPhase === 'copied'
                  ? `${styles.copyBtn} ${styles.copyBtnCopied}`
                  : styles.copyBtn
              }
              disabled={offerPhase !== 'idle'}
              onClick={() => void onOfferCopy()}
              aria-live="polite"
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
                  : 'Copy prompt'}
            </button>
          </>
        ) : (
          <>
            <h2 className={styles.waitingTitle}>
              <span className={styles.pulse} aria-hidden />
              {isVault ? 'Waiting for your agent…' : 'Waiting for your AI…'}
            </h2>
            <p className={styles.body}>
              {isVault
                ? 'Paste the prompt into Cursor, OpenClaw or Claude.'
                : 'Paste the prompt into Cursor, OpenClaw or Claude.'}
            </p>
            <hr className={styles.divider} />
            <div className={styles.footer}>
              <span className={styles.expires}>
                Code expires in{' '}
                {formatCountdown(
                  pairingExpiresAtMs != null ? pairingExpiresAtMs - nowMs : 0
                )}
              </span>
              <div className={styles.footerActions}>
                <button
                  type="button"
                  className={styles.cancelWaiting}
                  disabled={cancelling || againPhase === 'preparing'}
                  onClick={() => void dismiss()}
                >
                  {cancelling ? 'Cancelling…' : 'Cancel'}
                </button>
                <button
                  type="button"
                  className={styles.copyAgain}
                  disabled={againPhase !== 'idle' || cancelling}
                  onClick={() => void onCopyAgain()}
                  aria-live="polite"
                >
                  {againPhase === 'preparing'
                    ? 'Preparing…'
                    : againPhase === 'copied'
                      ? 'Copied'
                      : 'Copy again'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
