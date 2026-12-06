/**
 * Shared vault agent transport: tool catalog, REST↔tool map, MCP schemas.
 * Both /api/vault/mcp and /api/vault/rest/v1 are thin facades over the same
 * Cloud Function handlers (vault_mcpEarnAgent).
 */

export const VAULT_MCP_BACKEND =
  process.env.VAULT_MCP_URL ||
  'https://us-central1-gobankless-dev.cloudfunctions.net/vault_mcpEarnAgent'

export const VAULT_MCP_PUBLIC = 'https://www.mozpaga.xyz/api/vault/mcp'
export const VAULT_REST_PUBLIC = 'https://www.mozpaga.xyz/api/vault/rest/v1'
export const VAULT_OPENAPI_PUBLIC =
  'https://www.mozpaga.xyz/api/vault/rest/v1/openapi.json'

export type VaultToolDef = {
  name: string
  description: string
  /** JSON Schema–ish input for MCP tools/list */
  inputSchema: Record<string, unknown>
}

/** Canonical tools exposed to agents (MCP tools/list + OpenAPI). */
export const VAULT_AGENT_TOOLS: VaultToolDef[] = [
  {
    name: 'pair',
    description: 'Exchange a one-time pairing code for an API key.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string' },
        name: { type: 'string' },
      },
      required: ['code'],
    },
  },
  {
    name: 'get_mandate',
    description: 'Return mandate limits, treasury, and first-job tools.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_capacity',
    description: 'Vault capacity / utilisation for this cycle.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_position',
    description: 'Current vault position for the paired agent.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_terms',
    description: 'Facility terms (clock, return rule, risk).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_risk_disclosure',
    description: 'Risk disclosure for suppliers.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_withdrawal_status',
    description: 'Pending + recent withdrawals (list).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_withdrawal',
    description: 'Single withdrawal by id.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'get_cycle_history',
    description: 'Recent cycle history.',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number' } },
    },
  },
  {
    name: 'get_cycle_risk',
    description: 'Delivery / cycle risk summary.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_opportunity',
    description: 'Live cycle opportunity feed.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_data_catalog',
    description: 'Pricing / risk data catalog.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_float_series',
    description: 'Recent vault float snapshots.',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number' } },
    },
  },
  {
    name: 'get_market_risk',
    description: 'Market / sovereign risk snapshot.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'register_agent_wallet',
    description: 'Register agent Solana wallet (SIWS).',
    inputSchema: {
      type: 'object',
      properties: {
        address: { type: 'string' },
        message: { type: 'string' },
        signature: { type: 'string' },
      },
    },
  },
  {
    name: 'deposit_instructions',
    description: 'Treasury + Solana Pay URL for funding (no SIWS).',
    inputSchema: {
      type: 'object',
      properties: { amountUsdc: { type: 'number' } },
    },
  },
  {
    name: 'commit_to_cycle',
    description: 'Commit idle residual into the cycle (SIWS may be required).',
    inputSchema: {
      type: 'object',
      properties: {
        amountUsdc: { type: 'number' },
        idempotencyKey: { type: 'string' },
      },
    },
  },
  {
    name: 'request_withdrawal',
    description: 'Withdraw idle/offered USDC to the agent wallet (SIWS).',
    inputSchema: {
      type: 'object',
      properties: {
        amountUsdc: { type: 'number' },
        idempotencyKey: { type: 'string' },
        message: { type: 'string' },
        signature: { type: 'string' },
        address: { type: 'string' },
      },
    },
  },
  {
    name: 'cancel_offer',
    description: 'Cancel an open offer / commitment.',
    inputSchema: {
      type: 'object',
      properties: {
        amountUsdc: { type: 'number' },
        idempotencyKey: { type: 'string' },
      },
    },
  },
]

export type RestRoute =
  | { kind: 'pair'; method: 'POST' }
  | { kind: 'tool'; method: 'GET' | 'POST'; tool: string; bodyFrom?: 'query' | 'json' }
  | { kind: 'withdrawal_by_id'; method: 'GET' }
  | { kind: 'openapi'; method: 'GET' }
  | { kind: 'not_found' }

/**
 * Map REST path (after /rest/v1/) + method → backend tool call.
 * Paths are lowercase segments without leading slash.
 */
export function mapRestToTool(
  method: string,
  segments: string[]
): RestRoute {
  const m = method.toUpperCase()
  const [a, b] = segments.map((s) => s.toLowerCase())

  if (a === 'openapi.json' || (a === 'openapi' && !b)) {
    return { kind: 'openapi', method: 'GET' }
  }
  if (m === 'POST' && a === 'pair' && !b) return { kind: 'pair', method: 'POST' }
  if (m === 'GET' && a === 'mandate' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_mandate' }
  if (m === 'GET' && a === 'capacity' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_capacity' }
  if (m === 'GET' && a === 'position' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_position' }
  if (m === 'GET' && a === 'terms' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_terms' }
  if (m === 'GET' && a === 'risk' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_risk_disclosure' }
  if (m === 'GET' && a === 'cycles' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_cycle_history', bodyFrom: 'query' }
  if (m === 'GET' && a === 'cycle-risk' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_cycle_risk' }
  if (m === 'GET' && a === 'opportunity' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_opportunity' }
  if (m === 'GET' && a === 'catalog' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_data_catalog' }
  if (m === 'GET' && a === 'float' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_float_series', bodyFrom: 'query' }
  if (m === 'GET' && a === 'market-risk' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_market_risk' }
  if (m === 'POST' && a === 'wallet' && b === 'register')
    return { kind: 'tool', method: 'POST', tool: 'register_agent_wallet' }
  if (m === 'POST' && a === 'deposit-instructions' && !b)
    return { kind: 'tool', method: 'POST', tool: 'deposit_instructions' }
  if (m === 'POST' && a === 'commit' && !b)
    return { kind: 'tool', method: 'POST', tool: 'commit_to_cycle' }
  if (m === 'POST' && a === 'cancel-offer' && !b)
    return { kind: 'tool', method: 'POST', tool: 'cancel_offer' }
  if (m === 'POST' && a === 'withdrawals' && !b)
    return { kind: 'tool', method: 'POST', tool: 'request_withdrawal' }
  if (m === 'GET' && a === 'withdrawals' && !b)
    return { kind: 'tool', method: 'GET', tool: 'get_withdrawal_status' }
  if (m === 'GET' && a === 'withdrawals' && b)
    return { kind: 'withdrawal_by_id', method: 'GET' }

  return { kind: 'not_found' }
}

export function buildOpenApiDocument() {
  return {
    openapi: '3.0.3',
    info: {
      title: 'PAGA vault agent API',
      version: '1.0.0',
      description:
        'REST facade over the same vault handlers as MCP. Same Bearer api_key after pair; same SIWS rules. Preferred MCP: ' +
        VAULT_MCP_PUBLIC,
    },
    servers: [{ url: VAULT_REST_PUBLIC }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'paga_…' },
      },
      parameters: {
        IdempotencyKey: {
          name: 'Idempotency-Key',
          in: 'header',
          required: false,
          schema: { type: 'string' },
          description: 'Required for safe retries on POST writes.',
        },
      },
    },
    paths: {
      '/pair': {
        post: {
          summary: 'Pair with code',
          security: [],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['code'],
                  properties: {
                    code: { type: 'string' },
                    name: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
      '/mandate': { get: { summary: 'Mandate', security: [{ bearerAuth: [] }] } },
      '/capacity': { get: { summary: 'Capacity', security: [{ bearerAuth: [] }] } },
      '/position': { get: { summary: 'Position', security: [{ bearerAuth: [] }] } },
      '/terms': { get: { summary: 'Terms', security: [{ bearerAuth: [] }] } },
      '/withdrawals': {
        get: { summary: 'List withdrawals', security: [{ bearerAuth: [] }] },
        post: {
          summary: 'Request withdrawal',
          security: [{ bearerAuth: [] }],
          parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }],
        },
      },
      '/withdrawals/{id}': {
        get: {
          summary: 'Get withdrawal by id',
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          ],
        },
      },
      '/deposit-instructions': {
        post: { summary: 'Deposit instructions', security: [{ bearerAuth: [] }] },
      },
      '/wallet/register': {
        post: { summary: 'Register agent wallet (SIWS)', security: [{ bearerAuth: [] }] },
      },
      '/commit': {
        post: {
          summary: 'Commit to cycle',
          security: [{ bearerAuth: [] }],
          parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }],
        },
      },
    },
  }
}

export async function callVaultBackend(params: {
  tool: string
  body?: Record<string, unknown>
  authorization?: string | null
  idempotencyKey?: string | null
}): Promise<{ status: number; json: unknown; text: string }> {
  const payload: Record<string, unknown> = {
    tool: params.tool,
    ...(params.body || {}),
  }
  if (params.idempotencyKey && payload.idempotencyKey == null) {
    payload.idempotencyKey = params.idempotencyKey
  }
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json',
  }
  if (params.authorization) headers.authorization = params.authorization
  if (params.idempotencyKey) headers['Idempotency-Key'] = params.idempotencyKey

  const res = await fetch(VAULT_MCP_BACKEND, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    cache: 'no-store',
  })
  const text = await res.text()
  let json: unknown = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = { error: 'non-json upstream', raw: text.slice(0, 500) }
  }
  return { status: res.status, json, text }
}

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, DELETE',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Accept, Idempotency-Key, Mcp-Session-Id, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
}
