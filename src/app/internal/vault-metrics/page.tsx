'use client'

/**
 * Internal vault capital smoke page.
 * Open /internal/vault-metrics while logged in.
 */
import { useCallback, useState } from 'react'
import { getFirebaseApp } from '@/lib/firebase'
import { getFunctions, httpsCallable } from 'firebase/functions'

const btn: React.CSSProperties = {
  padding: '10px 14px',
  borderRadius: 8,
  border: '1px solid #111',
  background: '#111',
  color: '#fff',
  cursor: 'pointer',
  fontFamily: 'system-ui, sans-serif',
  fontSize: 14,
}

const btnSecondary: React.CSSProperties = {
  ...btn,
  background: '#fff',
  color: '#111',
}

export default function VaultMetricsPage() {
  const [json, setJson] = useState<string>('')
  const [error, setError] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [lastAction, setLastAction] = useState<string>('')

  const call = useCallback(async (name: string, data: Record<string, unknown> = {}) => {
    setBusy(true)
    setError('')
    setLastAction(name)
    try {
      const fn = httpsCallable(getFunctions(getFirebaseApp(), 'us-central1'), name)
      const res = await fn(data)
      setJson(JSON.stringify(res.data, null, 2))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : `Failed: ${name}`)
      setJson('')
    } finally {
      setBusy(false)
    }
  }, [])

  return (
    <main
      style={{
        maxWidth: 720,
        margin: '40px auto',
        padding: '0 16px 48px',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: 13,
        lineHeight: 1.45,
      }}
    >
      <h1 style={{ fontSize: 18, fontFamily: 'system-ui, sans-serif' }}>
        Vault capital metrics
      </h1>
      <p style={{ color: '#666', fontFamily: 'system-ui, sans-serif', fontSize: 14 }}>
        Smoke Phase B/C without ChatGPT. Sign in on mozpaga first, then use these buttons.
      </p>
      <ol
        style={{
          fontFamily: 'system-ui, sans-serif',
          fontSize: 14,
          color: '#333',
          paddingLeft: 20,
          lineHeight: 1.6,
        }}
      >
        <li>
          <strong>Refresh</strong> — should show a non-null <code>opportunity</code> (zeros OK).
        </li>
        <li>
          <strong>Run desk commit</strong> — creates today&apos;s cycle from ZAR shortfall (filled may
          stay 0 until someone offers USDC).
        </li>
        <li>
          <strong>Run desk settle</strong> — books corridor margin then settles yesterday&apos;s
          cycle (09:35 cron; empty OK if none).
        </li>
        <li>
          <strong>Book margin</strong> — compute reserve_instant spread → USDC onto the cycle
          without settling.
        </li>
        <li>
          Agent pairing: Earn → Connect an agent → copy prompt → use <strong>Cursor</strong> or
          curl against the Firebase HTTP URL in the prompt (ChatGPT mobile cannot attach that
          server).
        </li>
      </ol>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        <button type="button" style={btn} disabled={busy} onClick={() => call('vault_capitalMetrics')}>
          {busy && lastAction === 'vault_capitalMetrics' ? 'Loading…' : 'Refresh'}
        </button>
        <button
          type="button"
          style={btnSecondary}
          disabled={busy}
          onClick={() => call('vault_runDeskCapitalCommit')}
        >
          {busy && lastAction === 'vault_runDeskCapitalCommit' ? '…' : 'Run desk commit'}
        </button>
        <button
          type="button"
          style={btnSecondary}
          disabled={busy}
          onClick={() => call('vault_runDeskCapitalSettle')}
        >
          {busy && lastAction === 'vault_runDeskCapitalSettle' ? '…' : 'Run desk settle'}
        </button>
        <button
          type="button"
          style={btnSecondary}
          disabled={busy}
          onClick={() => call('vault_bookCorridorMargin')}
        >
          {busy && lastAction === 'vault_bookCorridorMargin' ? '…' : 'Book margin'}
        </button>
        <button
          type="button"
          style={btnSecondary}
          disabled={busy}
          onClick={() => call('vault_goalProofs')}
        >
          {busy && lastAction === 'vault_goalProofs' ? '…' : 'Goal proofs'}
        </button>
        <button
          type="button"
          style={btnSecondary}
          disabled={busy}
          onClick={() => call('vault_writeGoalSnapshot')}
        >
          {busy && lastAction === 'vault_writeGoalSnapshot' ? '…' : 'Write snapshot'}
        </button>
        <a href="/proofs" style={{ fontFamily: 'system-ui, sans-serif', fontSize: 14 }}>
          Public /proofs
        </a>
      </div>
      {error ? (
        <pre style={{ marginTop: 16, color: '#b00020', whiteSpace: 'pre-wrap' }}>{error}</pre>
      ) : null}
      {json ? (
        <pre
          style={{
            marginTop: 16,
            padding: 16,
            background: '#f6f6f4',
            borderRadius: 12,
            overflow: 'auto',
          }}
        >
          {json}
        </pre>
      ) : null}
    </main>
  )
}
