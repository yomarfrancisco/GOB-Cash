'use client'

/**
 * Phase A internal metrics dump — signed-in caller hits vault_capitalMetrics.
 * Not linked from product nav; open /internal/vault-metrics while logged in.
 */
import { useCallback, useState } from 'react'
import { getFirebaseApp } from '@/lib/firebase'
import { getFunctions, httpsCallable } from 'firebase/functions'

export default function VaultMetricsPage() {
  const [json, setJson] = useState<string>('')
  const [error, setError] = useState<string>('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      const fn = httpsCallable(
        getFunctions(getFirebaseApp(), 'us-central1'),
        'vault_capitalMetrics'
      )
      const res = await fn({})
      setJson(JSON.stringify(res.data, null, 2))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load metrics')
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
        Phase B snapshot: desk-driven commit/settle cycles, open offers, connected agents.
      </p>
      <button
        type="button"
        onClick={load}
        disabled={busy}
        style={{
          marginTop: 12,
          padding: '10px 16px',
          borderRadius: 8,
          border: '1px solid #111',
          background: '#111',
          color: '#fff',
          cursor: 'pointer',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        {busy ? 'Loading…' : 'Refresh'}
      </button>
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
