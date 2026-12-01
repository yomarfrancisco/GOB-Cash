import { NextRequest, NextResponse } from 'next/server'

const MCP_URL =
  process.env.DESK_CHATGPT_MCP_URL ||
  'https://us-central1-gobankless-dev.cloudfunctions.net/desk_chatgptActions/mcp'

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Session-Id',
    },
  })
}

export async function GET() {
  return NextResponse.json(
    { error: 'Use POST for MCP JSON-RPC (Streamable HTTP)' },
    {
      status: 405,
      headers: {
        Allow: 'POST',
        'Access-Control-Allow-Origin': '*',
      },
    }
  )
}

/** Proxy Streamable HTTP MCP to Firebase so ChatGPT can use mozpaga.xyz. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.text()
    const res = await fetch(MCP_URL, {
      method: 'POST',
      headers: {
        'content-type': req.headers.get('content-type') || 'application/json',
        accept: req.headers.get('accept') || 'application/json',
      },
      body,
      cache: 'no-store',
    })
    const text = await res.text()
    return new NextResponse(text, {
      status: res.status,
      headers: {
        'content-type': res.headers.get('content-type') || 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    })
  } catch {
    return NextResponse.json({ error: 'MCP proxy unavailable' }, { status: 502 })
  }
}
