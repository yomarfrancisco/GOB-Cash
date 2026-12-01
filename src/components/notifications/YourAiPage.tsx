'use client'

import { useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import { useRoutingAiStore } from '@/store/routingAi'
import { useVaultStore } from '@/store/vault'
import { useEarnAgentStore } from '@/store/earnAgent'
import { revokeDeskAgent, setDeskAgentStatus } from '@/lib/desk/routingAgentClient'
import { DESK_AI_HOLD_CONVERT_ENABLED } from '@/config/featureFlags'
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

function shortenWallet(addr: string | null | undefined): string | null {
  const a = String(addr || '').trim()
  if (a.length < 10) return a || null
  return `${a.slice(0, 4)}…${a.slice(-4)}`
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
  const meta = useRoutingAiStore((s) => s.agentMeta)
  const position = useVaultStore((s) => s.position)
  const redeemToWallet = useEarnAgentStore((s) => s.agent.mandate.redeemToWallet)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [limitsOpen, setLimitsOpen] = useState(false)

  const paused = meta.status === 'paused'
  const name = displayAiClientName(meta.clientKind, meta.name)
  const wallet =
    shortenWallet(position.linkedSolanaWallet) || shortenWallet(redeemToWallet)

  const vaultLines = useMemo(() => {
    const lines: string[] = [...VAULT_LINES_BASE]
    lines.push(wallet ? `Redeem to ${wallet} only` : 'Redeem to your linked wallet only')
    return lines
  }, [wallet])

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

  if (limitsOpen) {
    return <ManageAgent onBack={() => setLimitsOpen(false)} />
  }

  return (
    <section className={styles.root} aria-label="Your AI">
      <button type="button" className={styles.back} onClick={onBack} aria-label="Back">
        <ChevronLeft />
      </button>

      <div className={styles.identityCard}>
        <ConnectedAiTile kind={meta.clientKind} size={28} />
        <div className={styles.identityCopy}>
          <div className={styles.identityName}>{name}</div>
          <div className={styles.identityMeta}>
            {formatConnectedAt(meta.connectedAtMs)} · one connection for both
          </div>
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

      {showDeskSection ? (
        <div className={styles.canCard}>
          <div className={styles.sectionHead}>
            <span className={styles.sectionIcon} aria-hidden>
              <DeskLampIcon size={16} />
            </span>
            <div className={styles.canTitle}>DESK</div>
          </div>
          <ul className={styles.canList}>
            {DESK_LINES.map((line) => {
              if (
                !DESK_AI_HOLD_CONVERT_ENABLED &&
                line.toLowerCase().includes('hold rands')
              ) {
                // Still show in UI mock per Part 25 boards; grey note covers legal.
              }
              return (
                <li key={line} className={styles.canRow}>
                  <span className={styles.tick} aria-hidden>
                    <Check size={14} strokeWidth={2.8} />
                  </span>
                  <span>{line}</span>
                </li>
              )
            })}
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

      <p className={styles.note}>
        It can&apos;t pay in, and it only sees your data.
        {!DESK_AI_HOLD_CONVERT_ENABLED
          ? ' Hold / convert stay off until legal review.'
          : null}
      </p>

      <div className={styles.actionsRow}>
        <button
          type="button"
          className={styles.pauseBtn}
          onClick={() => void handleTogglePause()}
          disabled={busy}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button
          type="button"
          className={styles.disconnectSolid}
          onClick={() => setConfirm(true)}
          disabled={busy}
        >
          Disconnect
        </button>
      </div>

      {confirm ? (
        <div className={styles.modalScrim} role="dialog" aria-modal="true">
          <div className={styles.modal}>
            <div className={styles.modalTitle}>Disconnect your AI?</div>
            <p className={styles.modalBody}>
              It will stop acting on your desk and vault. You can connect again later.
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
