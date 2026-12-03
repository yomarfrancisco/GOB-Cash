import { NextRequest, NextResponse } from 'next/server'

/**
 * Part 28+ — proxy vault capital-agent HTTP tools through mozpaga.xyz so
 * Cursor / OpenClaw / Claude Code are not blocked on *.cloudfunctions.net.
 *
 * Body: { "tool": "pair" | "get_position" | …, … }
 * Auth: Authorization: Bearer <api_key> (after pair)
 */
const VAULT_MCP_URL =
  process.env.VAULT_MCP_URL ||
  'https://us-central1-gobankless-dev.cloudfunctions.net/vault_mcpEarnAgent'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: 'paga-vault-agent',
      usage:
        'POST JSON { "tool": "pair"|"get_capacity"|"get_position"|… }. After pair, send Authorization: Bearer <api_key>.',
      preferredHost: 'https://www.mozpaga.xyz/api/vault/mcp',
      job: 'Check capacity and position; deposit/commit within limits; withdraw to the agent wallet only.',
      treasury: '2pVRNVuUekuTgpY7nCj7aUD1mZ7LApBNspxVCiuTYHyh',
      mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      fundFirst:
        'Tell the human this Solana USDC treasury address, then call deposit_instructions for solanaPayUrl (no SIWS).',
    },
    { headers: CORS }
  )
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.text()
    const res = await fetch(VAULT_MCP_URL, {
      method: 'POST',
      headers: {
        'content-type': req.headers.get('content-type') || 'application/json',
        accept: req.headers.get('accept') || 'application/json',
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
        ...CORS,
      },
    })
  } catch {
    return NextResponse.json({ error: 'Vault MCP proxy unavailable' }, { status: 502, headers: CORS })
  }
}
