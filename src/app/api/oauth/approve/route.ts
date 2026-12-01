import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/firebase-admin'
import { createAuthCode, getOauthClient } from '@/lib/desk/oauthStore'
import {
  DESK_OAUTH_SCOPES,
  DESK_PUBLIC_MCP_URL,
  isAllowedRedirectUri,
} from '@/lib/desk/oauthConstants'

export const dynamic = 'force-dynamic'

/**
 * Authenticated approve: Firebase ID token → authorization code → redirect to Claude.
 */
export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const match = authHeader.match(/^Bearer\s+(.+)$/i)
    if (!match?.[1]) {
      return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
    }
    const decoded = await getAuth().verifyIdToken(match[1])
    const uid = decoded.uid
    if (!uid) return NextResponse.json({ error: 'Sign in required' }, { status: 401 })

    const body = (await req.json()) as Record<string, unknown>
    const clientId = String(body.client_id || '')
    const redirectUri = String(body.redirect_uri || '')
    const codeChallenge = String(body.code_challenge || '')
    const codeChallengeMethod = String(body.code_challenge_method || 'S256')
    const state = body.state != null ? String(body.state) : ''
    const scope = String(body.scope || DESK_OAUTH_SCOPES.join(' '))
    const resource = String(body.resource || DESK_PUBLIC_MCP_URL)

    if (!clientId || !redirectUri || !codeChallenge) {
      return NextResponse.json({ error: 'Missing OAuth parameters' }, { status: 400 })
    }
    if (!isAllowedRedirectUri(redirectUri)) {
      return NextResponse.json({ error: 'redirect_uri not allowed' }, { status: 400 })
    }
    const client = await getOauthClient(clientId)
    if (!client) {
      return NextResponse.json({ error: 'Unknown client_id' }, { status: 400 })
    }
    if (!client.redirectUris.includes(redirectUri) && !isAllowedRedirectUri(redirectUri)) {
      return NextResponse.json({ error: 'redirect_uri not registered' }, { status: 400 })
    }

    const code = await createAuthCode({
      uid,
      clientId,
      redirectUri,
      codeChallenge,
      codeChallengeMethod,
      scope,
      resource: resource || DESK_PUBLIC_MCP_URL,
    })

    const url = new URL(redirectUri)
    url.searchParams.set('code', code)
    if (state) url.searchParams.set('state', state)

    return NextResponse.json({ ok: true, redirect_to: url.toString() })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'approve_failed'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
