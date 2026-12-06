import { NextResponse } from 'next/server'
import {
  CORS_HEADERS,
  VAULT_MCP_PUBLIC,
  VAULT_OPENAPI_PUBLIC,
  VAULT_REST_PUBLIC,
} from '@/lib/vault/vaultAgentTransport'

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS })
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: 'paga-vault-agent-rest',
      version: 'v1',
      rest: VAULT_REST_PUBLIC,
      openapi: VAULT_OPENAPI_PUBLIC,
      mcp: VAULT_MCP_PUBLIC,
      note: 'Same Bearer api_key as MCP. Same vault, same rules.',
      paths: [
        'POST /pair',
        'GET /mandate|/capacity|/position|/terms|/risk',
        'GET /withdrawals',
        'GET /withdrawals/{id}',
        'POST /withdrawals (Idempotency-Key)',
        'POST /deposit-instructions',
        'POST /wallet/register',
        'POST /commit',
        'GET /openapi.json',
      ],
    },
    { headers: CORS_HEADERS }
  )
}
