'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'

type Proof = {
  ok?: boolean
  documentNo?: string
  statusLabel?: string
  payoutAmountLabel?: string
  beneficiaryName?: string
  payoutBankName?: string
  payoutAccountLast4?: string
  paidAtLabel?: string
  paymentReference?: string | null
  payinId?: string | null
  partNo?: number
  partTotal?: number
  error?: string
}

export default function VerifyPayoutProofPage() {
  const params = useParams<{ id: string }>()
  const id = String(params?.id || '')
  const [proof, setProof] = useState<Proof | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (!id) {
        setError('Missing proof id')
        setBusy(false)
        return
      }
      try {
        const res = await fetch(`/api/public/payout-proof?id=${encodeURIComponent(id)}`, {
          cache: 'no-store',
        })
        const json = (await res.json()) as Proof
        if (cancelled) return
        if (!res.ok || json.ok === false) {
          setError(json.error || 'Proof not found')
          setProof(null)
        } else {
          setProof(json)
          setError('')
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load')
          setProof(null)
        }
      } finally {
        if (!cancelled) setBusy(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  return (
    <main
      style={{
        minHeight: '100dvh',
        background: '#ffffff',
        color: '#18181b',
        fontFamily: 'var(--font-dm-sans), DM Sans, system-ui, sans-serif',
        padding: '32px 20px 48px',
      }}
    >
      <div style={{ maxWidth: 440, margin: '0 auto' }}>
        <p
          style={{
            margin: 0,
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: '#5e5e66',
          }}
        >
          PAGA · Verify
        </p>
        <h1 style={{ margin: '8px 0 4px', fontSize: 28, letterSpacing: '-0.4px' }}>
          Proof of payment
        </h1>
        <p style={{ margin: '0 0 24px', color: '#5e5e66', fontSize: 14, lineHeight: 1.45 }}>
          Confirm the amount, bank, date and reference match the PDF you were sent.
        </p>

        {busy ? (
          <p style={{ color: '#8a8a92' }}>Loading…</p>
        ) : error ? (
          <p style={{ color: '#991b1b' }}>{error}</p>
        ) : proof ? (
          <div
            style={{
              background: '#f6f5f1',
              borderRadius: 16,
              padding: '18px 18px 8px',
            }}
          >
            <Row label="Status" value={proof.statusLabel || 'Paid'} />
            <Row label="Amount" value={proof.payoutAmountLabel || '—'} strong />
            <Row
              label="Paid to"
              value={`${proof.beneficiaryName || '—'} · ${proof.payoutBankName || 'Bank'} ··${
                proof.payoutAccountLast4 || '····'
              }`}
            />
            <Row label="Date" value={proof.paidAtLabel || '—'} />
            <Row label="Reference" value={proof.paymentReference || proof.documentNo || '—'} />
            {proof.payinId ? (
              <Row
                label="Pay-in"
                value={`# ${proof.payinId}${
                  (proof.partTotal || 1) > 1
                    ? ` · part ${proof.partNo} of ${proof.partTotal}`
                    : ''
                }`}
              />
            ) : null}
          </div>
        ) : null}

        <p style={{ marginTop: 28, fontSize: 12, lineHeight: 1.5, color: '#8a8a92' }}>
          Econometrica (Pty) Ltd · FSP 52815 · Reg. 2026/785154/07
          <br />
          Questions: info@mozpaga.xyz
        </p>
      </div>
    </main>
  )
}

function Row({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 16,
        padding: '10px 0',
        borderBottom: '1px solid #e2ded3',
        fontSize: 14,
      }}
    >
      <span style={{ color: '#5e5e66' }}>{label}</span>
      <span
        style={{
          fontWeight: strong ? 700 : 600,
          textAlign: 'right',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </span>
    </div>
  )
}
