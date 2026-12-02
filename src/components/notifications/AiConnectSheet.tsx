'use client'

import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { useRoutingAiStore } from '@/store/routingAi'
import { cancelDeskAiWaiting, copyDeskAiPrompt } from '@/lib/desk/copyDeskAiPrompt'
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

/** Part 25 offer + waiting sheets above the FAB. */
export function AiConnectSheet() {
  const aiSheet = useRoutingAiStore((s) => s.aiSheet)
  const setAiSheet = useRoutingAiStore((s) => s.setAiSheet)
  const aiState = useRoutingAiStore((s) => s.aiState)
  const pairingExpiresAtMs = useRoutingAiStore((s) => s.pairingExpiresAtMs)
  const [offerPhase, setOfferPhase] = useState<CopyPhase>('idle')
  const [againPhase, setAgainPhase] = useState<CopyPhase>('idle')
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => {
    if (aiState === 'connected' && aiSheet !== 'none') {
      setAiSheet('none')
    }
  }, [aiState, aiSheet, setAiSheet])

  useEffect(() => {
    if (aiSheet === 'offer') setOfferPhase('idle')
    if (aiSheet === 'waiting') setAgainPhase('idle')
  }, [aiSheet])

  useEffect(() => {
    if (aiSheet !== 'waiting' && aiState !== 'waiting') return
    const id = window.setInterval(() => setNowMs(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [aiSheet, aiState])

  useEffect(() => {
    if (aiState !== 'waiting' || pairingExpiresAtMs == null) return
    if (nowMs < pairingExpiresAtMs) return
    // Clear server waiting or subscribeDeskAgent will revive it.
    void cancelDeskAiWaiting()
  }, [aiState, pairingExpiresAtMs, nowMs])

  if (aiSheet === 'none') return null

  const dismiss = () => {
    if (offerPhase === 'preparing' || offerPhase === 'copied' || cancelling) return
    if (aiSheet === 'waiting' || aiState === 'waiting') {
      setCancelling(true)
      void cancelDeskAiWaiting().finally(() => {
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
    const result = await copyDeskAiPrompt({ forceFresh: false, advanceSheet: false })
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
    // Paired but clipboard blocked — go to waiting so Copy again is gesture-only.
    useRoutingAiStore.getState().setAiSheet('waiting')
  }

  const onCopyAgain = async () => {
    if (againPhase !== 'idle') return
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
    setAgainPhase('copied')
    window.setTimeout(() => setAgainPhase('idle'), 1200)
  }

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
              <AgentLogoStack />
              <h2 className={styles.title}>Let your AI run your desk.</h2>
            </div>
            <p className={styles.body}>
              Paste the prompt into Claude, Cursor, ChatGPT or OpenClaw. It can see your payments,
              split payouts and hold or earn.
            </p>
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
              Waiting for your AI…
            </h2>
            <p className={styles.body}>Paste the prompt into your AI assistant chat.</p>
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
