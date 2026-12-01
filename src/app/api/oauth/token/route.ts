import { NextRequest, NextResponse } from 'next/server'
import { exchangeAuthCode, refreshAccessToken } from '@/lib/desk/oauthStore'

export const dynamic = 'force-dynamic'

function cors(res: NextResponse) {
  res.headers.set('Access-Control-Allow-Origin', '*')
  res.headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  return res
}

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 204 }))
}

async function parseBody(req: NextRequest): Promise<Record<string, string>> {
  const ctype = req.headers.get('content-type') || ''
  if (ctype.includes('application/json')) {
    const json = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(json)) out[k] = String(v ?? '')
    return out
  }
  const text = await req.text()
  const params = new URLSearchParams(text)
  const out: Record<string, string> = {}
  params.forEach((v, k) => {
    out[k] = v
  })
  return out
}

export async function POST(req: NextRequest) {
  try {
    const body = await parseBody(req)
    const grant = String(body.grant_type || '')
    const clientId = String(body.client_id || '')

    if (grant === 'authorization_code') {
      const tokens = await exchangeAuthCode({
        code: String(body.code || ''),
        clientId,
        redirectUri: String(body.redirect_uri || ''),
        codeVerifier: String(body.code_verifier || ''),
        resource: body.resource ? String(body.resource) : undefined,
      })
      return cors(
        NextResponse.json({
          access_token: tokens.accessToken,
          token_type: 'Bearer',
          expires_in: tokens.expiresIn,
          refresh_token: tokens.refreshToken,
          scope: tokens.scope,
        })
      )
    }

    if (grant === 'refresh_token') {
      const tokens = await refreshAccessToken({
        refreshToken: String(body.refresh_token || ''),
        clientId,
        resource: body.resource ? String(body.resource) : undefined,
      })
      return cors(
        NextResponse.json({
          access_token: tokens.accessToken,
          token_type: 'Bearer',
          expires_in: tokens.expiresIn,
          refresh_token: tokens.refreshToken,
          scope: tokens.scope,
        })
      )
    }

    return cors(NextResponse.json({ error: 'unsupported_grant_type' }, { status: 400 }))
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 400
    const message = err instanceof Error ? err.message : 'invalid_request'
    return cors(NextResponse.json({ error: message }, { status }))
  }
}
