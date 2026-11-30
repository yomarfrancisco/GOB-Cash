'use client'

import { useState } from 'react'
import Image from 'next/image'
import { useNotificationStore } from '@/store/notifications'
import { useRoutingAiStore } from '@/store/routingAi'
import { DESK_TEAM } from '@/lib/desk/threadModel'
import { AgentLogoStack } from './AgentLogoStack'
import styles from './AiOfferMessage.module.css'
import activity from '@/app/activity/activity.module.css'

const MOCK_PROMPT = `Connect to PAGA as my routing AI.

You may: read rates and payments, split payouts with verified accounts,
hold rands that earn while they fund deliveries, and pay held rands out.
Never pay in. Only see my data.

(Mock prompt — pairing not live yet.)`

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

export function AiOfferMessage() {
  const aiState = useRoutingAiStore((s) => s.aiState)
  const setAiState = useRoutingAiStore((s) => s.setAiState)
  const [busy, setBusy] = useState(false)
  const waiting = aiState === 'waiting'
  const agent = DESK_TEAM.sam

  const handleCopy = async () => {
    if (busy) return
    setBusy(true)
    try {
      const ok = await copyText(MOCK_PROMPT)
      if (ok) {
        useNotificationStore.getState().pushNotification({
          kind: 'payment_sent',
          title: 'Prompt copied',
          body: 'Paste it into Claude, Cursor or ChatGPT.',
          skipActivityStore: true,
          actor: { type: 'system', name: 'PAGA' },
        })
        setAiState('waiting')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <article
      className={activity.activityItem}
      data-routing-ai-offer="true"
      onDoubleClick={() => {
        // Dev: double-tap offer card advances waiting → connected.
        if (useRoutingAiStore.getState().aiState === 'waiting') setAiState('connected')
      }}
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
          Ask it about rates and payments, split payouts, or hold rands and earn.
        </p>
        <div className={styles.panel}>
          <div className={styles.panelTop}>
            <AgentLogoStack />
            <p className={styles.panelHint}>Paste the prompt into Claude, Cursor or ChatGPT.</p>
          </div>
          {waiting ? (
            <div className={styles.waitingRow}>
              <span className={styles.waitingLabel}>Waiting for your AI…</span>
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
              Copy prompt
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
