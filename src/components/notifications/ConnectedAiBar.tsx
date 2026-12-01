'use client'

import { useEffect, useState } from 'react'
import { useNotificationStore } from '@/store/notifications'
import { useRoutingAiStore } from '@/store/routingAi'
import { createDeskAgentPairing } from '@/lib/desk/routingAgentClient'
import { DESK_ROUTING_AI_ENABLED } from '@/config/featureFlags'
import { AgentLogoStack, ConnectedAiTile } from './AgentLogoStack'
import styles from './ConnectedAiBar.module.css'

function formatCountdown(msLeft: number): string {
  const total = Math.max(0, Math.ceil(msLeft / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

/**
 * Desk AI pin under header buttons.
 * States: not connected / waiting / connected. Show-hide rules live in NotificationsList.
 */
export function ConnectedAiBar() {
  const aiState = useRoutingAiStore((s) => s.aiState)
  const setAiState = useRoutingAiStore((s) => s.setAiState)
  const setYourAiOpen = useRoutingAiStore((s) => s.setYourAiOpen)
  const meta = useRoutingAiStore((s) => s.agentMeta)
  const pairingExpiresAtMs = useRoutingAiStore((s) => s.pairingExpiresAtMs)
  const setPairingExpiresAtMs = useRoutingAiStore((s) => s.setPairingExpiresAtMs)
  const lastPrompt = useRoutingAiStore((s) => s.lastPrompt)
  const setLastPrompt = useRoutingAiStore((s) => s.setLastPrompt)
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
    setAiState('offered')
    setPairingExpiresAtMs(null)
  }, [aiState, pairingExpiresAtMs, nowMs, setAiState, setPairingExpiresAtMs])

  const handleCopyPrompt = async () => {
    if (busy) return
    setBusy(true)
    try {
      let prompt = lastPrompt
      // Fresh code when not waiting, or when waiting but no prompt cached / nearly expired.
      const needFresh =
        DESK_ROUTING_AI_ENABLED &&
        (aiState !== 'waiting' || !prompt || (pairingExpiresAtMs != null && pairingExpiresAtMs - Date.now() < 30_000))
      if (needFresh) {
        const res = await createDeskAgentPairing()
        prompt = res.prompt
        setLastPrompt(res.prompt)
        setPairingExpiresAtMs(Number(res.expiresAtMs) || Date.now() + 15 * 60 * 1000)
      } else if (!prompt) {
        prompt =
          'Desk routing AI is temporarily disabled. Set NEXT_PUBLIC_DESK_ROUTING_AI=1 to enable.'
      }
      const ok = await copyText(prompt || '')
      if (ok) {
        useNotificationStore.getState().pushNotification({
          kind: 'payment_sent',
          title: 'Prompt copied',
          body: 'Use www.mozpaga.xyz only. Claude: Connectors → MCP /api/desk/mcp. ChatGPT web: Plugins +. Avoid cloudfunctions.net.',
          skipActivityStore: true,
          actor: { type: 'system', name: 'PAGA' },
        })
        setAiState('waiting')
      }
    } catch (err: unknown) {
      useNotificationStore.getState().pushNotification({
        kind: 'payment_sent',
        title: 'Could not start pairing',
        body: err instanceof Error ? err.message : 'Try again',
        skipActivityStore: true,
        actor: { type: 'system', name: 'PAGA' },
      })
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
        <AgentLogoStack size="sm" />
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
      <AgentLogoStack size="sm" />
      <span className={styles.label}>AI not connected</span>
      <span className={styles.connectCta}>{busy ? '…' : 'Connect ›'}</span>
    </button>
  )
}
