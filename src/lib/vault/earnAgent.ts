export type EarnAgentStatus = 'none' | 'waiting' | 'active' | 'paused' | 'revoked'

export type EarnAgentMandate = {
  maxAllocationUsdc: number
  corridors: string[]
  minReturnPct: number
  maxCommitmentHours: number
  redeemToWallet: string | null
}

export type EarnAgentState = {
  status: EarnAgentStatus
  name: string | null
  keySuffix: string | null
  /** Part 27 Stage 4 — one registered Solana wallet for the agent. */
  agentWallet: string | null
  agentWalletRegisteredAtMs: number | null
  pairingExpiresAtMs: number | null
  lastActionText: string | null
  lastActionAtMs: number | null
  mandate: EarnAgentMandate
  updatedAtMs: number | null
}

export const DEFAULT_MANDATE: EarnAgentMandate = {
  maxAllocationUsdc: 5000,
  corridors: ['MZN_ZAR'],
  minReturnPct: 2.5,
  maxCommitmentHours: 48,
  redeemToWallet: null,
}

export const EMPTY_EARN_AGENT: EarnAgentState = {
  status: 'none',
  name: null,
  keySuffix: null,
  agentWallet: null,
  agentWalletRegisteredAtMs: null,
  pairingExpiresAtMs: null,
  lastActionText: null,
  lastActionAtMs: null,
  mandate: { ...DEFAULT_MANDATE },
  updatedAtMs: null,
}

export function parseEarnAgent(raw: unknown): EarnAgentState {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_EARN_AGENT, mandate: { ...DEFAULT_MANDATE } }
  const o = raw as Record<string, unknown>
  const statusRaw = String(o.status || 'none')
  const status: EarnAgentStatus =
    statusRaw === 'waiting' ||
    statusRaw === 'active' ||
    statusRaw === 'paused' ||
    statusRaw === 'revoked'
      ? statusRaw
      : 'none'
  const m = o.mandate && typeof o.mandate === 'object' ? (o.mandate as Record<string, unknown>) : {}
  const corridors = Array.isArray(m.corridors)
    ? m.corridors.map((c) => String(c)).filter(Boolean)
    : [...DEFAULT_MANDATE.corridors]
  return {
    status,
    name: o.name == null ? null : String(o.name),
    keySuffix: o.keySuffix == null ? null : String(o.keySuffix),
    agentWallet: o.agentWallet == null ? null : String(o.agentWallet),
    agentWalletRegisteredAtMs:
      o.agentWalletRegisteredAtMs == null
        ? null
        : Number(o.agentWalletRegisteredAtMs) || null,
    pairingExpiresAtMs:
      o.pairingExpiresAtMs == null ? null : Number(o.pairingExpiresAtMs) || null,
    lastActionText: o.lastActionText == null ? null : String(o.lastActionText),
    lastActionAtMs: o.lastActionAtMs == null ? null : Number(o.lastActionAtMs) || null,
    mandate: {
      maxAllocationUsdc: Math.max(
        0,
        Number(m.maxAllocationUsdc) || DEFAULT_MANDATE.maxAllocationUsdc
      ),
      corridors: corridors.length ? corridors : [...DEFAULT_MANDATE.corridors],
      minReturnPct: Math.max(0, Number(m.minReturnPct) || DEFAULT_MANDATE.minReturnPct),
      maxCommitmentHours: Math.max(
        1,
        Number(m.maxCommitmentHours) || DEFAULT_MANDATE.maxCommitmentHours
      ),
      redeemToWallet: m.redeemToWallet == null ? null : String(m.redeemToWallet),
    },
    updatedAtMs: o.updatedAtMs == null ? null : Number(o.updatedAtMs) || null,
  }
}

const EARN_AGENT_HTTP =
  'https://us-central1-gobankless-dev.cloudfunctions.net/vault_mcpEarnAgent'

export function buildAgentPrompt(params: { code: string; wallet: string }): string {
  const wallet = params.wallet || '{WALLET}'
  const code = params.code
  return [
    'Connect to PAGA Treasury as my capital-provider agent.',
    '',
    `HTTP tools endpoint (POST JSON): ${EARN_AGENT_HTTP}`,
    `Pairing code: ${code} (expires in 15 min)`,
    '',
    `1) Pair: POST {"tool":"pair","code":"${code}","name":"Treasury bot"}`,
    '   → save api_key from the response.',
    '2) Then call tools with header Authorization: Bearer <api_key>',
    '   Reads: get_position, get_terms, get_capacity, get_withdrawal_status,',
    '           get_cycle_history, get_risk_disclosure, get_opportunity, get_mandate',
    '   Wallet: register_agent_wallet (SIWS), get_siws_challenge',
    '   Writes (SIWS once agent wallet registered): supply / commit_to_cycle,',
    '           deposit_instructions / create_deposit_intent, cancel_offer /',
    '           withdraw_commitment, request_withdrawal, request_redemption',
    '',
    `You may: read vault terms/capacity/position; propose writes for ${wallet}.`,
    'Chat is read-and-propose — mutating calls without SIWS return a challenge.',
    'Never send funds except the registered agent / deposit wallet.',
    'PAGA never holds your keys. ChatGPT mobile cannot attach custom MCP — use HTTP/curl or Cursor.',
  ].join('\n')
}

export function formatCorridorLabel(corridors: string[]): string {
  return corridors
    .map((c) => {
      if (c === 'MZN_ZAR') return 'MZN → ZAR'
      return c.replace('_', ' → ')
    })
    .join(', ')
}

export function formatUsdNbsp(amount: number): string {
  const n = Math.max(0, Number(amount) || 0)
  const rounded = Math.round(n)
  return `$${rounded.toLocaleString('en-US').replace(/,/g, '\u00a0')}`
}

export function agentInitials(name: string | null | undefined): string {
  const parts = String(name || 'Agent')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase()
  return parts[0]!.slice(0, 2).toUpperCase()
}
