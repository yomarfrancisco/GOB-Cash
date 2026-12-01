'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { getAuth } from 'firebase/auth'
import { getFirebaseApp } from '@/lib/firebase'
import { useAuthStore } from '@/store/auth'
import { DESK_PUBLIC_MCP_URL } from '@/lib/desk/oauthConstants'

function AuthorizeInner() {
  const params = useSearchParams()
  const isAuthed = useAuthStore((s) => s.isAuthed)
  const authReady = useAuthStore((s) => s.authReady)
  const openAuthEntryLogin = useAuthStore((s) => s.openAuthEntryLogin)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const oauth = useMemo(
    () => ({
      clientId: params.get('client_id') || '',
      redirectUri: params.get('redirect_uri') || '',
      state: params.get('state') || '',
      codeChallenge: params.get('code_challenge') || '',
      codeChallengeMethod: params.get('code_challenge_method') || 'S256',
      scope: params.get('scope') || 'desk.read',
      resource: params.get('resource') || DESK_PUBLIC_MCP_URL,
      responseType: params.get('response_type') || 'code',
    }),
    [params]
  )

  useEffect(() => {
    if (!authReady) return
    if (!isAuthed) openAuthEntryLogin()
  }, [authReady, isAuthed, openAuthEntryLogin])

  const onApprove = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const app = getFirebaseApp()
      const user = getAuth(app).currentUser
      if (!user) {
        openAuthEntryLogin()
        setBusy(false)
        return
      }
      const idToken = await user.getIdToken()
      const res = await fetch('/api/oauth/approve', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          client_id: oauth.clientId,
          redirect_uri: oauth.redirectUri,
          state: oauth.state,
          code_challenge: oauth.codeChallenge,
          code_challenge_method: oauth.codeChallengeMethod,
          scope: oauth.scope,
          resource: oauth.resource,
        }),
      })
      const json = (await res.json()) as { ok?: boolean; redirect_to?: string; error?: string }
      if (!res.ok || !json.redirect_to) {
        setError(json.error || 'Could not approve')
        setBusy(false)
        return
      }
      window.location.href = json.redirect_to
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not approve')
      setBusy(false)
    }
  }

  const onDeny = () => {
    if (!oauth.redirectUri) return
    try {
      const url = new URL(oauth.redirectUri)
      url.searchParams.set('error', 'access_denied')
      if (oauth.state) url.searchParams.set('state', oauth.state)
      window.location.href = url.toString()
    } catch {
      setError('Invalid redirect_uri')
    }
  }

  return (
    <main
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: '#f4f4f5',
        fontFamily: "var(--font-dm-sans), 'DM Sans', system-ui, sans-serif",
        color: '#18181b',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: '#fff',
          borderRadius: 22,
          padding: '22px 18px 18px',
          boxShadow: '0 12px 40px rgba(24,24,27,0.12)',
        }}
      >
        <div style={{ fontSize: 13, fontWeight: 700, color: '#8e8e93', letterSpacing: '0.04em' }}>
          PAGA
        </div>
        <h1 style={{ margin: '8px 0 0', fontSize: 20, fontWeight: 700, lineHeight: 1.3 }}>
          Allow Claude to read your desk?
        </h1>
        <p style={{ margin: '10px 0 0', fontSize: 14, lineHeight: 1.45, color: '#5e5e66' }}>
          Read-only access to your live rates, pay-in and payout status, and linked banks. It cannot
          pay in, move money, or change your accounts.
        </p>
        <ul
          style={{
            margin: '14px 0 0',
            padding: '12px 14px',
            listStyle: 'none',
            background: '#fafafa',
            borderRadius: 14,
            border: '1px solid #ece8dd',
            fontSize: 13,
            lineHeight: 1.45,
            color: '#3a3a40',
          }}
        >
          <li>✓ See rates, cut-off and delivery</li>
          <li>✓ See your reference and payment status</li>
          <li>✓ See linked payout banks (masked)</li>
          <li style={{ marginTop: 6, color: '#8e8e93' }}>✗ No payouts or account changes</li>
        </ul>
        {!isAuthed ? (
          <p style={{ margin: '14px 0 0', fontSize: 13, color: '#b45309' }}>
            Sign in with your PAGA account to continue.
          </p>
        ) : null}
        {error ? (
          <p style={{ margin: '12px 0 0', fontSize: 13, fontWeight: 600, color: '#b42318' }}>
            {error}
          </p>
        ) : null}
        <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <button
            type="button"
            onClick={onDeny}
            disabled={busy}
            style={{
              height: 48,
              borderRadius: 999,
              border: '1.5px solid #18181b',
              background: '#fff',
              fontWeight: 700,
              fontSize: 15,
              cursor: 'pointer',
            }}
          >
            Deny
          </button>
          <button
            type="button"
            onClick={() => void onApprove()}
            disabled={busy || !isAuthed || !oauth.clientId || !oauth.redirectUri}
            style={{
              height: 48,
              borderRadius: 999,
              border: 'none',
              background: '#18181b',
              color: '#fff',
              fontWeight: 700,
              fontSize: 15,
              cursor: 'pointer',
              opacity: busy || !isAuthed ? 0.55 : 1,
            }}
          >
            {busy ? 'Allowing…' : 'Allow'}
          </button>
        </div>
      </div>
    </main>
  )
}

export default function OauthAuthorizePage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Loading…</div>}>
      <AuthorizeInner />
    </Suspense>
  )
}
