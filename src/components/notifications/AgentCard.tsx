'use client'

import Image from 'next/image'
import { useEffect, useMemo, useState } from 'react'
import { useNotificationStore } from '@/store/notifications'
import { useEarnAgentStore } from '@/store/earnAgent'
import { createAgentPairing } from '@/lib/vault/earnAgentClient'
import styles from './AgentCard.module.css'

function AgentLogoStack() {
  return (
    <span className={styles.logoStack} aria-label="Works with Claude, Cursor and ChatGPT">
      <span className={styles.logoTile} style={{ zIndex: 1 }}>
        <Image
          src="/assets/agents/claude.png"
          alt=""
          width={34}
          height={34}
          className={styles.logoImg}
          unoptimized
        />
      </span>
      <span className={`${styles.logoTile} ${styles.logoOverlap}`} style={{ zIndex: 2 }}>
        <Image
          src="/assets/agents/cursor.png"
          alt=""
          width={34}
          height={34}
          className={styles.logoImg}
          unoptimized
        />
      </span>
      <span
        className={`${styles.logoTile} ${styles.logoOverlap} ${styles.logoChatgpt}`}
        style={{ zIndex: 3 }}
      >
        <Image
          src="/assets/agents/chatgpt.png"
          alt=""
          width={34}
          height={34}
          className={styles.logoChatgptImg}
          unoptimized
        />
      </span>
    </span>
  )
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

function formatCountdown(msLeft: number): string {
  const total = Math.max(0, Math.ceil(msLeft / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function formatLastAction(text: string | null, atMs: number | null): string | null {
  if (!text) return null
  if (text === 'paired') return 'paired'
  if (!atMs) return text
  const d = new Date(atMs)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  // Prefer server-provided lastActionText; append time if it looks like a verb phrase without clock.
  if (/\d{1,2}:\d{2}/.test(text)) return text
  return `${text} at ${hh}:${mm}`
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

function toastCopied() {
  useNotificationStore.getState().pushNotification({
    kind: 'payment_sent',
    title: 'Prompt copied',
    body: 'Paste it into Claude, Cursor or ChatGPT.',
    skipActivityStore: true,
    actor: { type: 'system', name: 'PAGA' },
  })
}

export function AgentCard({ onManage }: { onManage: () => void }) {
  const agent = useEarnAgentStore((s) => s.agent)
  const waitingPrompt = useEarnAgentStore((s) => s.waitingPrompt)
  const setWaiting = useEarnAgentStore((s) => s.setWaiting)
  const setAgent = useEarnAgentStore((s) => s.setAgent)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const expiresAtMs = agent.pairingExpiresAtMs
  const isWaiting =
    agent.status === 'waiting' || (Boolean(waitingPrompt) && agent.status !== 'active' && agent.status !== 'paused')
  const isActive = agent.status === 'active' || agent.status === 'paused'

  useEffect(() => {
    if (!isWaiting || !expiresAtMs) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [isWaiting, expiresAtMs])

  useEffect(() => {
    if (!isWaiting || !expiresAtMs) return
    if (now < expiresAtMs) return
    setWaiting(null)
    if (agent.status === 'waiting') {
      setAgent({
        ...agent,
        status: 'none',
        pairingExpiresAtMs: null,
      })
    }
  }, [now, expiresAtMs, isWaiting, agent, setAgent, setWaiting])

  const msLeft = expiresAtMs ? expiresAtMs - now : 0

  const handleCopyPrompt = async (reuse: boolean) => {
    if (busy) return
    setBusy(true)
    try {
      if (reuse && waitingPrompt && expiresAtMs && Date.now() < expiresAtMs) {
        const ok = await copyText(waitingPrompt)
        if (ok) toastCopied()
        return
      }
      const created = await createAgentPairing()
      if (!created) {
        useNotificationStore.getState().pushNotification({
          kind: 'payment_failed',
          title: 'Couldn’t create pairing code',
          body: 'Try again in a moment.',
          skipActivityStore: true,
        })
        return
      }
      setAgent(created.agent)
      setWaiting({ prompt: created.prompt, code: created.code })
      const ok = await copyText(created.prompt)
      if (ok) toastCopied()
    } finally {
      setBusy(false)
    }
  }

  const lastAction = useMemo(
    () => formatLastAction(agent.lastActionText, agent.lastActionAtMs),
    [agent.lastActionText, agent.lastActionAtMs]
  )

  if (isActive) {
    const paused = agent.status === 'paused'
    return (
      <button type="button" className={styles.cardActive} onClick={onManage}>
        <AgentLogoStack />
        <span className={styles.activeCopy}>
          <span className={styles.title}>{agent.name || 'Treasury bot'}</span>
          <span className={styles.activeSub}>
            <span className={paused ? styles.paused : styles.activeLabel}>
              {paused ? 'Paused' : 'Active'}
            </span>
            {lastAction ? (
              <>
                <span className={styles.dotSep}> · </span>
                <span className={styles.lastAction}>{lastAction}</span>
              </>
            ) : null}
          </span>
        </span>
        <span className={styles.manageLink}>
          Manage <span aria-hidden>›</span>
        </span>
      </button>
    )
  }

  if (isWaiting) {
    return (
      <div className={styles.card}>
        <div className={styles.rowTop}>
          <AgentLogoStack />
          <div className={styles.copyBlock}>
            <div className={styles.title}>Waiting for your agent…</div>
            <div className={styles.sub}>Prompt copied. Paste it into your AI tool.</div>
          </div>
          <span className={styles.pulseDot} aria-hidden />
        </div>
        <div className={styles.divider} />
        <div className={styles.waitFooter}>
          <span className={styles.expires}>Code expires in {formatCountdown(msLeft)}</span>
          <button
            type="button"
            className={styles.copyAgain}
            disabled={busy}
            onClick={() => void handleCopyPrompt(true)}
          >
            Copy again
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.card}>
      <div className={styles.rowTop}>
        <AgentLogoStack />
        <div className={styles.copyBlock}>
          <div className={styles.title}>Connect an agent</div>
          <div className={styles.sub}>Optional. Paste the prompt into Claude, Cursor or ChatGPT.</div>
        </div>
      </div>
      <button
        type="button"
        className={styles.copyButton}
        disabled={busy}
        onClick={() => void handleCopyPrompt(false)}
      >
        <CopyIcon />
        Copy prompt
      </button>
    </div>
  )
}
