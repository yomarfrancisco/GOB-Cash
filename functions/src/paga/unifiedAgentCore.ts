/**
 * Unified PAGA agent: one pairing, one key, scope-gated tools.
 * Corridor reads are always in scope; vault.allocate is added when the owner
 * has an approved (registered) agent wallet and an active capital mandate.
 */
import * as admin from 'firebase-admin'
import * as crypto from 'crypto'
import * as functions from 'firebase-functions'

export const UNIFIED_MCP_URL = 'https://www.mozpaga.xyz/api/paga/mcp'
export const UNIFIED_PAIR_URL = 'https://www.mozpaga.xyz/api/paga/pair'
export const DESK_REST_BASE = 'https://www.mozpaga.xyz/api/desk'
export const VAULT_REST_BASE = 'https://www.mozpaga.xyz/api/vault/rest/v1'
export const VAULT_OPENAPI_URL = 'https://www.mozpaga.xyz/api/vault/rest/v1/openapi.json'
export const DESK_OPENAPI_URL = 'https://www.mozpaga.xyz/api/desk/openapi'

export const SCOPE_CORRIDOR_READ = 'corridor.read'
export const SCOPE_VAULT_ALLOCATE = 'vault.allocate'

export type PagaScope = typeof SCOPE_CORRIDOR_READ | typeof SCOPE_VAULT_ALLOCATE
export type PromptFocus = 'routing' | 'phantom'

const PAIRING_TTL_MS = 15 * 60 * 1000

const DEFAULT_DESK_MANDATE = {
  canReadRates: true,
  canReadPayments: true,
  canSplitPayouts: false,
  canHoldRands: false,
  canConvertReward: false,
  maxSplitLegs: 5,
}

const DEFAULT_VAULT_MANDATE = {
  maxAllocationUsdc: 5000,
  corridors: ['MZN_ZAR'] as string[],
  minReturnPct: 2.5,
  maxCommitmentHours: 48,
  redeemToWallet: null as string | null,
}

function db() {
  return admin.firestore()
}

export function hashSecret(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

export function randomPairingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.randomBytes(8)
  let out = ''
  for (let i = 0; i < 8; i++) out += alphabet[bytes[i]! % alphabet.length]
  return `${out.slice(0, 4)}-${out.slice(4)}`
}

export function randomUnifiedApiKey(): string {
  return `paga_${crypto.randomBytes(24).toString('base64url')}`
}

export function pagaAgentRef(uid: string) {
  return db().collection('users').doc(uid).collection('paga').doc('agent')
}

export function deskAgentRef(uid: string) {
  return db().collection('users').doc(uid).collection('desk').doc('agent')
}

export function vaultAgentRef(uid: string) {
  return db().collection('users').doc(uid).collection('vault').doc('agent')
}

export function vaultPositionRef(uid: string) {
  return db().collection('users').doc(uid).collection('vault').doc('position')
}

export function inferClientKind(name: string): string {
  const n = name.toLowerCase()
  if (n.includes('claude') || n.includes('anthropic')) return 'claude'
  if (n.includes('cursor')) return 'cursor'
  if (n.includes('openclaw') || n.includes('open claw')) return 'openclaw'
  if (n.includes('chatgpt') || n.includes('openai') || /\bgpt\b/.test(n)) return 'chatgpt'
  return 'unknown'
}

export async function resolveSupplyWallet(uid: string): Promise<string | null> {
  const snap = await vaultPositionRef(uid).get()
  const data = snap.data() || {}
  const linked = data.linkedSolanaWallet == null ? null : String(data.linkedSolanaWallet)
  if (linked) return linked
  const sender = data.lastSupply?.sender == null ? null : String(data.lastSupply.sender)
  return sender
}

function asVaultMandate(raw: unknown, wallet: string | null) {
  const m = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const corridors = Array.isArray(m.corridors)
    ? (m.corridors as unknown[]).map(String).filter(Boolean)
    : [...DEFAULT_VAULT_MANDATE.corridors]
  return {
    maxAllocationUsdc: Math.max(
      0,
      Number(m.maxAllocationUsdc) || DEFAULT_VAULT_MANDATE.maxAllocationUsdc
    ),
    corridors: corridors.length ? corridors : [...DEFAULT_VAULT_MANDATE.corridors],
    minReturnPct: Math.max(0, Number(m.minReturnPct) || DEFAULT_VAULT_MANDATE.minReturnPct),
    maxCommitmentHours: Math.max(
      1,
      Number(m.maxCommitmentHours) || DEFAULT_VAULT_MANDATE.maxCommitmentHours
    ),
    redeemToWallet:
      m.redeemToWallet != null && String(m.redeemToWallet).trim()
        ? String(m.redeemToWallet).trim()
        : wallet,
  }
}

function asDeskMandate(raw: unknown) {
  const m = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    canReadRates: m.canReadRates !== false,
    canReadPayments: m.canReadPayments !== false,
    canSplitPayouts: false, // payouts stay disabled for agents
    canHoldRands: false,
    canConvertReward: false,
    maxSplitLegs: Math.max(
      1,
      Math.min(10, Number(m.maxSplitLegs) || DEFAULT_DESK_MANDATE.maxSplitLegs)
    ),
  }
}

/** Approved wallet = registered agentWallet or screened supply/redeem wallet on file. */
export function hasApprovedWallet(agent: admin.firestore.DocumentData | undefined): boolean {
  const w = agent?.agentWallet == null ? '' : String(agent.agentWallet).trim()
  if (w.length >= 32) return true
  const redeem = agent?.vaultMandate?.redeemToWallet
  if (redeem != null && String(redeem).trim().length >= 32) return true
  return false
}

export function hasActiveVaultMandate(agent: admin.firestore.DocumentData | undefined): boolean {
  const status = String(agent?.status || 'none')
  if (status !== 'active' && status !== 'paused') return false
  const vm = agent?.vaultMandate
  if (!vm || typeof vm !== 'object') return false
  const max = Number((vm as { maxAllocationUsdc?: unknown }).maxAllocationUsdc) || 0
  return max > 0
}

export function computeScopes(agent: admin.firestore.DocumentData | undefined): PagaScope[] {
  const scopes: PagaScope[] = [SCOPE_CORRIDOR_READ]
  if (hasApprovedWallet(agent) && hasActiveVaultMandate(agent) && String(agent?.status) === 'active') {
    scopes.push(SCOPE_VAULT_ALLOCATE)
  }
  return scopes
}

export function publicUnifiedAgent(data: admin.firestore.DocumentData | undefined) {
  return {
    status: String(data?.status || 'none'),
    name: data?.name == null ? null : String(data.name),
    keySuffix: data?.keySuffix == null ? null : String(data.keySuffix),
    pairingExpiresAtMs:
      data?.pairingExpiresAtMs == null ? null : Number(data.pairingExpiresAtMs) || null,
    lastActionText: data?.lastActionText == null ? null : String(data.lastActionText),
    lastActionAtMs: data?.lastActionAtMs == null ? null : Number(data.lastActionAtMs) || null,
    deskMandate: asDeskMandate(data?.deskMandate ?? data?.mandate),
    vaultMandate: asVaultMandate(data?.vaultMandate, null),
    scopes: computeScopes(data),
    agentWallet: data?.agentWallet == null ? null : String(data.agentWallet),
    clientKind: data?.clientKind == null ? null : String(data.clientKind),
    connectedAtMs: data?.connectedAtMs == null ? null : Number(data.connectedAtMs) || null,
    updatedAtMs: data?.updatedAtMs == null ? null : Number(data.updatedAtMs) || null,
  }
}

export function buildUnifiedPrompt(code: string, focus: PromptFocus, scopes: PagaScope[]): string {
  const hasVault = scopes.includes(SCOPE_VAULT_ALLOCATE)
  const connect = [
    '=== Connect (one MCP for both desks) ===',
    `Add MCP: ${UNIFIED_MCP_URL} (Auth: None for pair; then Bearer api_key).`,
    `Call tool pair with code "${code}" and name "Cursor", "OpenClaw", or "Claude". Save api_key.`,
    `Or POST ${UNIFIED_PAIR_URL} {"code":"${code}","name":"Cursor"} → save api_key.`,
    'Use Authorization: Bearer <api_key> on later MCP calls and on REST.',
    `Corridor REST still works: ${DESK_REST_BASE}/get_rates (body api_key). OpenAPI: ${DESK_OPENAPI_URL}`,
    `Vault REST still works when in scope: ${VAULT_REST_BASE} · OpenAPI: ${VAULT_OPENAPI_URL}`,
  ]

  if (focus === 'routing') {
    return [
      'You are my PAGA routing desk agent. Pair once, then answer from live corridor tools.',
      `Pairing code (expires in 15 min): ${code}`,
      '',
      'IMPORTANT: Only use www.mozpaga.xyz. Do NOT call *.cloudfunctions.net.',
      '',
      ...connect,
      '',
      '=== Focus (routing) ===',
      'Primary job: live MZN/ZAR sell rate, cut-off 15:00 SAST, delivery 09:00, pay-in refs, wallet vs desk liquidity.',
      'Always available after pair: get_rates, get_payments, get_linked_banks, get_mandate.',
      'Read-only on payouts — never pay in, never execute or approve payouts. split_payout is disabled.',
      'Re-call get_rates / get_payments for every question. English by default; Portuguese only if I write Portuguese.',
      'Wallet R0 ≠ no desk ZAR — use instantLiquidity / yourInstantHeadroomZar.',
      hasVault
        ? 'This key also has vault.allocate — USDC capital tools may appear in tools/list; use them only if I ask about the vault.'
        : 'USDC allocation tools appear only after I approve a wallet and activate a capital mandate (same pairing upgrades — no new install).',
    ].join('\n')
  }

  return [
    'You are my PAGA Phantom / vault capital agent.',
    'Job: corridor awareness plus, when in scope, capacity/position and USDC deposit/commit/withdraw to my agent wallet.',
    `Pairing code (expires in 15 min): ${code}`,
    '',
    'IMPORTANT: Only use www.mozpaga.xyz. Do NOT call *.cloudfunctions.net.',
    '',
    ...connect,
    '',
    '=== Focus (Phantom) ===',
    'Always after pair: corridor reads get_rates / get_payments (same key).',
    hasVault
      ? 'vault.allocate is on this key: get_capacity, get_position, get_terms, deposit_instructions, commit_to_cycle, request_withdrawal, cancel_offer, register_agent_wallet.'
      : 'USDC allocation tools are not in tools/list until my wallet is approved and capital mandate is active — same pairing will upgrade; call get_mandate to check scopes.',
    'Withdrawals only to the agent wallet. When needsSiws: tell me to open PAGA Earn → Sign with Phantom. Never invent signatures.',
    'POST writes: Idempotency-Key. Do not call claim_rewards. Payouts stay disabled.',
  ].join('\n')
}

export function buildUpgradePrompt(focus: PromptFocus, scopes: PagaScope[]): string {
  const hasVault = scopes.includes(SCOPE_VAULT_ALLOCATE)
  if (focus === 'phantom') {
    return [
      'You are already paired to my PAGA account (one MCP). Do not create a new pairing.',
      `MCP: ${UNIFIED_MCP_URL} — use the existing Bearer api_key.`,
      'Re-fetch tools/list — scopes may have upgraded.',
      hasVault
        ? 'vault.allocate is now active: you may use USDC deposit/commit/withdraw tools within get_mandate limits.'
        : 'Capital tools are not active yet — I still need an approved wallet and active mandate. Keep using corridor reads; call get_mandate.',
      'Focus: Phantom / vault. Corridor get_rates / get_payments remain available. Payouts stay disabled.',
    ].join('\n')
  }
  return [
    'You are already paired to my PAGA account (one MCP). Do not create a new pairing.',
    `MCP: ${UNIFIED_MCP_URL} — use the existing Bearer api_key.`,
    'Focus: routing desk — get_rates, get_payments, get_linked_banks. Re-fetch tools every question.',
    'Payouts stay disabled.',
  ].join('\n')
}

async function clearPairingIndexes(codeHash: string) {
  await Promise.all([
    db().collection('pagaAgentPairings').doc(codeHash).delete().catch(() => undefined),
    db().collection('deskAgentPairings').doc(codeHash).delete().catch(() => undefined),
    db().collection('agentPairings').doc(codeHash).delete().catch(() => undefined),
  ])
}

/** Sync mirrors so existing desk/vault UI + REST key lookups keep working. */
async function mirrorAgentAndKey(params: {
  uid: string
  agentPatch: Record<string, unknown>
  keyHash: string | null
  keyPayload?: Record<string, unknown>
}) {
  const { uid, agentPatch, keyHash, keyPayload } = params
  const deskMandate = asDeskMandate(agentPatch.deskMandate ?? agentPatch.mandate)
  const vaultMandate = asVaultMandate(agentPatch.vaultMandate, null)

  await pagaAgentRef(uid).set(agentPatch, { merge: true })

  // Desk UI / REST
  await deskAgentRef(uid).set(
    {
      ...agentPatch,
      mandate: deskMandate,
    },
    { merge: true }
  )

  // Vault UI / REST
  await vaultAgentRef(uid).set(
    {
      ...agentPatch,
      mandate: vaultMandate,
    },
    { merge: true }
  )

  if (keyHash && keyPayload) {
    await db().collection('pagaAgentKeys').doc(keyHash).set(keyPayload, { merge: true })
    await db().collection('deskAgentKeys').doc(keyHash).set(keyPayload, { merge: true })
    await db().collection('agentKeys').doc(keyHash).set(keyPayload, { merge: true })
  }
}

/**
 * Create a fresh pairing code, or upgrade an existing active pairing (Phantom capital role).
 */
export async function createOrUpgradeUnifiedPairing(params: {
  uid: string
  focus: PromptFocus
}): Promise<{
  ok: true
  code: string | null
  prompt: string
  expiresAtMs: number | null
  upgraded: boolean
  scopes: PagaScope[]
  agent: ReturnType<typeof publicUnifiedAgent>
}> {
  const { uid, focus } = params
  const now = Date.now()
  const wallet = (await resolveSupplyWallet(uid)) || null

  const existingSnap = await pagaAgentRef(uid).get()
  let existing = existingSnap.data()
  // Bootstrap from legacy desk/vault docs if unified doc missing.
  if (!existing) {
    const [desk, vault] = await Promise.all([deskAgentRef(uid).get(), vaultAgentRef(uid).get()])
    existing = { ...(desk.data() || {}), ...(vault.data() || {}) }
  }

  const status = String(existing?.status || 'none')

  // Already connected → upgrade capital role instead of requiring a new pair.
  if (status === 'active' || status === 'paused') {
    const vaultMandate = asVaultMandate(existing?.vaultMandate ?? existing?.mandate, wallet)
    if (wallet) vaultMandate.redeemToWallet = wallet
    const deskMandate = asDeskMandate(existing?.deskMandate ?? existing?.mandate)

    const agentPatch: Record<string, unknown> = {
      deskMandate,
      vaultMandate,
      updatedAtMs: now,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }
    if (focus === 'phantom' && wallet && !existing?.agentWallet) {
      // Seed redeem wallet; register_agent_wallet still required for full approve.
      agentPatch.vaultMandate = vaultMandate
    }

    const nextPreview = { ...existing, ...agentPatch, status }
    // If Phantom focus and wallet known, ensure vault mandate present so scopes can unlock after wallet register + active.
    if (focus === 'phantom') {
      agentPatch.capitalRole = 'provider'
      agentPatch.capitalRoleUpdatedAtMs = now
    }

    const keyHash = existing?.keyHash ? String(existing.keyHash) : null
    const scopesPreview = computeScopes({ ...nextPreview, status: 'active' })
    // Persist mandate; scopes on key refreshed from live agent after writes.
    await mirrorAgentAndKey({
      uid,
      agentPatch,
      keyHash,
      keyPayload: keyHash
        ? {
            scopes: computeScopes({
              ...existing,
              ...agentPatch,
              status: String(existing?.status || 'active'),
              agentWallet: existing?.agentWallet,
              vaultMandate,
            }),
            updatedAtMs: now,
          }
        : undefined,
    })

    const fresh = await pagaAgentRef(uid).get()
    const scopes = computeScopes(fresh.data())
    if (keyHash) {
      await db()
        .collection('pagaAgentKeys')
        .doc(keyHash)
        .set({ scopes, updatedAtMs: now }, { merge: true })
      await db().collection('deskAgentKeys').doc(keyHash).set({ scopes, updatedAtMs: now }, { merge: true })
      await db().collection('agentKeys').doc(keyHash).set({ scopes, updatedAtMs: now }, { merge: true })
    }

    return {
      ok: true,
      code: null,
      prompt: buildUpgradePrompt(focus, scopes),
      expiresAtMs: null,
      upgraded: true,
      scopes,
      agent: publicUnifiedAgent(fresh.data()),
    }
  }

  const code = randomPairingCode()
  const codeHash = hashSecret(code)
  const expiresAtMs = now + PAIRING_TTL_MS

  const prevHash = existing?.pairingCodeHash
  if (prevHash) await clearPairingIndexes(String(prevHash))

  const deskMandate = asDeskMandate(existing?.deskMandate ?? existing?.mandate)
  const vaultMandate = asVaultMandate(existing?.vaultMandate, wallet)
  if (wallet) vaultMandate.redeemToWallet = wallet

  const pairingDoc = {
    uid,
    expiresAtMs,
    createdAtMs: now,
    focus,
    redeemToWallet: wallet,
  }

  // Write all three pairing indexes so either legacy MCP pair path can redeem the code.
  await db().collection('pagaAgentPairings').doc(codeHash).set(pairingDoc)
  await db().collection('deskAgentPairings').doc(codeHash).set(pairingDoc)
  await db().collection('agentPairings').doc(codeHash).set(pairingDoc)

  const agentDoc = {
    status: 'waiting',
    name: null,
    keySuffix: null,
    keyHash: null,
    pairingCodeHash: codeHash,
    pairingExpiresAtMs: expiresAtMs,
    lastActionText: null,
    lastActionAtMs: null,
    deskMandate,
    vaultMandate,
    capitalRole: focus === 'phantom' ? 'provider' : existing?.capitalRole || null,
    clientKind: null,
    agentWallet: existing?.agentWallet || null,
    updatedAtMs: now,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }

  await mirrorAgentAndKey({ uid, agentPatch: agentDoc, keyHash: null })

  const scopes: PagaScope[] = [SCOPE_CORRIDOR_READ]
  return {
    ok: true,
    code,
    prompt: buildUnifiedPrompt(code, focus, scopes),
    expiresAtMs,
    upgraded: false,
    scopes,
    agent: publicUnifiedAgent(agentDoc),
  }
}

/** Refresh scopes on the live key after wallet registration / mandate changes. */
export async function refreshUnifiedKeyScopes(uid: string): Promise<PagaScope[]> {
  const snap = await pagaAgentRef(uid).get()
  let agent = snap.data()
  if (!agent) {
    const [desk, vault] = await Promise.all([deskAgentRef(uid).get(), vaultAgentRef(uid).get()])
    agent = { ...(desk.data() || {}), ...(vault.data() || {}) }
  }
  const scopes = computeScopes(agent)
  const keyHash = agent?.keyHash ? String(agent.keyHash) : null
  if (keyHash) {
    const now = Date.now()
    const payload = { scopes, updatedAtMs: now }
    await Promise.all([
      db().collection('pagaAgentKeys').doc(keyHash).set(payload, { merge: true }),
      db().collection('deskAgentKeys').doc(keyHash).set(payload, { merge: true }),
      db().collection('agentKeys').doc(keyHash).set(payload, { merge: true }),
      pagaAgentRef(uid).set({ scopes, updatedAtMs: now }, { merge: true }),
    ])
  }
  return scopes
}

export async function exchangeUnifiedPairing(params: {
  code: string
  name: string
}): Promise<{
  status: number
  json: Record<string, unknown>
}> {
  const code = String(params.code || '').trim().toUpperCase()
  const name = String(params.name || 'PAGA agent').slice(0, 64)
  if (!code) return { status: 400, json: { error: 'pairing code required' } }

  const codeHash = hashSecret(code)
  // Prefer unified index; fall back to legacy indexes (same hash when created via unified).
  let pairingRef = db().collection('pagaAgentPairings').doc(codeHash)
  let pairingSnap = await pairingRef.get()
  if (!pairingSnap.exists) {
    pairingRef = db().collection('deskAgentPairings').doc(codeHash)
    pairingSnap = await pairingRef.get()
  }
  if (!pairingSnap.exists) {
    pairingRef = db().collection('agentPairings').doc(codeHash)
    pairingSnap = await pairingRef.get()
  }
  if (!pairingSnap.exists) {
    return { status: 400, json: { error: 'Invalid or used pairing code' } }
  }

  const pairing = pairingSnap.data() || {}
  const expiresAtMs = Number(pairing.expiresAtMs) || 0
  if (Date.now() > expiresAtMs) {
    await clearPairingIndexes(codeHash)
    return { status: 400, json: { error: 'Pairing code expired' } }
  }
  const uid = String(pairing.uid || '')
  if (!uid) return { status: 400, json: { error: 'Invalid pairing code' } }

  const apiKey = randomUnifiedApiKey()
  const keyHash = hashSecret(apiKey)
  const keySuffix = apiKey.slice(-4)
  const now = Date.now()
  const clientKind = inferClientKind(name)
  const wallet =
    pairing.redeemToWallet == null
      ? (await resolveSupplyWallet(uid)) || null
      : String(pairing.redeemToWallet)

  const agentSnap = await pagaAgentRef(uid).get()
  const legacyDesk = await deskAgentRef(uid).get()
  const legacyVault = await vaultAgentRef(uid).get()
  const base = {
    ...(legacyDesk.data() || {}),
    ...(legacyVault.data() || {}),
    ...(agentSnap.data() || {}),
  }

  const deskMandate = asDeskMandate(base.deskMandate ?? base.mandate)
  const vaultMandate = asVaultMandate(base.vaultMandate ?? base.mandate, wallet)
  if (wallet) vaultMandate.redeemToWallet = wallet

  const agentPatch = {
    status: 'active',
    name,
    clientKind,
    keySuffix,
    keyHash,
    pairingCodeHash: null,
    pairingExpiresAtMs: null,
    deskMandate,
    vaultMandate,
    mandate: deskMandate, // legacy desk field
    agentWallet: base.agentWallet || null,
    connectedAtMs: now,
    lastActionText: 'paired',
    lastActionAtMs: now,
    updatedAtMs: now,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }

  const scopes = computeScopes(agentPatch)

  await db().runTransaction(async (tx) => {
    const fresh = await tx.get(pairingRef)
    if (!fresh.exists) throw new Error('Pairing already used')
    tx.delete(pairingRef)
    // Best-effort delete sibling indexes
  })
  await clearPairingIndexes(codeHash)

  const keyPayload = {
    uid,
    status: 'active',
    name,
    clientKind,
    scopes,
    createdAtMs: now,
    updatedAtMs: now,
  }

  await mirrorAgentAndKey({
    uid,
    agentPatch: { ...agentPatch, scopes },
    keyHash,
    keyPayload,
  })

  return {
    status: 200,
    json: {
      ok: true,
      api_key: apiKey,
      agent_name: name,
      scopes,
      desk_mandate: deskMandate,
      vault_mandate: vaultMandate,
      mcp_server: UNIFIED_MCP_URL,
      desk_rest: DESK_REST_BASE,
      vault_rest: VAULT_REST_BASE,
      openapi_desk: DESK_OPENAPI_URL,
      openapi_vault: VAULT_OPENAPI_URL,
      note:
        'Store api_key. One key for corridor + vault (when scoped). Authorization: Bearer <api_key>. Payouts disabled.',
    },
  }
}

export async function resolveUnifiedApiKey(token: string): Promise<{
  uid: string
  keyHash: string
  scopes: PagaScope[]
  keyData: admin.firestore.DocumentData
} | null> {
  const apiKey = String(token || '').trim()
  if (!apiKey) return null
  const keyHash = hashSecret(apiKey)
  for (const col of ['pagaAgentKeys', 'deskAgentKeys', 'agentKeys'] as const) {
    const snap = await db().collection(col).doc(keyHash).get()
    if (!snap.exists) continue
    const data = snap.data() || {}
    if (String(data.status || '') === 'revoked') continue
    const uid = String(data.uid || '')
    if (!uid) continue
    let scopes = Array.isArray(data.scopes)
      ? (data.scopes as unknown[]).map(String).filter(Boolean) as PagaScope[]
      : null
    if (!scopes || !scopes.length) {
      const agent = (await pagaAgentRef(uid).get()).data()
        || (await deskAgentRef(uid).get()).data()
        || (await vaultAgentRef(uid).get()).data()
      scopes = computeScopes(agent)
    }
    if (!scopes.includes(SCOPE_CORRIDOR_READ)) scopes = [SCOPE_CORRIDOR_READ, ...scopes]
    return { uid, keyHash, scopes, keyData: data }
  }
  return null
}
