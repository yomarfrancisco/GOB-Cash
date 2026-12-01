'use client'

import { useEffect, useState } from 'react'
import { useRoutingAiStore } from '@/store/routingAi'
import { copyDeskAiPrompt } from '@/lib/desk/copyDeskAiPrompt'
import { AgentLogoStack } from './AgentLogoStack'
import styles from './AiConnectSheet.module.css'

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
  const setAiState = useRoutingAiStore((s) => s.setAiState)
  const pairingExpiresAtMs = useRoutingAiStore((s) => s.pairingExpiresAtMs)
  const setPairingExpiresAtMs = useRoutingAiStore((s) => s.setPairingExpiresAtMs)
  const [busy, setBusy] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (aiState === 'connected' && aiSheet !== 'none') {
      setAiSheet('none')
    }
  }, [aiState, aiSheet, setAiSheet])

  useEffect(() => {
    if (aiSheet !== 'waiting' && aiState !== 'waiting') return
    const id = window.setInterval(() => setNowMs(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [aiSheet, aiState])

  useEffect(() => {
    if (aiState !== 'waiting' || pairingExpiresAtMs == null) return
    if (nowMs < pairingExpiresAtMs) return
    setAiState('offered')
    setPairingExpiresAtMs(null)
    setAiSheet('none')
  }, [
    aiState,
    pairingExpiresAtMs,
    nowMs,
    setAiState,
    setPairingExpiresAtMs,
    setAiSheet,
  ])

  if (aiSheet === 'none') return null

  const onCopy = async (forceFresh?: boolean) => {
    if (busy) return
    setBusy(true)
    await copyDeskAiPrompt({ forceFresh })
    setBusy(false)
  }

  return (
    <div
      className={styles.scrim}
      role="presentation"
      onClick={() => setAiSheet('none')}
    >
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
              <h2 className={styles.title}>Let your AI run your desk and vault.</h2>
            </div>
            <p className={styles.body}>
              Paste the prompt into Claude, Cursor, ChatGPT or OpenClaw. It can see your payments,
              split payouts and hold or earn. It can&apos;t pay in.
            </p>
            <button
              type="button"
              className={styles.copyBtn}
              disabled={busy}
              onClick={() => void onCopy(true)}
            >
              <CopyIcon />
              {busy ? 'Preparing…' : 'Copy prompt'}
            </button>
          </>
        ) : (
          <>
            <h2 className={styles.waitingTitle}>
              <span className={styles.pulse} aria-hidden />
              Waiting for your AI…
            </h2>
            <p className={styles.body}>
              Prompt copied. Paste it into your AI. This closes on its own when it connects.
            </p>
            <hr className={styles.divider} />
            <div className={styles.footer}>
              <span className={styles.expires}>
                Code expires in{' '}
                {formatCountdown(
                  pairingExpiresAtMs != null ? pairingExpiresAtMs - nowMs : 0
                )}
              </span>
              <button
                type="button"
                className={styles.copyAgain}
                disabled={busy}
                onClick={() => void onCopy(false)}
              >
                Copy again
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
