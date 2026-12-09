import { NextRequest, NextResponse } from 'next/server'
import {
  CORS_HEADERS,
  VAULT_MCP_PUBLIC,
  VAULT_OPENAPI_PUBLIC,
  VAULT_REST_PUBLIC,
} from '@/lib/vault/vaultAgentTransport'
import { UNIFIED_MCP_URL } from '@/lib/paga/unifiedMcpCatalog'

/**
 * Legacy vault MCP URL — aliases the unified PAGA MCP.
 * REST twin at /api/vault/rest/v1 stays unchanged.
 */

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS })
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: 'paga-unified-agent',
      successor: UNIFIED_MCP_URL,
      legacy: VAULT_MCP_PUBLIC,
      rest: VAULT_REST_PUBLIC,
      openapi: VAULT_OPENAPI_PUBLIC,
      note:
        'Vault MCP URL aliases the unified server. Prefer registering ' +
        UNIFIED_MCP_URL +
        '. REST endpoints unchanged.',
    },
    { headers: CORS_HEADERS }
  )
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.text()
    const res = await fetch(
      process.env.PAGA_UNIFIED_MCP_URL || `${req.nextUrl.origin}/api/paga/mcp`,
      {
        method: 'POST',
        headers: {
          'content-type': req.headers.get('content-type') || 'application/json',
          accept: req.headers.get('accept') || 'application/json',
          authorization: req.headers.get('authorization') || '',
          'idempotency-key': req.headers.get('idempotency-key') || '',
        },
        body,
        cache: 'no-store',
      }
    )
    const text = await res.text()
    return new NextResponse(text, {
      status: res.status,
      headers: {
        'content-type': res.headers.get('content-type') || 'application/json',
        ...CORS_HEADERS,
      },
    })
  } catch {
    return NextResponse.json(
      { error: 'MCP proxy unavailable' },
      { status: 502, headers: CORS_HEADERS }
    )
  }
}
