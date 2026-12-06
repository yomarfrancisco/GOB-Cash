import { NextRequest, NextResponse } from 'next/server'
import {
  CORS_HEADERS,
  VAULT_MCP_PUBLIC,
  VAULT_OPENAPI_PUBLIC,
  VAULT_REST_PUBLIC,
  buildOpenApiDocument,
  callVaultBackend,
  mapRestToTool,
} from '@/lib/vault/vaultAgentTransport'

/**
 * REST v1 facade — same handlers as MCP / legacy {tool}.
 * Auth: Bearer api_key after POST /pair. Idempotency-Key on POST writes.
 */

type Ctx = { params: Promise<{ path?: string[] }> }

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS })
}

async function handle(req: NextRequest, ctx: Ctx) {
  const { path: segments = [] } = await ctx.params
  const route = mapRestToTool(req.method, segments)

  if (route.kind === 'openapi') {
    return NextResponse.json(buildOpenApiDocument(), {
      headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
    })
  }

  if (route.kind === 'not_found') {
    return NextResponse.json(
      {
        error: 'Not found',
        rest: VAULT_REST_PUBLIC,
        openapi: VAULT_OPENAPI_PUBLIC,
        mcp: VAULT_MCP_PUBLIC,
        note: 'Same key, same vault, same rules.',
      },
      { status: 404, headers: CORS_HEADERS }
    )
  }

  const authorization = req.headers.get('authorization')
  const idempotencyKey = req.headers.get('idempotency-key')

  if (route.kind === 'pair') {
    let body: Record<string, unknown> = {}
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      body = {}
    }
    const upstream = await callVaultBackend({
      tool: 'pair',
      body,
      authorization: null,
    })
    // Annotate twin URLs on pair success
    if (
      upstream.status < 400 &&
      upstream.json &&
      typeof upstream.json === 'object'
    ) {
      const enriched = {
        ...(upstream.json as Record<string, unknown>),
        mcp_server: VAULT_MCP_PUBLIC,
        rest_base: VAULT_REST_PUBLIC,
        openapi: VAULT_OPENAPI_PUBLIC,
        note:
          'Same api_key for MCP and REST. Same vault, same rules. Store api_key securely.',
      }
      return NextResponse.json(enriched, {
        status: upstream.status,
        headers: CORS_HEADERS,
      })
    }
    return new NextResponse(upstream.text, {
      status: upstream.status,
      headers: { 'content-type': 'application/json', ...CORS_HEADERS },
    })
  }

  if (route.kind === 'withdrawal_by_id') {
    const id = segments[1]
    const upstream = await callVaultBackend({
      tool: 'get_withdrawal',
      body: { id },
      authorization,
    })
    return new NextResponse(upstream.text, {
      status: upstream.status,
      headers: { 'content-type': 'application/json', ...CORS_HEADERS },
    })
  }

  // tool GET/POST
  let body: Record<string, unknown> = {}
  if (route.method === 'POST') {
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      body = {}
    }
  } else if (route.bodyFrom === 'query') {
    const sp = req.nextUrl.searchParams
    const limit = sp.get('limit')
    if (limit) body.limit = Number(limit)
  }

  const upstream = await callVaultBackend({
    tool: route.tool,
    body,
    authorization,
    idempotencyKey: route.method === 'POST' ? idempotencyKey : null,
  })
  return new NextResponse(upstream.text, {
    status: upstream.status,
    headers: { 'content-type': 'application/json', ...CORS_HEADERS },
  })
}

export async function GET(req: NextRequest, ctx: Ctx) {
  return handle(req, ctx)
}

export async function POST(req: NextRequest, ctx: Ctx) {
  return handle(req, ctx)
}
