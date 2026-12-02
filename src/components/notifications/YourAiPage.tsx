'use client'

import { useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import { useRoutingAiStore } from '@/store/routingAi'
import { useVaultStore } from '@/store/vault'
import { useEarnAgentStore } from '@/store/earnAgent'
import { revokeDeskAgent, setDeskAgentStatus } from '@/lib/desk/routingAgentClient'
import { revokeAgent, setAgentStatus } from '@/lib/vault/earnAgentClient'
import { displayAiClientName } from '@/lib/desk/aiClientKind'
import { ConnectedAiTile } from './AgentLogoStack'
import { ManageAgent } from './ManageAgent'
import { DeskLampIcon } from '@/components/icons/DeskLampIcon'
import { PhantomGhostIcon } from '@/components/icons/PhantomGhostIcon'
import styles from './YourAiPage.module.css'

const DESK_LINES = [
  'See rates, payments and arrival times',
  'Split payouts with verified accounts',
  'Hold rands and earn; pay them out',
] as const

const VAULT_LINES_BASE = ['Offer and cancel your deposited USDC'] as const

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

function shortenWallet(addr: string | null | undefined): string | null {
  const a = String(addr || '').trim()
  if (a.length < 10) return a || null
  return `${a.slice(0, 4)}…${a.slice(-4)}`
}

function Spinner() {
  return <span className={styles.spinner} aria-hidden />
}

export function YourAiPage({
  onBack,
  showDeskSection = true,
  showVaultSection = true,
}: {
  onBack: () => void
  showDeskSection?: boolean
  showVaultSection?: boolean
}) {
  const disconnectLocal = useRoutingAiStore((s) => s.disconnect)
  const setAgentMeta = useRoutingAiStore((s) => s.setAgentMeta)
  const showAiToast = useRoutingAiStore((s) => s.showAiToast)
  const meta = useRoutingAiStore((s) => s.agentMeta)
  const position = useVaultStore((s) => s.position)
  const earnAgent = useEarnAgentStore((s) => s.agent)
  const setEarnAgent = useEarnAgentStore((s) => s.setAgent)
  const redeemToWallet = earnAgent.mandate.redeemToWallet
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [limitsOpen, setLimitsOpen] = useState(false)

  const paused = meta.status === 'paused' || earnAgent.status === 'paused'
  const name = displayAiClientName(meta.clientKind, meta.name)
  const wallet =
    shortenWallet(earnAgent.agentWallet) ||
    shortenWallet(position.linkedSolanaWallet) ||
    shortenWallet(redeemToWallet)

  const vaultLines = useMemo(() => {
    const lines: string[] = [...VAULT_LINES_BASE]
    if (earnAgent.agentWallet) {
      lines.push(`Agent wallet ${shortenWallet(earnAgent.agentWallet)}`)
    }
    lines.push(wallet ? `Redeem to ${wallet} only` : 'Redeem to your linked wallet only')
    lines.push('Pause and Disconnect control vault agent mode')
    return lines
  }, [wallet, earnAgent.agentWallet])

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
        const vaultNext = await revokeAgent()
        if (vaultNext) setEarnAgent(vaultNext)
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
      if (earnAgent.status === 'active' || earnAgent.status === 'paused') {
        const vaultNext = await setAgentStatus(next)
        if (vaultNext) setEarnAgent(vaultNext)
      }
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

  if (limitsOpen) {
    return <ManageAgent onBack={() => setLimitsOpen(false)} />
  }

  const confirmTitle =
    confirm === 'disconnect'
      ? `Disconnect ${name}?`
      : confirm === 'resume'
        ? `Resume ${name}?`
        : `Pause ${name}?`
  const confirmBody =
    confirm === 'disconnect'
      ? 'It stops acting on your desk and vault.'
      : confirm === 'resume'
        ? 'It can act on your desk and vault again.'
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

      {showDeskSection ? (
        <div className={styles.canCard}>
          <div className={styles.sectionHead}>
            <span className={styles.sectionIcon} aria-hidden>
              <DeskLampIcon size={16} />
            </span>
            <div className={styles.canTitle}>DESK</div>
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
      ) : null}

      {showVaultSection ? (
        <div className={styles.canCard}>
          <div className={styles.sectionHead}>
            <span className={styles.sectionIcon} aria-hidden>
              <PhantomGhostIcon width={18} />
            </span>
            <div className={styles.canTitle}>VAULT</div>
            <button
              type="button"
              className={styles.limitsLink}
              onClick={() => setLimitsOpen(true)}
            >
              Limits ›
            </button>
          </div>
          <ul className={styles.canList}>
            {vaultLines.map((line) => (
              <li key={line} className={styles.canRow}>
                <span className={styles.tick} aria-hidden>
                  <Check size={14} strokeWidth={2.8} />
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className={styles.note}>It can&apos;t pay in, or see anyone else&apos;s data.</p>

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
