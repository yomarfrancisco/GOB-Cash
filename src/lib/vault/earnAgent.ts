export type EarnAgentStatus = 'none' | 'waiting' | 'active' | 'paused' | 'revoked'

export type EarnAgentMandate = {
  maxAllocationUsdc: number
  corridors: string[]
  minReturnPct: number
  maxCommitmentHours: number
  redeemToWallet: string | null
}

export type PendingSiws = {
  action: string | null
  tool: string | null
  statement: string | null
  address: string
  message: string
  expiresAtMs: number
  createdAtMs: number | null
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
  /** Agent write waiting for owner Phantom signature in-app. */
  pendingSiws: PendingSiws | null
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
  pendingSiws: null,
  mandate: { ...DEFAULT_MANDATE },
  updatedAtMs: null,
}

function parsePendingSiws(raw: unknown): PendingSiws | null {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Record<string, unknown>
  const challenge =
    p.challenge && typeof p.challenge === 'object'
      ? (p.challenge as Record<string, unknown>)
      : null
  const message =
    p.message != null
      ? String(p.message)
      : challenge?.message != null
        ? String(challenge.message)
        : ''
  const expiresAtMs = Number(p.expiresAtMs || challenge?.expiresAtMs) || 0
  const address = String(p.address || challenge?.address || '').trim()
  if (!message || !expiresAtMs || Date.now() > expiresAtMs) return null
  return {
    action: p.action == null ? null : String(p.action),
    tool: p.tool == null ? null : String(p.tool),
    statement: p.statement == null ? null : String(p.statement),
    address,
    message,
    expiresAtMs,
    createdAtMs: p.createdAtMs == null ? null : Number(p.createdAtMs) || null,
  }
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
    pendingSiws: parsePendingSiws(o.pendingSiws),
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

const EARN_AGENT_HTTP_PUBLIC = 'https://www.mozpaga.xyz/api/vault/mcp'
const EARN_AGENT_HTTP_FIREBASE =
  'https://us-central1-gobankless-dev.cloudfunctions.net/vault_mcpEarnAgent'

/** Same recipient as Solana Pay supply / agent deposit intents. */
export const VAULT_USDC_TREASURY = '2pVRNVuUekuTgpY7nCj7aUD1mZ7LApBNspxVCiuTYHyh'
export const VAULT_USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

export function buildAgentPrompt(params: { code: string; wallet: string }): string {
  const wallet = params.wallet || '{WALLET}'
  const code = params.code
  return [
    'You are my PAGA vault capital agent.',
    'Job: check capacity and my position; deposit/commit within my limits; withdraw only to the agent wallet.',
    '',
    `HTTP tools (POST JSON): ${EARN_AGENT_HTTP_PUBLIC}`,
    `Pairing code (15 min): ${code}`,
    '',
    '=== Fund first (tell me this immediately) ===',
    `PAGA Solana USDC treasury (send SPL USDC here): ${VAULT_USDC_TREASURY}`,
    `USDC mint: ${VAULT_USDC_MINT}`,
    'Before I can earn, I must fund that treasury from my Solana wallet (Phantom).',
    'Call deposit_instructions (optional amountUsdc) right away — no SIWS needed — then give me treasury + solanaPayUrl so I can pay in Phantom. Confirmed deposits auto-commit.',
    '',
    '=== Connect ===',
    `1) POST {"tool":"pair","code":"${code}","name":"Cursor"} (or "OpenClaw" / "Claude Code"). Save api_key.`,
    '2) All later calls: Authorization: Bearer <api_key> and {"tool":"…"}.',
    '',
    '=== First-job tools (use these) ===',
    'Reads: get_mandate, get_capacity, get_position, get_terms, get_withdrawal_status',
    'Wallet once: register_agent_wallet — if needsSiws, tell me to open PAGA Earn and tap Sign with Phantom. Never invent a signature.',
    'Deposit: deposit_instructions (optional amountUsdc) → returns treasury + solanaPayUrl; I pay from the agent wallet.',
    'Idle residual only: commit_to_cycle / supply',
    'Withdraw idle/offered: request_withdrawal (SIWS). Destination is the agent/deposit wallet only — no destination field.',
    '',
    '=== Rules ===',
    `Preferred redeem / agent wallet hint: ${wallet}`,
    'Stay inside get_mandate limits. Do not call claim_rewards.',
    'When a write returns needsSiws: stop and tell me "Open PAGA Earn → Sign with Phantom". Do not ask me to paste a signature into chat.',
    'PAGA never holds keys. Do not call *.cloudfunctions.net unless mozpaga fails.',
    `Firebase fallback: ${EARN_AGENT_HTTP_FIREBASE}`,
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
