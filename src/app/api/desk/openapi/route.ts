import { NextResponse } from 'next/server'

const OPENAPI_URL =
  process.env.DESK_CHATGPT_OPENAPI_URL ||
  'https://us-central1-gobankless-dev.cloudfunctions.net/desk_chatgptActions/openapi.json'

/** Public OpenAPI for ChatGPT Custom GPT Actions import. */
export async function GET() {
  try {
    const res = await fetch(OPENAPI_URL, {
      cache: 'no-store',
      headers: { accept: 'application/json' },
    })
    const data = await res.json()
    return NextResponse.json(data, {
      status: res.status,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      },
    })
  } catch {
    return NextResponse.json({ ok: false, error: 'OpenAPI unavailable' }, { status: 502 })
  }
}
