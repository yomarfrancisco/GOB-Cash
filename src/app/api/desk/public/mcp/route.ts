import { NextRequest, NextResponse } from 'next/server'
import { DESK_OAUTH_RESOURCE_METADATA_BY_PATH_URL } from '@/lib/desk/oauthConstants'

const PUBLIC_MCP_URL =
  process.env.DESK_PUBLIC_MCP_UPSTREAM ||
  'https://us-central1-gobankless-dev.cloudfunctions.net/desk_chatgptActions/public/mcp'

function corsHeaders(extra?: Record<string, string>) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Session-Id',
    ...(extra || {}),
  }
}

function unauthorized() {
  return new NextResponse(JSON.stringify({ error: 'unauthorized' }), {
    status: 401,
    headers: corsHeaders({
      'content-type': 'application/json',
      'WWW-Authenticate': `Bearer resource_metadata="${DESK_OAUTH_RESOURCE_METADATA_BY_PATH_URL}"`,
    }),
  })
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() })
}

export async function GET() {
  return unauthorized()
}

/** Proxy public Streamable HTTP MCP (OAuth) to Firebase. */
export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization') || ''
  if (!/^Bearer\s+\S+/i.test(auth)) {
    return unauthorized()
  }
  try {
    const body = await req.text()
    const res = await fetch(PUBLIC_MCP_URL, {
      method: 'POST',
      headers: {
        'content-type': req.headers.get('content-type') || 'application/json',
        accept: req.headers.get('accept') || 'application/json',
        authorization: auth,
      },
      body,
      cache: 'no-store',
    })
    if (res.status === 401) {
      return unauthorized()
    }
    const text = await res.text()
    return new NextResponse(text, {
      status: res.status,
      headers: corsHeaders({
        'content-type': res.headers.get('content-type') || 'application/json',
      }),
    })
  } catch {
    return NextResponse.json({ error: 'Public MCP proxy unavailable' }, { status: 502 })
  }
}
