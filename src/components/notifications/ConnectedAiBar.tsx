'use client'

import { useEffect, useState } from 'react'
import { useRoutingAiStore } from '@/store/routingAi'
import { cancelDeskAiWaiting, copyDeskAiPrompt } from '@/lib/desk/copyDeskAiPrompt'
import { AgentLogoStack, ConnectedAiTile } from './AgentLogoStack'
import styles from './ConnectedAiBar.module.css'

function formatCountdown(msLeft: number): string {
  const total = Math.max(0, Math.ceil(msLeft / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/**
 * Desk AI pin under header buttons.
 * States: not connected / waiting / connected. Show-hide rules live in NotificationsList.
 */
export function ConnectedAiBar() {
  const aiState = useRoutingAiStore((s) => s.aiState)
  const setYourAiOpen = useRoutingAiStore((s) => s.setYourAiOpen)
  const meta = useRoutingAiStore((s) => s.agentMeta)
  const pairingExpiresAtMs = useRoutingAiStore((s) => s.pairingExpiresAtMs)
  const [busy, setBusy] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (aiState !== 'waiting') return
    const id = window.setInterval(() => setNowMs(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [aiState])

  useEffect(() => {
    if (aiState !== 'waiting' || pairingExpiresAtMs == null) return
    if (nowMs < pairingExpiresAtMs) return
    void cancelDeskAiWaiting()
  }, [aiState, pairingExpiresAtMs, nowMs])

  const handleCopyPrompt = async () => {
    if (busy) return
    setBusy(true)
    try {
      await copyDeskAiPrompt({ forceFresh: false, advanceSheet: true })
    } finally {
      setBusy(false)
    }
  }

  if (aiState === 'connected') {
    const paused = meta.status === 'paused'
    return (
      <button
        type="button"
        className={styles.bar}
        onClick={() => setYourAiOpen(true)}
        aria-label="Your AI"
      >
        <ConnectedAiTile kind={meta.clientKind} size={28} />
        <span className={styles.label}>{paused ? 'AI paused' : 'AI connected'}</span>
        <span
          className={paused ? `${styles.dot} ${styles.dotPaused}` : styles.dot}
          aria-hidden
        />
        <span className={styles.chevron} aria-hidden>
          ›
        </span>
      </button>
    )
  }

  if (aiState === 'waiting') {
    const left = pairingExpiresAtMs != null ? pairingExpiresAtMs - nowMs : 0
    return (
      <button
        type="button"
        className={styles.bar}
        onClick={() => void handleCopyPrompt()}
        disabled={busy}
        aria-label="Waiting for your AI — tap to copy prompt again"
      >
        <AgentLogoStack size="sm" variant="desk" />
        <span className={styles.label}>
          Waiting for your AI…{' '}
          <span className={styles.countdown}>{formatCountdown(left)}</span>
        </span>
        <span className={styles.chevron} aria-hidden>
          ›
        </span>
      </button>
    )
  }

  // offered (not connected)
  return (
    <button
      type="button"
      className={styles.bar}
      onClick={() => void handleCopyPrompt()}
      disabled={busy}
      aria-label="AI not connected — tap to copy prompt"
    >
      <AgentLogoStack size="sm" variant="desk" />
      <span className={styles.label}>AI not connected</span>
      <span className={styles.connectCta}>{busy ? '…' : 'Connect ›'}</span>
    </button>
  )
}
