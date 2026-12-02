'use client'

import { useMemo, useState } from 'react'
import { useEarnAgentStore } from '@/store/earnAgent'
import { useVaultStore } from '@/store/vault'
import {
  agentInitials,
  formatCorridorLabel,
  formatUsdNbsp,
  type EarnAgentMandate,
} from '@/lib/vault/earnAgent'
import {
  revokeAgent,
  setAgentStatus,
  updateAgentMandate,
} from '@/lib/vault/earnAgentClient'
import { shortenSolanaAddress } from '@/lib/vault/solanaPayUrl'
import styles from './ManageAgent.module.css'

type EditKey = 'maxAllocationUsdc' | 'corridors' | 'minReturnPct' | 'maxCommitmentHours'

export function ManageAgent({ onBack }: { onBack: () => void }) {
  const agent = useEarnAgentStore((s) => s.agent)
  const setAgent = useEarnAgentStore((s) => s.setAgent)
  const linkedWallet = useVaultStore((s) => s.position.linkedSolanaWallet)
  const [busy, setBusy] = useState(false)
  const [confirmRevoke, setConfirmRevoke] = useState(false)
  const [editKey, setEditKey] = useState<EditKey | null>(null)
  const [editValue, setEditValue] = useState('')

  const redeemWallet =
    agent.mandate.redeemToWallet || linkedWallet || null
  const paused = agent.status === 'paused'
  const initials = agentInitials(agent.name)

  const rows = useMemo(
    () => [
      {
        key: 'maxAllocationUsdc' as const,
        label: 'Max allocation',
        value: formatUsdNbsp(agent.mandate.maxAllocationUsdc),
        editable: true,
      },
      {
        key: 'corridors' as const,
        label: 'Corridors',
        value: formatCorridorLabel(agent.mandate.corridors),
        editable: true,
      },
      {
        key: 'minReturnPct' as const,
        label: 'Min return per cycle',
        value: `${agent.mandate.minReturnPct}% on capital used`,
        editable: true,
      },
      {
        key: 'maxCommitmentHours' as const,
        label: 'Max commitment',
        value: `${agent.mandate.maxCommitmentHours} hours`,
        editable: true,
      },
      {
        key: 'redeemTo' as const,
        label: 'Redeem to',
        value: redeemWallet ? shortenSolanaAddress(redeemWallet) : '—',
        editable: false,
      },
      {
        key: 'agentWallet' as const,
        label: 'Agent wallet',
        value: agent.agentWallet
          ? shortenSolanaAddress(agent.agentWallet)
          : 'Not registered (SIWS)',
        editable: false,
      },
    ],
    [agent.mandate, agent.agentWallet, redeemWallet]
  )

  const openEdit = (key: EditKey) => {
    const m = agent.mandate
    if (key === 'maxAllocationUsdc') setEditValue(String(m.maxAllocationUsdc))
    else if (key === 'corridors') setEditValue(m.corridors.join(','))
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
      } else if (editKey === 'corridors') {
        const raw = editValue.trim().toUpperCase().replace(/\s*→\s*/g, '_').replace(/\s+/g, '')
        patch.corridors = raw.includes('MZN') && raw.includes('ZAR') ? ['MZN_ZAR'] : [raw || 'MZN_ZAR']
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

  const doRevoke = async () => {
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
    <section className={styles.root} aria-label="Manage agent">
      <button type="button" className={styles.back} onClick={onBack} aria-label="Back">
        <ChevronLeft />
      </button>

      <h1 className={styles.pageTitle}>Your agent.</h1>
      <p className={styles.pageSub}>It supplies, cancels and redeems for you, within these limits.</p>

      <div className={styles.identityCard}>
        <span className={styles.initials} aria-hidden>
          {initials}
        </span>
        <div className={styles.identityCopy}>
          <div className={styles.identityName}>{agent.name || 'Treasury bot'}</div>
          <div className={styles.identityMeta}>
            Connected via MCP · key …{agent.keySuffix || '————'}
          </div>
        </div>
        <span className={paused ? styles.pillPaused : styles.pillActive}>
          {paused ? 'Paused' : 'Active'}
        </span>
      </div>

      <div className={styles.limitsCard}>
        <div className={styles.limitsTitle}>Limits</div>
        <div className={styles.limitsList}>
          {rows.map((row) => (
            <div key={row.key} className={styles.limitRow}>
              <span className={styles.limitLabel}>{row.label}</span>
              {row.editable ? (
                <button type="button" className={styles.limitValueBtn} onClick={() => openEdit(row.key as EditKey)}>
                  <span className={styles.limitValue}>{row.value}</span>
                  <ChevronRight />
                </button>
              ) : (
                <span className={styles.limitValueLocked}>
                  <span className={styles.limitValue}>{row.value}</span>
                  <LockIcon />
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      <p className={styles.note}>
        Your agent can only act inside these limits. Anything outside them is refused, and it tells you
        in your AI tool.
      </p>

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
          Revoke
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
              inputMode={editKey === 'corridors' ? 'text' : 'decimal'}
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
            <div className={styles.modalTitle}>Revoke this agent?</div>
            <p className={styles.modalBody}>
              Its key will stop working immediately. Capital already committed stays until it releases as
              normal.
            </p>
            <div className={styles.modalActions}>
              <button type="button" className={styles.pauseBtn} onClick={() => setConfirmRevoke(false)}>
                Cancel
              </button>
              <button type="button" className={styles.revokeBtn} disabled={busy} onClick={() => void doRevoke()}>
                Revoke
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

function LockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}
