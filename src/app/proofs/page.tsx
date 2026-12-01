'use client'

import { useCallback, useEffect, useState } from 'react'

type ProofPayload = {
  ok?: boolean
  reconciled?: boolean
  source?: string
  treasury?: {
    solanaAddress?: string
    usdcOnChain?: number | null
    solscanAccountUrl?: string
  }
  vaultBook?: {
    idleUsdc?: number
    offeredUsdc?: number
    usedUsdc?: number
    liabilitiesUsdc?: number
    gapUsdc?: number | null
  }
  reserves?: { zar?: number; mzn?: number }
  goal?: Record<string, unknown>
  lastCycle?: Record<string, unknown> | null
  atMs?: number
  error?: string
}

export default function ProofsPage() {
  const [data, setData] = useState<ProofPayload | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/public/proofs', { cache: 'no-store' })
      const json = (await res.json()) as ProofPayload
      if (!res.ok || json.ok === false) {
        setError(json.error || 'Failed to load')
        setData(null)
      } else {
        setData(json)
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load')
      setData(null)
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <main
      style={{
        maxWidth: 720,
        width: '100%',
        margin: '0 auto',
        padding: '40px 16px 96px',
        fontFamily: 'system-ui, sans-serif',
        color: '#111',
        boxSizing: 'border-box',
        overflowX: 'hidden',
      }}
    >
      <h1 style={{ fontSize: 22, marginBottom: 8 }}>PAGA proofs</h1>
      <p style={{ color: '#555', fontSize: 14, lineHeight: 1.5 }}>
        Public aggregates only — treasury USDC on Solana vs vault liabilities, desk reserves, and
        Goal metrics. No account numbers or user IDs.
      </p>
      <div style={{ display: 'flex', gap: 8, marginTop: 16, alignItems: 'center' }}>
        <button
          type="button"
          onClick={() => void load()}
          disabled={busy}
          style={{
            padding: '10px 14px',
            borderRadius: 8,
            border: '1px solid #111',
            background: '#111',
            color: '#fff',
            cursor: 'pointer',
          }}
        >
          {busy ? 'Loading…' : 'Refresh'}
        </button>
        <a href="/api/public/proofs" style={{ fontSize: 13, color: '#06c' }}>
          Raw JSON
        </a>
      </div>
      {error ? (
        <p style={{ color: '#b00020', marginTop: 16 }}>{error}</p>
      ) : null}
      {data ? (
        <div style={{ marginTop: 24, display: 'grid', gap: 16 }}>
          <Card title="Reconcile">
            <Row
              label="Status"
              value={data.reconciled ? 'Matched (±0.01 USDC)' : 'Gap or on-chain unread'}
            />
            <Row label="Source" value={String(data.source || '—')} />
            <Row
              label="As of"
              value={data.atMs ? new Date(data.atMs).toISOString() : '—'}
            />
          </Card>
          <Card title="Treasury (Solana USDC)">
            <Row label="On-chain" value={fmt(data.treasury?.usdcOnChain)} />
            <Row label="Address" value={data.treasury?.solanaAddress || '—'} mono />
            {data.treasury?.solscanAccountUrl ? (
              <a
                href={data.treasury.solscanAccountUrl}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 13, color: '#06c' }}
              >
                View on Solscan
              </a>
            ) : null}
          </Card>
          <Card title="Vault book">
            <Row label="Idle" value={fmt(data.vaultBook?.idleUsdc)} />
            <Row label="Offered" value={fmt(data.vaultBook?.offeredUsdc)} />
            <Row label="Used" value={fmt(data.vaultBook?.usedUsdc)} />
            <Row label="Liabilities" value={fmt(data.vaultBook?.liabilitiesUsdc)} />
            <Row label="Gap (chain − book)" value={fmt(data.vaultBook?.gapUsdc)} />
          </Card>
          <Card title="Desk reserves">
            <Row label="ZAR" value={fmt(data.reserves?.zar)} />
            <Row label="MZN" value={fmt(data.reserves?.mzn)} />
          </Card>
          <Card title="Goal">
            <pre
              style={{
                margin: 0,
                fontSize: 12,
                background: '#f6f6f4',
                padding: 12,
                borderRadius: 8,
                overflow: 'auto',
                maxWidth: '100%',
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
              }}
            >
              {JSON.stringify(data.goal || {}, null, 2)}
            </pre>
          </Card>
          {data.lastCycle ? (
            <Card title="Last cycle">
              <pre
                style={{
                  margin: 0,
                  fontSize: 12,
                  background: '#f6f6f4',
                  padding: 12,
                  borderRadius: 8,
                  overflow: 'auto',
                  maxWidth: '100%',
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                }}
              >
                {JSON.stringify(data.lastCycle, null, 2)}
              </pre>
            </Card>
          ) : null}
        </div>
      ) : null}
    </main>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      style={{
        border: '1px solid #e6e6e6',
        borderRadius: 12,
        padding: 16,
        minWidth: 0,
        overflow: 'hidden',
      }}
    >
      <h2 style={{ fontSize: 15, margin: '0 0 12px' }}>{title}</h2>
      <div style={{ display: 'grid', gap: 8, minWidth: 0 }}>{children}</div>
    </section>
  )
}

function Row({
  label,
  value,
  mono,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 0.9fr) minmax(0, 1.1fr)',
        gap: 12,
        fontSize: 14,
        alignItems: 'start',
      }}
    >
      <span style={{ color: '#666' }}>{label}</span>
      <span
        style={{
          fontFamily: mono ? 'ui-monospace, Menlo, monospace' : undefined,
          textAlign: 'right',
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
          minWidth: 0,
        }}
      >
        {value}
      </span>
    </div>
  )
}

function fmt(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return '—'
  return String(n)
}
