import { NextRequest, NextResponse } from 'next/server'
import { registerOauthClient } from '@/lib/desk/oauthStore'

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

/** RFC 7591 Dynamic Client Registration for Claude. */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const client = await registerOauthClient({
      clientName: body.client_name ? String(body.client_name) : undefined,
      redirectUris: Array.isArray(body.redirect_uris)
        ? body.redirect_uris.map(String)
        : undefined,
      tokenEndpointAuthMethod: body.token_endpoint_auth_method
        ? String(body.token_endpoint_auth_method)
        : 'none',
    })
    return cors(
      NextResponse.json(
        {
          client_id: client.clientId,
          client_name: client.clientName,
          redirect_uris: client.redirectUris,
          token_endpoint_auth_method: client.tokenEndpointAuthMethod,
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          client_id_issued_at: Math.floor(client.createdAtMs / 1000),
        },
        { status: 201 }
      )
    )
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 400
    const message = err instanceof Error ? err.message : 'registration_failed'
    return cors(NextResponse.json({ error: message }, { status }))
  }
}
