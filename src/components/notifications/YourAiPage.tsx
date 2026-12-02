'use client'

import { useState } from 'react'
import { Check } from 'lucide-react'
import { useRoutingAiStore } from '@/store/routingAi'
import { revokeDeskAgent, setDeskAgentStatus } from '@/lib/desk/routingAgentClient'
import { displayAiClientName } from '@/lib/desk/aiClientKind'
import { ConnectedAiTile } from './AgentLogoStack'
import styles from './YourAiPage.module.css'

/** Live desk tools only (split / hold / convert stay off). */
const DESK_LINES = [
  'See your rates and payments',
  'Check linked banks and arrival times',
  'Answer from live desk state only',
] as const

type ConfirmKind = 'disconnect' | 'pause' | 'resume'

function formatConnectedAt(ms: number | null): string {
  if (!ms) return 'Connected'
  try {
    const d = new Date(ms)
    const day = d.toLocaleDateString('en-ZA', { weekday: 'short' })
    const time = d.toLocaleTimeString('en-ZA', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    return `Connected ${day} ${time}`
  } catch {
    return 'Connected'
  }
}

function Spinner() {
  return <span className={styles.spinner} aria-hidden />
}

/** Part 28 — desk AI manage page (ChatGPT / Claude). Vault uses ManageAgent. */
export function YourAiPage({ onBack }: { onBack: () => void }) {
  const disconnectLocal = useRoutingAiStore((s) => s.disconnect)
  const setAgentMeta = useRoutingAiStore((s) => s.setAgentMeta)
  const showAiToast = useRoutingAiStore((s) => s.showAiToast)
  const meta = useRoutingAiStore((s) => s.agentMeta)
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const paused = meta.status === 'paused'
  const name = displayAiClientName(meta.clientKind, meta.name)

  const closeConfirm = () => {
    if (busy) return
    setConfirm(null)
    setError(null)
  }

  const handleConfirmAction = async () => {
    if (!confirm || busy) return
    setBusy(true)
    setError(null)

    if (confirm === 'disconnect') {
      try {
        await revokeDeskAgent().catch(() => undefined)
        const label = name
        disconnectLocal()
        showAiToast(`✓ ${label} disconnected`)
        onBack()
      } catch {
        setError("Couldn't disconnect. Try again.")
        setBusy(false)
      }
      return
    }

    const next = confirm === 'resume' ? 'active' : 'paused'
    try {
      await setDeskAgentStatus(next).catch(() => undefined)
      setAgentMeta({ status: next })
      showAiToast(next === 'paused' ? `✓ ${name} paused` : `✓ ${name} resumed`)
      setConfirm(null)
      setBusy(false)
    } catch {
      setError(
        confirm === 'resume' ? "Couldn't resume. Try again." : "Couldn't pause. Try again."
      )
      setBusy(false)
    }
  }

  const confirmTitle =
    confirm === 'disconnect'
      ? `Disconnect ${name}?`
      : confirm === 'resume'
        ? `Resume ${name}?`
        : `Pause ${name}?`
  const confirmBody =
    confirm === 'disconnect'
      ? 'It stops acting on your desk.'
      : confirm === 'resume'
        ? 'It can see your desk again.'
        : 'It stops acting until you resume.'
  const confirmLabel =
    confirm === 'disconnect' ? 'Disconnect' : confirm === 'resume' ? 'Resume' : 'Pause'
  const confirmBusyLabel =
    confirm === 'disconnect'
      ? 'Disconnecting…'
      : confirm === 'resume'
        ? 'Resuming…'
        : 'Pausing…'

  return (
    <section className={styles.root} aria-label="Your AI">
      <div className={styles.identityCard}>
        <ConnectedAiTile kind={meta.clientKind} size={28} />
        <div className={styles.identityCopy}>
          <div className={styles.identityName}>{name}</div>
          <div className={styles.identityMeta}>{formatConnectedAt(meta.connectedAtMs)}</div>
        </div>
        <span className={paused ? styles.pillPaused : styles.pillActive} aria-label={paused ? 'Paused' : 'Active'}>
          {paused ? 'Paused' : 'Active'}
        </span>
      </div>

      <div className={styles.canCard}>
        <div className={styles.sectionHead}>
          <div className={styles.canTitle}>It can</div>
        </div>
        <ul className={styles.canList}>
          {DESK_LINES.map((line) => (
            <li key={line} className={styles.canRow}>
              <span className={styles.tick} aria-hidden>
                <Check size={14} strokeWidth={2.8} />
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className={styles.note}>It can&apos;t pay in, split payouts, or see anyone else&apos;s data.</p>

      <div className={styles.actionsRow}>
        <button
          type="button"
          className={styles.pauseBtn}
          onClick={() => {
            setError(null)
            setConfirm(paused ? 'resume' : 'pause')
          }}
          disabled={busy}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button
          type="button"
          className={styles.disconnectSolid}
          onClick={() => {
            setError(null)
            setConfirm('disconnect')
          }}
          disabled={busy}
        >
          Disconnect
        </button>
      </div>

      {confirm ? (
        <div
          className={styles.modalScrim}
          role="presentation"
          onClick={closeConfirm}
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="your-ai-confirm-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalTitle} id="your-ai-confirm-title">
              {confirmTitle}
            </div>
            <p className={styles.modalBody}>{confirmBody}</p>
            {error ? <p className={styles.modalError}>{error}</p> : null}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={closeConfirm}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.confirmBtn}
                disabled={busy}
                onClick={() => void handleConfirmAction()}
              >
                {busy ? (
                  <>
                    <Spinner />
                    {confirmBusyLabel}
                  </>
                ) : (
                  confirmLabel
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
