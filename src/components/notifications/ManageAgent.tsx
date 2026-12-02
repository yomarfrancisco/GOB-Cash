'use client'

import { useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import { useEarnAgentStore } from '@/store/earnAgent'
import {
  formatUsdNbsp,
  type EarnAgentMandate,
} from '@/lib/vault/earnAgent'
import {
  revokeAgent,
  setAgentStatus,
  updateAgentMandate,
} from '@/lib/vault/earnAgentClient'
import { shortenSolanaAddress } from '@/lib/vault/solanaPayUrl'
import {
  displayAiClientName,
  inferAiClientKind,
} from '@/lib/desk/aiClientKind'
import { vaultCardAgentKind, vaultCardAgentWallet } from '@/lib/vault/vaultCardAgentMode'
import { useVaultStore } from '@/store/vault'
import { ConnectedAiTile } from './AgentLogoStack'
import styles from './ManageAgent.module.css'

type EditKey = 'maxAllocationUsdc' | 'minReturnPct' | 'maxCommitmentHours'

const IT_CAN = [
  'Check capacity and your position',
  'Deposit and commit within limits',
  'Withdraw to its own wallet only',
] as const

export function ManageAgent({ onBack }: { onBack: () => void }) {
  const agent = useEarnAgentStore((s) => s.agent)
  const setAgent = useEarnAgentStore((s) => s.setAgent)
  const linkedWallet = useVaultStore((s) => s.position.linkedSolanaWallet)
  const [busy, setBusy] = useState(false)
  const [confirmRevoke, setConfirmRevoke] = useState(false)
  const [editKey, setEditKey] = useState<EditKey | null>(null)
  const [editValue, setEditValue] = useState('')

  const paused = agent.status === 'paused'
  const kind = vaultCardAgentKind({ earnAgent: agent }) || inferAiClientKind(agent.name)
  const name = displayAiClientName(kind, agent.name)
  const wallet =
    vaultCardAgentWallet({ earnAgent: agent, linkedSolanaWallet: linkedWallet }) || null
  const walletShort = wallet ? shortenSolanaAddress(wallet) : null

  const limitRows = useMemo(
    () => [
      {
        key: 'maxAllocationUsdc' as const,
        label: 'Max allocation',
        value: formatUsdNbsp(agent.mandate.maxAllocationUsdc),
      },
      {
        key: 'minReturnPct' as const,
        label: 'Min return per cycle',
        value: `${agent.mandate.minReturnPct}%`,
      },
      {
        key: 'maxCommitmentHours' as const,
        label: 'Max duration',
        value: `${agent.mandate.maxCommitmentHours} hours`,
      },
    ],
    [agent.mandate]
  )

  const openEdit = (key: EditKey) => {
    const m = agent.mandate
    if (key === 'maxAllocationUsdc') setEditValue(String(m.maxAllocationUsdc))
    else if (key === 'minReturnPct') setEditValue(String(m.minReturnPct))
    else setEditValue(String(m.maxCommitmentHours))
    setEditKey(key)
  }

  const saveEdit = async () => {
    if (!editKey || busy) return
    setBusy(true)
    try {
      const patch: Partial<EarnAgentMandate> = {}
      if (editKey === 'maxAllocationUsdc') {
        patch.maxAllocationUsdc = Math.max(0, Number(editValue) || 0)
      } else if (editKey === 'minReturnPct') {
        patch.minReturnPct = Math.max(0, Number(editValue) || 0)
      } else {
        patch.maxCommitmentHours = Math.max(1, Number(editValue) || 1)
      }
      const next = await updateAgentMandate(patch)
      if (next) setAgent(next)
      setEditKey(null)
    } finally {
      setBusy(false)
    }
  }

  const togglePause = async () => {
    if (busy) return
    setBusy(true)
    try {
      const next = await setAgentStatus(paused ? 'active' : 'paused')
      if (next) setAgent(next)
    } finally {
      setBusy(false)
    }
  }

  const doDisconnect = async () => {
    if (busy) return
    setBusy(true)
    try {
      const next = await revokeAgent()
      if (next) setAgent(next)
      setConfirmRevoke(false)
      onBack()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={styles.root} aria-label="Your vault agent">
      <button type="button" className={styles.back} onClick={onBack} aria-label="Back">
        <ChevronLeft />
      </button>

      <div className={styles.identityCard}>
        <ConnectedAiTile kind={kind} size={44} />
        <div className={styles.identityCopy}>
          <div className={styles.identityName}>{name}</div>
          <div className={styles.identityMeta}>
            {walletShort ? `Agent wallet ${walletShort}` : 'Agent wallet pending'}
          </div>
        </div>
        <span className={paused ? styles.pillPaused : styles.pillActive}>
          {paused ? 'Paused' : 'Active'}
        </span>
      </div>

      <div className={styles.canCard}>
        <div className={styles.sectionHead}>
          <div className={styles.canTitle}>It can</div>
        </div>
        <ul className={styles.canList}>
          {IT_CAN.map((line) => (
            <li key={line} className={styles.canRow}>
              <span className={styles.tick} aria-hidden>
                <Check size={14} strokeWidth={2.8} />
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.limitsCard}>
        <div className={styles.sectionHead}>
          <div className={styles.canTitle}>Limits</div>
        </div>
        <div className={styles.limitsList}>
          {limitRows.map((row) => (
            <div key={row.key} className={styles.limitRow}>
              <span className={styles.limitLabel}>{row.label}</span>
              <button
                type="button"
                className={styles.limitValueBtn}
                onClick={() => openEdit(row.key)}
              >
                <span className={styles.limitValue}>{row.value}</span>
                <ChevronRight />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.actions}>
        <button type="button" className={styles.pauseBtn} disabled={busy} onClick={() => void togglePause()}>
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button
          type="button"
          className={styles.revokeBtn}
          disabled={busy}
          onClick={() => setConfirmRevoke(true)}
        >
          Disconnect
        </button>
      </div>

      {editKey ? (
        <div className={styles.modalScrim} role="dialog" aria-modal="true">
          <div className={styles.modal}>
            <div className={styles.modalTitle}>Edit limit</div>
            <input
              className={styles.modalInput}
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              inputMode="decimal"
              autoFocus
            />
            <div className={styles.modalActions}>
              <button type="button" className={styles.pauseBtn} onClick={() => setEditKey(null)}>
                Cancel
              </button>
              <button type="button" className={styles.revokeBtn} disabled={busy} onClick={() => void saveEdit()}>
                Save
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmRevoke ? (
        <div className={styles.modalScrim} role="dialog" aria-modal="true">
          <div className={styles.modal}>
            <div className={styles.modalTitle}>Disconnect {name}?</div>
            <p className={styles.modalBody}>
              Its key stops working immediately. Capital already committed stays until it releases as
              normal.
            </p>
            <div className={styles.modalActions}>
              <button type="button" className={styles.pauseBtn} onClick={() => setConfirmRevoke(false)}>
                Cancel
              </button>
              <button type="button" className={styles.revokeBtn} disabled={busy} onClick={() => void doDisconnect()}>
                Disconnect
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

function ChevronRight() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
