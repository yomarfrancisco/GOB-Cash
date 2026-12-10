import type { Metadata } from 'next'
import Link from 'next/link'
import { DESK_PUBLIC_MCP_URL } from '@/lib/desk/oauthConstants'

export const metadata: Metadata = {
  title: 'PAGA Desk connector — Claude',
  description:
    'Connect Claude to PAGA for live rates, pay-in and payout status. Read-only. Sign in with your PAGA account.',
}

const page: React.CSSProperties = {
  minHeight: '100%',
  padding: '48px 24px 96px',
  maxWidth: 720,
  margin: '0 auto',
  fontFamily: "'DM Sans', system-ui, sans-serif",
  color: '#18181b',
  background: '#fff',
}

const body: React.CSSProperties = {
  fontSize: 15,
  lineHeight: 1.6,
  color: '#3a3a40',
  margin: '0 0 14px',
}

const h2: React.CSSProperties = {
  fontSize: 17,
  fontWeight: 700,
  margin: '28px 0 10px',
}

const code: React.CSSProperties = {
  display: 'block',
  padding: '12px 14px',
  background: '#f4f4f5',
  borderRadius: 12,
  fontSize: 13,
  wordBreak: 'break-all',
  margin: '0 0 14px',
}

export default function PagaConnectorDocsPage() {
  return (
    <main style={page}>
      <p style={{ fontSize: 13, fontWeight: 700, color: '#8e8e93', margin: 0 }}>PAGA</p>
      <h1 style={{ fontSize: 28, fontWeight: 700, margin: '8px 0 12px', letterSpacing: '-0.4px' }}>
        Desk connector for Claude
      </h1>
      <p style={body}>
        The public PAGA connector lets Claude read your live corridor rate, pay-in reference and
        status, liquidity headroom, and linked banks. It is <strong>read-only</strong>: it cannot
        pay in, split payouts, or change accounts.
      </p>

      <h2 style={h2}>MCP URL</h2>
      <code style={code}>{DESK_PUBLIC_MCP_URL}</code>
      <p style={body}>
        Auth: OAuth 2.0. When you connect in Claude, you sign in on mozpaga.xyz and Allow once.
      </p>

      <h2 style={h2}>What it can see</h2>
      <ul style={{ ...body, paddingLeft: 20 }}>
        <li>Live MZN/ZAR sell rate, cut-off and delivery windows</li>
        <li>Your payment reference and shared pay-in accounts</li>
        <li>Whether your pay-in or payout is in the system</li>
        <li>Instant ZAR headroom for today (desk reserve ∩ your daily cap)</li>
        <li>Masked linked payout banks</li>
      </ul>

      <h2 style={h2}>What it cannot do</h2>
      <ul style={{ ...body, paddingLeft: 20 }}>
        <li>Move money or approve payouts</li>
        <li>Change your payout account</li>
        <li>See anyone else&apos;s data</li>
      </ul>

      <h2 style={h2}>Private / advanced</h2>
      <p style={body}>
        Operators who need the Copy-prompt flow (pairing code) should use the unified private MCP at{' '}
        <code>https://www.mozpaga.xyz/api/paga/mcp</code> (pair via{' '}
        <code>https://www.mozpaga.xyz/api/paga/pair</code>). That path stays invite-style and is
        separate from this directory listing. Legacy aliases{' '}
        <code>/api/desk/mcp</code> and <code>/api/vault/mcp</code> still resolve to the same server.
      </p>

      <h2 style={h2}>Privacy</h2>
      <p style={body}>
        See our{' '}
        <Link href="/privacy" style={{ color: '#18181b', fontWeight: 700 }}>
          Privacy Notice
        </Link>
        . Desk connector access is granted by you at Allow, scoped to your signed-in account, and
        can be revoked by disconnecting the connector in Claude and/or signing out of PAGA sessions.
      </p>

      <h2 style={h2}>Support</h2>
      <p style={body}>
        Email{' '}
        <a href="mailto:hello@mozpaga.xyz" style={{ color: '#18181b', fontWeight: 700 }}>
          hello@mozpaga.xyz
        </a>
        .
      </p>
    </main>
  )
}
