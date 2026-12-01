import { NextResponse } from 'next/server'

const PUBLIC_PROOFS_URL =
  process.env.PUBLIC_VAULT_PROOFS_URL ||
  'https://us-central1-gobankless-dev.cloudfunctions.net/public_vaultProofs'

/** Public proof mirror — proxies the Firebase JSON (no secrets). */
export async function GET() {
  try {
    const res = await fetch(PUBLIC_PROOFS_URL, {
      next: { revalidate: 60 },
      headers: { accept: 'application/json' },
    })
    const data = await res.json()
    return NextResponse.json(data, {
      status: res.status,
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
      },
    })
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Proofs unavailable' },
      { status: 502 }
    )
  }
}
