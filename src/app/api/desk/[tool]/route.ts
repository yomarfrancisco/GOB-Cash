import { NextRequest, NextResponse } from 'next/server'

const ACTIONS_BASE =
  process.env.DESK_CHATGPT_ACTIONS_URL ||
  'https://us-central1-gobankless-dev.cloudfunctions.net/desk_chatgptActions'

const ALLOWED = new Set([
  'pair',
  'get_rates',
  'get_payments',
  'get_linked_banks',
  'get_mandate',
  'split_payout',
])

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    },
  })
}

/** Proxy ChatGPT Actions REST tools to Firebase. */
export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ tool: string }> }
) {
  const { tool } = await ctx.params
  if (!ALLOWED.has(tool)) {
    return NextResponse.json({ error: 'Unknown tool' }, { status: 404 })
  }
  try {
    const body = await req.text()
    const res = await fetch(`${ACTIONS_BASE}/${tool}`, {
      method: 'POST',
      headers: {
        'content-type': req.headers.get('content-type') || 'application/json',
        authorization: req.headers.get('authorization') || '',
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
    return NextResponse.json({ error: 'Desk tool proxy unavailable' }, { status: 502 })
  }
}
