'use client'

import { useState } from 'react'
import { Check } from 'lucide-react'
import { useRoutingAiStore } from '@/store/routingAi'
import { revokeDeskAgent, setDeskAgentStatus } from '@/lib/desk/routingAgentClient'
import { DESK_AI_HOLD_CONVERT_ENABLED } from '@/config/featureFlags'
import { ConnectedAiTile } from './AgentLogoStack'
import styles from './YourAiPage.module.css'

const BASE_CAPABILITIES = [
  'See rates, payments and arrival times',
  'Split payouts with verified accounts',
] as const

const HOLD_CAPABILITIES = [
  'Hold rands, and earn while they fund deliveries',
  'Pay held rands out',
] as const

function formatConnectedAt(ms: number | null): string {
  if (!ms) return 'Connected'
  try {
    return `Connected ${new Date(ms).toLocaleString('en-ZA', {
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })}`
  } catch {
    return 'Connected'
  }
}

export function YourAiPage({ onBack }: { onBack: () => void }) {
  const disconnectLocal = useRoutingAiStore((s) => s.disconnect)
  const setAgentMeta = useRoutingAiStore((s) => s.setAgentMeta)
  const meta = useRoutingAiStore((s) => s.agentMeta)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)

  const capabilities = DESK_AI_HOLD_CONVERT_ENABLED
    ? [...BASE_CAPABILITIES, ...HOLD_CAPABILITIES]
    : [...BASE_CAPABILITIES]
  const paused = meta.status === 'paused'

  const handleTogglePause = async () => {
    if (busy) return
    setBusy(true)
    const next = paused ? 'active' : 'paused'
    try {
      await setDeskAgentStatus(next)
      setAgentMeta({ status: next })
    } catch {
      // Snapshot will reconcile if callable failed mid-flight.
    }
    setBusy(false)
  }

  const handleDisconnect = async () => {
    if (busy) return
    setBusy(true)
    try {
      await revokeDeskAgent()
    } catch {
      // Still clear local UI if revoke fails (already gone).
    }
    disconnectLocal()
    onBack()
    setBusy(false)
  }

  return (
    <section className={styles.root} aria-label="Your AI">
      <button type="button" className={styles.back} onClick={onBack} aria-label="Back">
        <ChevronLeft />
      </button>

      <div className={styles.identityCard}>
        <ConnectedAiTile kind={meta.clientKind} size={28} />
        <div className={styles.identityCopy}>
          <div className={styles.identityName}>{meta.name || 'Your AI'}</div>
          <div className={styles.identityMeta}>{formatConnectedAt(meta.connectedAtMs)}</div>
        </div>
        <button
          type="button"
          className={paused ? styles.pillPaused : styles.pillActive}
          onClick={() => void handleTogglePause()}
          disabled={busy}
          aria-pressed={paused}
          title={paused ? 'Resume AI' : 'Pause AI'}
        >
          {paused ? 'Paused' : 'Active'}
        </button>
      </div>

      <div className={styles.canCard}>
        <div className={styles.canTitle}>Your AI can</div>
        <ul className={styles.canList}>
          {capabilities.map((line) => (
            <li key={line} className={styles.canRow}>
              <span className={styles.tick} aria-hidden>
                <Check size={14} strokeWidth={2.8} />
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className={styles.note}>
        It can&apos;t pay in, and it only sees your data.
        {!DESK_AI_HOLD_CONVERT_ENABLED
          ? ' Hold / convert stay off until legal review.'
          : null}
      </p>

      <button
        type="button"
        className={styles.disconnect}
        onClick={() => setConfirm(true)}
        disabled={busy}
      >
        Disconnect
      </button>

      {confirm ? (
        <div className={styles.modalScrim} role="dialog" aria-modal="true">
          <div className={styles.modal}>
            <div className={styles.modalTitle}>Disconnect your AI?</div>
            <p className={styles.modalBody}>
              It will stop acting on your desk. You can connect again later from a new offer.
            </p>
            <div className={styles.modalActions}>
              <button type="button" className={styles.cancelBtn} onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button
                type="button"
                className={styles.confirmBtn}
                disabled={busy}
                onClick={() => void handleDisconnect()}
              >
                {busy ? '…' : 'Disconnect'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}

function ChevronLeft() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M15 5 8 12l7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
