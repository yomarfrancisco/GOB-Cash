import { NextResponse } from 'next/server'
import {
  DESK_OAUTH_ISSUER,
  DESK_OAUTH_SCOPES,
  DESK_PUBLIC_MCP_URL,
} from '@/lib/desk/oauthConstants'

export const dynamic = 'force-dynamic'

/** Path-aware RFC 9728 metadata for the public MCP URL. */
export async function GET() {
  return NextResponse.json(
    {
      resource: DESK_PUBLIC_MCP_URL,
      authorization_servers: [DESK_OAUTH_ISSUER],
      scopes_supported: [...DESK_OAUTH_SCOPES],
      bearer_methods_supported: ['header'],
      resource_documentation: `${DESK_OAUTH_ISSUER}/connectors/paga`,
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=60',
        'Access-Control-Allow-Origin': '*',
      },
    }
  )
}
