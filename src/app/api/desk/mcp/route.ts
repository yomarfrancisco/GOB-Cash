import { NextRequest, NextResponse } from 'next/server'

/**
 * Legacy desk MCP URL — proxies to the unified PAGA MCP so one install works
 * whether the host was given /api/desk/mcp or /api/paga/mcp.
 */
const UNIFIED = 'https://www.mozpaga.xyz/api/paga/mcp'

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Authorization, Content-Type, Accept, Idempotency-Key, Mcp-Session-Id',
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() })
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: 'paga-unified-agent',
      successor: UNIFIED,
      note: 'Desk MCP URL aliases the unified server. Prefer registering ' + UNIFIED,
    },
    { headers: corsHeaders() }
  )
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.text()
    const res = await fetch(
      process.env.PAGA_UNIFIED_MCP_URL ||
        `${req.nextUrl.origin}/api/paga/mcp`,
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
        ...corsHeaders(),
      },
    })
  } catch {
    return NextResponse.json({ error: 'MCP proxy unavailable' }, { status: 502, headers: corsHeaders() })
  }
}
