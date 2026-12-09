/**
 * Unified MCP tool catalog — corridor always; vault.allocate when scoped.
 */

export const UNIFIED_MCP_URL = 'https://www.mozpaga.xyz/api/paga/mcp'
export const UNIFIED_PAIR_URL = 'https://www.mozpaga.xyz/api/paga/pair'

export const SCOPE_CORRIDOR_READ = 'corridor.read'
export const SCOPE_VAULT_ALLOCATE = 'vault.allocate'

export type PagaScope = typeof SCOPE_CORRIDOR_READ | typeof SCOPE_VAULT_ALLOCATE

export type McpToolDef = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  /** Minimum scope to list / call (pair is unauthenticated). */
  scope?: PagaScope | 'none'
}

export const CORRIDOR_TOOLS: McpToolDef[] = [
  {
    name: 'pair',
    description: 'Exchange a one-time pairing code for an API key (one install for both desks).',
    scope: 'none',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string' },
        name: { type: 'string', description: 'Cursor, OpenClaw, or Claude' },
      },
      required: ['code'],
    },
  },
  {
    name: 'get_rates',
    description:
      'Live MZN/ZAR sell rate, cut-off 15:00 SAST, delivery 09:00, pay-in accounts, conversion helpers.',
    scope: SCOPE_CORRIDOR_READ,
    inputSchema: { type: 'object', properties: { api_key: { type: 'string' } } },
  },
  {
    name: 'get_payments',
    description:
      'Operator ref, wallet vs instantLiquidity, residual queue, schedule, recent activity.',
    scope: SCOPE_CORRIDOR_READ,
    inputSchema: { type: 'object', properties: { api_key: { type: 'string' } } },
  },
  {
    name: 'get_linked_banks',
    description: 'Verified payout banks (masked). Read-only.',
    scope: SCOPE_CORRIDOR_READ,
    inputSchema: { type: 'object', properties: { api_key: { type: 'string' } } },
  },
  {
    name: 'get_mandate',
    description: 'Scopes + desk/vault mandates for this pairing. Payouts stay disabled.',
    scope: SCOPE_CORRIDOR_READ,
    inputSchema: { type: 'object', properties: { api_key: { type: 'string' } } },
  },
]

export const VAULT_ALLOCATE_TOOLS: McpToolDef[] = [
  {
    name: 'get_capacity',
    description: 'Vault capacity / utilisation for this cycle.',
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_position',
    description: 'Current vault position for the paired agent.',
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_terms',
    description: 'Facility terms (clock, return rule, risk).',
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_risk_disclosure',
    description: 'Risk disclosure for suppliers.',
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_withdrawal_status',
    description: 'Pending + recent withdrawals.',
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_withdrawal',
    description: 'Single withdrawal by id.',
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'get_cycle_history',
    description: 'Recent cycle history.',
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: { type: 'object', properties: { limit: { type: 'number' } } },
  },
  {
    name: 'get_cycle_risk',
    description: 'Delivery / cycle risk summary.',
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_opportunity',
    description: 'Live cycle opportunity feed.',
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'register_agent_wallet',
    description: 'Register agent Solana wallet (SIWS). Upgrades pairing into vault.allocate.',
    // Listed under corridor so agents can unlock capital without already having allocate.
    scope: SCOPE_CORRIDOR_READ,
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
    description: 'Treasury + Solana Pay URL for funding.',
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: {
      type: 'object',
      properties: { amountUsdc: { type: 'number' } },
    },
  },
  {
    name: 'commit_to_cycle',
    description: 'Commit idle residual into the cycle (SIWS may be required).',
    scope: SCOPE_VAULT_ALLOCATE,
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
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: {
      type: 'object',
      properties: {
        amountUsdc: { type: 'number' },
        idempotencyKey: { type: 'string' },
      },
    },
  },
  {
    name: 'cancel_offer',
    description: 'Cancel an open offer / commitment.',
    scope: SCOPE_VAULT_ALLOCATE,
    inputSchema: {
      type: 'object',
      properties: {
        amountUsdc: { type: 'number' },
        idempotencyKey: { type: 'string' },
      },
    },
  },
]

export function toolsForScopes(scopes: PagaScope[] | null): McpToolDef[] {
  const set = new Set(scopes || [])
  const out: McpToolDef[] = []
  for (const t of [...CORRIDOR_TOOLS, ...VAULT_ALLOCATE_TOOLS]) {
    if (t.scope === 'none') {
      out.push(t)
      continue
    }
    // Unauthenticated tools/list: show corridor + pair only (not vault allocate).
    if (!scopes) {
      if (t.scope === SCOPE_CORRIDOR_READ || t.name === 'pair') out.push(t)
      continue
    }
    if (t.scope === SCOPE_CORRIDOR_READ && set.has(SCOPE_CORRIDOR_READ)) out.push(t)
    else if (t.scope === SCOPE_VAULT_ALLOCATE && set.has(SCOPE_VAULT_ALLOCATE)) out.push(t)
  }
  return out
}

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Accept, Idempotency-Key, Mcp-Session-Id',
}
