import { NextRequest, NextResponse } from 'next/server'
import {
  CORS_HEADERS,
  VAULT_AGENT_TOOLS,
  VAULT_MCP_PUBLIC,
  VAULT_OPENAPI_PUBLIC,
  VAULT_REST_PUBLIC,
  callVaultBackend,
} from '@/lib/vault/vaultAgentTransport'

/**
 * Vault agent MCP endpoint.
 *
 * 1) Real MCP (JSON-RPC 2.0): initialize | tools/list | tools/call
 * 2) Legacy alias (deprecated): POST { "tool": "…" } → same handlers
 *
 * Hosts: prefer registering this URL as an MCP server.
 * REST twin: /api/vault/rest/v1 + openapi.json — same key, same vault, same rules.
 */

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS })
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: 'paga-vault-agent',
      protocol: 'MCP JSON-RPC 2.0 (Streamable HTTP) + legacy {tool} alias',
      mcp: VAULT_MCP_PUBLIC,
      rest: VAULT_REST_PUBLIC,
      openapi: VAULT_OPENAPI_PUBLIC,
      note: 'Same Bearer api_key, same vault, same rules. Prefer MCP registration; use OpenAPI/REST if the host only allows HTTP.',
      usage:
        'MCP: POST JSON-RPC initialize / tools/list / tools/call. Legacy: POST { "tool": "pair"|… }. Auth: Bearer <api_key> after pair.',
      treasury: '2pVRNVuUekuTgpY7nCj7aUD1mZ7LApBNspxVCiuTYHyh',
      mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    },
    { headers: CORS_HEADERS }
  )
}

type JsonRpcReq = {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

function rpcResult(id: string | number | null | undefined, result: unknown) {
  return { jsonrpc: '2.0', id: id ?? null, result }
}

function rpcError(
  id: string | number | null | undefined,
  code: number,
  message: string,
  data?: unknown
) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: { code, message, ...(data != null ? { data } : {}) },
  }
}

async function handleJsonRpc(
  msg: JsonRpcReq,
  authorization: string | null,
  idempotencyKey: string | null
): Promise<Record<string, unknown>> {
  const method = String(msg.method || '')
  const id = msg.id ?? null
  const params = (msg.params || {}) as Record<string, unknown>

  if (method === 'initialize') {
    return rpcResult(id, {
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: {
        name: 'paga-vault-agent',
        version: '1.0.0',
      },
      instructions:
        'PAGA vault capital agent. Pair with a code, then use tools under Bearer api_key. Same facility as REST OpenAPI. Withdrawals only to the agent wallet. SIWS in the PAGA app when needsSiws.',
    })
  }

  if (method === 'notifications/initialized' || method === 'initialized') {
    // Notification — no response body required; return empty ack for HTTP.
    return rpcResult(id, {})
  }

  if (method === 'ping') {
    return rpcResult(id, {})
  }

  if (method === 'tools/list') {
    return rpcResult(id, {
      tools: VAULT_AGENT_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      })),
    })
  }

  if (method === 'tools/call') {
    const name = String(params.name || params.tool || '').trim()
    const args =
      params.arguments && typeof params.arguments === 'object'
        ? (params.arguments as Record<string, unknown>)
        : {}
    if (!name) {
      return rpcError(id, -32602, 'tools/call requires params.name')
    }
    const upstream = await callVaultBackend({
      tool: name,
      body: args,
      authorization,
      idempotencyKey:
        idempotencyKey ||
        (args.idempotencyKey != null ? String(args.idempotencyKey) : null),
    })
    const isErr = upstream.status >= 400
    return rpcResult(id, {
      content: [
        {
          type: 'text',
          text: typeof upstream.json === 'string'
            ? upstream.json
            : JSON.stringify(upstream.json, null, 2),
        },
      ],
      isError: isErr,
      structuredContent: upstream.json,
      _meta: { httpStatus: upstream.status },
    })
  }

  // Allow method: "tools/<name>" shorthand some clients use
  if (method.startsWith('tools/')) {
    const name = method.replace(/^tools\//, '')
    if (name && name !== 'list' && name !== 'call') {
      const upstream = await callVaultBackend({
        tool: name,
        body: params,
        authorization,
        idempotencyKey,
      })
      return rpcResult(id, {
        content: [
          {
            type: 'text',
            text: JSON.stringify(upstream.json, null, 2),
          },
        ],
        isError: upstream.status >= 400,
        structuredContent: upstream.json,
      })
    }
  }

  return rpcError(id, -32601, `Method not found: ${method}`)
}

export async function POST(req: NextRequest) {
  const authorization = req.headers.get('authorization')
  const idempotencyKey = req.headers.get('idempotency-key')
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body' },
      { status: 400, headers: CORS_HEADERS }
    )
  }

  // --- Real MCP: JSON-RPC 2.0 (single or batch) ---
  if (Array.isArray(body)) {
    const out = []
    for (const msg of body as JsonRpcReq[]) {
      out.push(await handleJsonRpc(msg, authorization, idempotencyKey))
    }
    return NextResponse.json(out, { headers: CORS_HEADERS })
  }

  const obj = (body || {}) as Record<string, unknown>
  const hasLegacyTool = obj.tool != null && String(obj.tool).trim() !== ''
  const isJsonRpc =
    obj.jsonrpc === '2.0' ||
    (!hasLegacyTool && typeof obj.method === 'string' && String(obj.method).length > 0)

  if (isJsonRpc) {
    const out = await handleJsonRpc(obj as JsonRpcReq, authorization, idempotencyKey)
    return NextResponse.json(out, { headers: CORS_HEADERS })
  }

  // --- Legacy { tool } alias (deprecated) ---
  const legacy = obj
  const tool = String(legacy.tool || '')
    .replace(/^tools\//, '')
    .trim()
  if (!tool) {
    return NextResponse.json(
      {
        error: 'Expected MCP JSON-RPC (method) or legacy { "tool": "…" }',
        mcp: VAULT_MCP_PUBLIC,
        openapi: VAULT_OPENAPI_PUBLIC,
      },
      { status: 400, headers: CORS_HEADERS }
    )
  }

  const upstream = await callVaultBackend({
    tool,
    body: legacy,
    authorization,
    idempotencyKey,
  })
  return new NextResponse(upstream.text, {
    status: upstream.status,
    headers: {
      'content-type': 'application/json',
      ...CORS_HEADERS,
      'Deprecation': 'true',
      'Link': `<${VAULT_MCP_PUBLIC}>; rel="successor-version"`,
    },
  })
}
