'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useRoutingAiStore } from '@/store/routingAi'
import { DESK_TEAM } from '@/lib/desk/threadModel'
import { displayAiClientName } from '@/lib/desk/aiClientKind'
import { copyDeskAiPrompt, prefetchDeskAiPairing } from '@/lib/desk/copyDeskAiPrompt'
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

function formatCountdown(msLeft: number): string {
  const total = Math.max(0, Math.ceil(msLeft / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** One-time desk feed offer after first payout (Part 24/25). */
export function AiOfferMessage() {
  const aiState = useRoutingAiStore((s) => s.aiState)
  const meta = useRoutingAiStore((s) => s.agentMeta)
  const pairingExpiresAtMs = useRoutingAiStore((s) => s.pairingExpiresAtMs)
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
    if (connected || waiting) return
    void prefetchDeskAiPairing()
  }, [connected, waiting])

  const handleCopy = async () => {
    if (busy || connected) return
    setBusy(true)
    // Prefer prefetched code so clipboard runs in the tap gesture.
    await copyDeskAiPrompt({ forceFresh: false })
    setBusy(false)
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
            <AgentLogoStack withOpenClaw />
            {connected ? (
              <p className={styles.panelHint}>Connected to {connectedName}</p>
            ) : (
              <p className={styles.panelHint}>
                Paste the prompt into Claude, Cursor, ChatGPT or OpenClaw.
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
