'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useNotificationStore } from '@/store/notifications'
import { useRoutingAiStore } from '@/store/routingAi'
import { DESK_TEAM } from '@/lib/desk/threadModel'
import { createDeskAgentPairing } from '@/lib/desk/routingAgentClient'
import { DESK_ROUTING_AI_ENABLED } from '@/config/featureFlags'
import { displayAiClientName } from '@/lib/desk/aiClientKind'
import { AgentLogoStack } from './AgentLogoStack'
import styles from './AiOfferMessage.module.css'
import activity from '@/app/activity/activity.module.css'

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

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

function formatCountdown(msLeft: number): string {
  const total = Math.max(0, Math.ceil(msLeft / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function AiOfferMessage() {
  const aiState = useRoutingAiStore((s) => s.aiState)
  const setAiState = useRoutingAiStore((s) => s.setAiState)
  const meta = useRoutingAiStore((s) => s.agentMeta)
  const lastPrompt = useRoutingAiStore((s) => s.lastPrompt)
  const setLastPrompt = useRoutingAiStore((s) => s.setLastPrompt)
  const pairingExpiresAtMs = useRoutingAiStore((s) => s.pairingExpiresAtMs)
  const setPairingExpiresAtMs = useRoutingAiStore((s) => s.setPairingExpiresAtMs)
  const setOfferInView = useRoutingAiStore((s) => s.setOfferInView)
  const rootRef = useRef<HTMLElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const waiting = aiState === 'waiting'
  const connected = aiState === 'connected'
  const agent = DESK_TEAM.sam

  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setOfferInView(false)
      return
    }
    const obs = new IntersectionObserver(
      ([entry]) => {
        setOfferInView(Boolean(entry?.isIntersecting))
      },
      { root: null, threshold: 0.15 }
    )
    obs.observe(el)
    return () => {
      obs.disconnect()
      setOfferInView(false)
    }
  }, [setOfferInView])

  useEffect(() => {
    if (!waiting) return
    const id = window.setInterval(() => setNowMs(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [waiting])

  useEffect(() => {
    if (!waiting || pairingExpiresAtMs == null) return
    if (nowMs < pairingExpiresAtMs) return
    setAiState('offered')
    setPairingExpiresAtMs(null)
  }, [waiting, pairingExpiresAtMs, nowMs, setAiState, setPairingExpiresAtMs])

  const handleCopy = async () => {
    if (busy || connected) return
    setBusy(true)
    try {
      let prompt = lastPrompt
      const needFresh =
        DESK_ROUTING_AI_ENABLED &&
        (!waiting ||
          !prompt ||
          (pairingExpiresAtMs != null && pairingExpiresAtMs - Date.now() < 30_000))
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

  const connectedName = displayAiClientName(meta.clientKind, meta.name)

  return (
    <article
      ref={rootRef}
      className={activity.activityItem}
      data-routing-ai-offer="true"
    >
      <div className={activity.activityAvatar}>
        <Image
          src={agent.avatar}
          alt={agent.name}
          width={44}
          height={44}
          className={activity.avatarImg}
          unoptimized
        />
      </div>
      <div className={activity.activityContent}>
        <div className={activity.msgHeaderText}>
          <div className={activity.activitySpeaker}>{agent.name}</div>
          <div className={activity.activityHeader}>
            <div className={activity.activityTitle}>Let your AI run this from now on.</div>
            <div className={activity.activityTime}>now</div>
          </div>
        </div>
        <p className={activity.activityBody}>
          Ask it about rates and payments, or split payouts to your verified accounts.
        </p>
        <div className={styles.panel}>
          <div className={styles.panelTop}>
            <AgentLogoStack />
            {connected ? (
              <p className={styles.panelHint}>Connected to {connectedName}</p>
            ) : (
              <p className={styles.panelHint}>
                Paste into ChatGPT (MCP), Claude or Cursor.
              </p>
            )}
            {connected ? <span className={styles.connectedPill}>Connected</span> : null}
          </div>
          {connected ? null : waiting ? (
            <div className={styles.waitingRow}>
              <span className={styles.waitingLabel}>
                Waiting for your AI…
                {pairingExpiresAtMs != null ? (
                  <span className={styles.waitingCountdown}>
                    {' '}
                    {formatCountdown(pairingExpiresAtMs - nowMs)}
                  </span>
                ) : null}
              </span>
              <span className={styles.pulseDot} aria-hidden />
              <button
                type="button"
                className={styles.copyAgain}
                disabled={busy}
                onClick={() => void handleCopy()}
              >
                Copy again
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={styles.copyButton}
              disabled={busy}
              onClick={() => void handleCopy()}
            >
              <CopyIcon />
              {busy ? 'Preparing…' : 'Copy prompt'}
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
