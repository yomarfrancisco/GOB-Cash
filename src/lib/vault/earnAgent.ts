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
    '   Examples: {"tool":"get_opportunity"} {"tool":"get_position"}',
    '   {"tool":"supply","amountUsdc":100}  (offers idle USDC into the cycle)',
    '   {"tool":"deposit_instructions","amountUsdc":100}  (Solana Pay URL; you sign)',
    '',
    `You may: read the opportunity feed, supply USDC from ${wallet}, cancel`,
    'idle offers and request redemptions, within my mandate.',
    `Never send funds anywhere except ${wallet}.`,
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
