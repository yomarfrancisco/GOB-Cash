import { NextResponse } from 'next/server'
import { DESK_OAUTH_ISSUER, DESK_OAUTH_SCOPES } from '@/lib/desk/oauthConstants'

export const dynamic = 'force-dynamic'

/** RFC 8414 — Claude discovers /authorize, /token, /register here. */
export async function GET() {
  return NextResponse.json(
    {
      issuer: DESK_OAUTH_ISSUER,
      authorization_endpoint: `${DESK_OAUTH_ISSUER}/oauth/authorize`,
      token_endpoint: `${DESK_OAUTH_ISSUER}/api/oauth/token`,
      registration_endpoint: `${DESK_OAUTH_ISSUER}/api/oauth/register`,
      scopes_supported: [...DESK_OAUTH_SCOPES],
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=60',
        'Access-Control-Allow-Origin': '*',
      },
    }
  )
}
