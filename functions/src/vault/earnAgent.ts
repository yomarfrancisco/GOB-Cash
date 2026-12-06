/**
 * Earn desk capital-provider agent: pairing codes, mandate, MCP tools.
 */
import * as functions from 'firebase-functions'
import * as admin from 'firebase-admin'
import * as crypto from 'crypto'
import {
  capitalCancelOffer,
  capitalOffer,
  capitalRequestRedemption,
} from './capitalOps'
import { getOpportunityFeed } from './capitalOpportunityStore'
import {
  buildPart27Position,
  capacityPayload,
  cycleHistoryPayload,
  cycleRiskPayload,
  dataCatalogPayload,
  floatSeriesPayload,
  marketRiskPayload,
  riskDisclosurePayload,
  vaultTermsPayload,
  withdrawalStatusPayload,
} from './earnAgentReads'
import {
  consumeSiwsProof,
  isLikelySolanaAddress,
  issueSiwsChallenge,
} from './siws'
import { requestUsdcWithdrawalForUser } from './usdcWithdrawal'
import {
  assertDepositsOpen,
  assertWalletCleared,
  withVaultIdempotency,
} from './vaultSafety'

const VAULT_OAUTH_RESOURCES = new Set([
  'https://www.mozpaga.xyz/api/desk/public/mcp',
  'https://us-central1-gobankless-dev.cloudfunctions.net/vault_mcpEarnAgent',
  'https://www.mozpaga.xyz/api/vault/public/mcp',
])

function db() {
  return admin.firestore()
}

const PAIRING_TTL_MS = 15 * 60 * 1000
/** Prefer mozpaga proxy — Cursor/Claude often 403 *.cloudfunctions.net. */
const MCP_URL_PUBLIC = 'https://www.mozpaga.xyz/api/vault/mcp'
const REST_URL_PUBLIC = 'https://www.mozpaga.xyz/api/vault/rest/v1'
const OPENAPI_URL_PUBLIC = 'https://www.mozpaga.xyz/api/vault/rest/v1/openapi.json'
/** Firebase twin (fallback if allowlisted). */
const MCP_URL_FIREBASE =
  'https://us-central1-gobankless-dev.cloudfunctions.net/vault_mcpEarnAgent'

const VAULT_USDC_TREASURY = '2pVRNVuUekuTgpY7nCj7aUD1mZ7LApBNspxVCiuTYHyh'
const VAULT_USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

const DEFAULT_MANDATE = {
  maxAllocationUsdc: 5000,
  corridors: ['MZN_ZAR'],
  minReturnPct: 2.5,
  maxCommitmentHours: 48,
  redeemToWallet: null as string | null,
}

type Mandate = typeof DEFAULT_MANDATE

function agentRef(uid: string) {
  return db().collection('users').doc(uid).collection('vault').doc('agent')
}

function positionRef(uid: string) {
  return db().collection('users').doc(uid).collection('vault').doc('position')
}

function hashSecret(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

function randomCode(): string {
  // Crockford-ish: avoid 0/O/1/I confusion
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.randomBytes(8)
  let out = ''
  for (let i = 0; i < 8; i++) out += alphabet[bytes[i]! % alphabet.length]
  return `${out.slice(0, 4)}-${out.slice(4)}`
}

function randomApiKey(): string {
  return `paga_${crypto.randomBytes(24).toString('base64url')}`
}

function asMandate(raw: unknown, redeemFallback: string | null): Mandate {
  const m = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const corridors = Array.isArray(m.corridors)
    ? m.corridors.map((c) => String(c)).filter(Boolean)
    : [...DEFAULT_MANDATE.corridors]
  return {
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
    redeemToWallet:
      m.redeemToWallet == null
        ? redeemFallback
        : String(m.redeemToWallet) || redeemFallback,
  }
}

function publicPendingSiws(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Record<string, unknown>
  const challenge =
    p.challenge && typeof p.challenge === 'object'
      ? (p.challenge as Record<string, unknown>)
      : null
  const expiresAtMs = Number(p.expiresAtMs || challenge?.expiresAtMs) || 0
  if (!expiresAtMs || Date.now() > expiresAtMs) return null
  const message =
    challenge?.message != null
      ? String(challenge.message)
      : p.message != null
        ? String(p.message)
        : ''
  if (!message) return null
  return {
    action: p.action == null ? null : String(p.action),
    tool: p.tool == null ? null : String(p.tool),
    statement: p.statement == null ? null : String(p.statement),
    address: String(p.address || challenge?.address || ''),
    message,
    challenge,
    propose:
      p.propose && typeof p.propose === 'object'
        ? (p.propose as Record<string, unknown>)
        : null,
    createdAtMs: p.createdAtMs == null ? null : Number(p.createdAtMs) || null,
    expiresAtMs,
  }
}

function publicAgent(data: admin.firestore.DocumentData | undefined) {
  const mandate = asMandate(data?.mandate, data?.mandate?.redeemToWallet ?? null)
  return {
    status: String(data?.status || 'none'),
    name: data?.name == null ? null : String(data.name),
    keySuffix: data?.keySuffix == null ? null : String(data.keySuffix),
    agentWallet: data?.agentWallet == null ? null : String(data.agentWallet),
    agentWalletRegisteredAtMs:
      data?.agentWalletRegisteredAtMs == null
        ? null
        : Number(data.agentWalletRegisteredAtMs) || null,
    pairingExpiresAtMs:
      data?.pairingExpiresAtMs == null ? null : Number(data.pairingExpiresAtMs) || null,
    lastActionText: data?.lastActionText == null ? null : String(data.lastActionText),
    lastActionAtMs: data?.lastActionAtMs == null ? null : Number(data.lastActionAtMs) || null,
    pendingSiws: publicPendingSiws(data?.pendingSiws),
    mandate,
    updatedAtMs: data?.updatedAtMs == null ? null : Number(data.updatedAtMs) || null,
  }
}

async function savePendingSiws(params: {
  uid: string
  action: string
  tool: string
  challenge: { address: string; statement: string; message: string; expiresAtMs: number } & Record<
    string,
    unknown
  >
  propose?: Record<string, unknown> | null
}) {
  const now = Date.now()
  await agentRef(params.uid).set(
    {
      pendingSiws: {
        action: params.action,
        tool: params.tool,
        statement: params.challenge.statement,
        address: params.challenge.address,
        message: params.challenge.message,
        challenge: params.challenge,
        propose: params.propose || null,
        createdAtMs: now,
        expiresAtMs: params.challenge.expiresAtMs,
      },
      updatedAtMs: now,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  )
}

async function clearPendingSiws(uid: string) {
  await agentRef(uid).set(
    {
      pendingSiws: admin.firestore.FieldValue.delete(),
      updatedAtMs: Date.now(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  )
}

async function createAgentDepositIntent(uid: string, amountUsdc: unknown) {
  await assertDepositsOpen()
  const bs58 = (await import('bs58')).default
  const reference = bs58.encode(crypto.randomBytes(32))
  const supplyId = db().collection('_').doc().id
  const amountHint =
    amountUsdc != null && Number(amountUsdc) > 0 ? Number(amountUsdc) : null
  const payParams = new URLSearchParams()
  payParams.set('spl-token', VAULT_USDC_MINT)
  payParams.set('reference', reference)
  payParams.set('label', 'PAGA')
  payParams.set('message', 'Supply USDC to PAGA')
  if (amountHint != null) payParams.set('amount', String(amountHint))
  const solanaPayUrl = `solana:${VAULT_USDC_TREASURY}?${payParams.toString()}`
  const now = Date.now()
  await db()
    .collection('users')
    .doc(uid)
    .collection('vaultSupplies')
    .doc(supplyId)
    .set({
      id: supplyId,
      uid,
      reference,
      status: 'pending',
      treasury: VAULT_USDC_TREASURY,
      mint: VAULT_USDC_MINT,
      solanaPayUrl,
      createdAtMs: now,
      amountUsdc: amountHint,
      source: 'agent',
    })
  await db().collection('vaultSupplyByRef').doc(reference).set({
    uid,
    supplyId,
    status: 'pending',
    createdAtMs: now,
  })
  await positionRef(uid).set(
    {
      pendingSupply: { id: supplyId, reference, createdAtMs: now },
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  )
  return {
    ok: true as const,
    supplyId,
    reference,
    treasury: VAULT_USDC_TREASURY,
    mint: VAULT_USDC_MINT,
    amountUsdc: amountHint,
    solanaPayUrl,
    note:
      'Tell the human this treasury address and solanaPayUrl. They pay USDC from the agent wallet in Phantom. Sender becomes redeemToWallet. PAGA never holds keys.',
  }
}

type SiwsBody = {
  address?: string
  message?: string
  signature?: string
  signedMessage?: string
}

function readSiwsFromBody(body: Record<string, unknown>): SiwsBody {
  const nested =
    body.siws && typeof body.siws === 'object'
      ? (body.siws as Record<string, unknown>)
      : null
  return {
    address: nested?.address != null ? String(nested.address) : body.address != null ? String(body.address) : undefined,
    message:
      nested?.message != null
        ? String(nested.message)
        : nested?.signedMessage != null
          ? String(nested.signedMessage)
          : body.message != null
            ? String(body.message)
            : body.signedMessage != null
              ? String(body.signedMessage)
              : undefined,
    signature:
      nested?.signature != null
        ? String(nested.signature)
        : body.signature != null
          ? String(body.signature)
          : undefined,
  }
}

/**
 * When an agent wallet is registered, mutating tools require SIWS from that wallet.
 * Chat surfaces without a signature get a challenge to forward to the wallet (read-and-propose).
 */
async function requireAgentSiwsOrChallenge(params: {
  uid: string
  agent: admin.firestore.DocumentData
  body: Record<string, unknown>
  action: string
  statement: string
  tool: string
  propose?: Record<string, unknown> | null
}): Promise<{ ok: true } | { needsSiws: true; challenge: unknown }> {
  const agentWallet =
    params.agent.agentWallet == null ? null : String(params.agent.agentWallet)
  if (!agentWallet) {
    // Transition: Bearer-only writes until the agent registers a wallet.
    return { ok: true }
  }
  const siws = readSiwsFromBody(params.body)
  if (!siws.message || !siws.signature) {
    const challenge = await issueSiwsChallenge({
      uid: params.uid,
      address: agentWallet,
      statement: params.statement,
      action: params.action,
    })
    await savePendingSiws({
      uid: params.uid,
      action: params.action,
      tool: params.tool,
      challenge,
      propose: params.propose || null,
    })
    return { needsSiws: true, challenge }
  }
  const address = String(siws.address || agentWallet).trim()
  if (address !== agentWallet) {
    throw Object.assign(
      new Error('SIWS must be signed by the registered agent wallet'),
      { status: 401 }
    )
  }
  await consumeSiwsProof({
    uid: params.uid,
    address,
    message: siws.message,
    signature: siws.signature,
    expectedAction: params.action,
  })
  await clearPendingSiws(params.uid).catch(() => undefined)
  return { ok: true }
}

function buildPrompt(code: string, wallet: string): string {
  const w = wallet || '{WALLET}'
  return [
    'You are my PAGA vault capital agent.',
    'Job: check capacity and my position; deposit/commit within my limits; withdraw only to the agent wallet.',
    '',
    '=== Endpoints (same key, same vault, same rules) ===',
    `MCP (prefer — JSON-RPC initialize / tools/list / tools/call): ${MCP_URL_PUBLIC}`,
    `REST OpenAPI: ${OPENAPI_URL_PUBLIC}`,
    `REST base: ${REST_URL_PUBLIC}`,
    `Pairing code (15 min): ${code}`,
    'Pair once, save api_key, use Authorization: Bearer <api_key> on both MCP and REST.',
    '',
    '=== Fund first (tell me this immediately) ===',
    `PAGA Solana USDC treasury (send SPL USDC here): ${VAULT_USDC_TREASURY}`,
    `USDC mint: ${VAULT_USDC_MINT}`,
    'Before I can earn, I must fund that treasury from my Solana wallet (Phantom).',
    'Call deposit_instructions (optional amountUsdc) right away — no SIWS needed — then give me treasury + solanaPayUrl so I can pay in Phantom. Confirmed deposits auto-commit.',
    '',
    '=== Connect ===',
    `1) Pair: MCP tools/call name=pair with {code:"${code}",name:"Cursor"} — or REST POST ${REST_URL_PUBLIC}/pair with the same JSON. Save api_key.`,
    '2) Prefer MCP tool calls if the host registered the MCP URL; otherwise follow OpenAPI.',
    'Legacy POST {\"tool\":\"…\"} on the MCP URL still works but is deprecated.',
    '',
    '=== First-job tools ===',
    'Reads: get_mandate, get_capacity, get_position, get_terms, get_withdrawal / list withdrawals',
    'Wallet once: register_agent_wallet — if needsSiws, tell me to open PAGA Earn and tap Sign with Phantom. Never invent a signature.',
    'Deposit: deposit_instructions (optional amountUsdc) → treasury + solanaPayUrl.',
    'Idle residual: commit_to_cycle. Withdraw: request_withdrawal (SIWS). Destination = agent wallet only.',
    'POST writes: send Idempotency-Key (header or idempotencyKey field).',
    '',
    '=== Rules ===',
    `Preferred redeem / agent wallet hint: ${w}`,
    'Stay inside get_mandate limits. Do not call claim_rewards.',
    'When a write returns needsSiws: stop and tell me "Open PAGA Earn → Sign with Phantom". Do not ask me to paste a signature into chat.',
    'PAGA never holds keys. Do not call *.cloudfunctions.net unless mozpaga fails.',
    `Firebase fallback: ${MCP_URL_FIREBASE}`,
  ].join('\n')
}

async function resolveSupplyWallet(uid: string): Promise<string | null> {
  const snap = await positionRef(uid).get()
  const data = snap.data() || {}
  const linked = data.linkedSolanaWallet == null ? null : String(data.linkedSolanaWallet)
  if (linked) return linked
  const sender = data.lastSupply?.sender == null ? null : String(data.lastSupply.sender)
  return sender
}

function assertActiveMandate(agent: admin.firestore.DocumentData | undefined) {
  const status = String(agent?.status || 'none')
  if (status === 'paused') {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Agent is paused. Resume it in Manage before acting.'
    )
  }
  if (status !== 'active') {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'No active agent mandate for this key.'
    )
  }
  return asMandate(agent?.mandate, null)
}

function checkSupplyAgainstMandate(mandate: Mandate, amountUsdc: number) {
  if (!(amountUsdc > 0)) {
    throw new functions.https.HttpsError('invalid-argument', 'amountUsdc must be positive')
  }
  if (amountUsdc > mandate.maxAllocationUsdc) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      `Supply ${amountUsdc} USDC exceeds max allocation ${mandate.maxAllocationUsdc} USDC.`
    )
  }
  if (!mandate.redeemToWallet) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Redeem wallet is not set. User must supply from Phantom first.'
    )
  }
}

/** Create / refresh a 15-minute pairing code and return the copyable prompt. */
export const vault_createAgentPairing = functions
  .region('us-central1')
  .https.onCall(async (_data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const uid = context.auth.uid
    const wallet = (await resolveSupplyWallet(uid)) || ''
    const code = randomCode()
    const codeHash = hashSecret(code)
    const now = Date.now()
    const expiresAtMs = now + PAIRING_TTL_MS

    const existing = await agentRef(uid).get()
    const existingStatus = String(existing.data()?.status || 'none')
    if (existingStatus === 'active' || existingStatus === 'paused') {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'An agent is already connected. Revoke it before pairing a new one.'
      )
    }

    // Clear any previous pairing index for this user (best-effort).
    const prevHash = existing.data()?.pairingCodeHash
    if (prevHash) {
      await db().collection('agentPairings').doc(String(prevHash)).delete().catch(() => undefined)
    }

    const mandate = asMandate(existing.data()?.mandate, wallet || null)
    if (wallet) mandate.redeemToWallet = wallet

    await db().collection('agentPairings').doc(codeHash).set({
      uid,
      expiresAtMs,
      redeemToWallet: wallet || null,
      createdAtMs: now,
    })

    const agentDoc = {
      status: 'waiting',
      name: null,
      keySuffix: null,
      keyHash: null,
      pairingCodeHash: codeHash,
      pairingExpiresAtMs: expiresAtMs,
      lastActionText: null,
      lastActionAtMs: null,
      mandate,
      updatedAtMs: now,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }
    await agentRef(uid).set(agentDoc, { merge: true })

    return {
      ok: true,
      code,
      prompt: buildPrompt(code, wallet || '{WALLET}'),
      expiresAtMs,
      wallet,
      agent: publicAgent(agentDoc),
    }
  })

export const vault_setAgentStatus = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const status = String((data || {}).status || '')
    if (status !== 'active' && status !== 'paused') {
      throw new functions.https.HttpsError('invalid-argument', 'status must be active or paused')
    }
    const uid = context.auth.uid
    const ref = agentRef(uid)
    const snap = await ref.get()
    const cur = String(snap.data()?.status || 'none')
    if (cur !== 'active' && cur !== 'paused') {
      throw new functions.https.HttpsError('failed-precondition', 'No connected agent to update')
    }
    const now = Date.now()
    await ref.set(
      {
        status,
        updatedAtMs: now,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )
    const keyHash = snap.data()?.keyHash
    if (keyHash) {
      await db().collection('agentKeys').doc(String(keyHash)).set(
        { status, updatedAtMs: now },
        { merge: true }
      )
    }
    const next = await ref.get()
    return { ok: true, agent: publicAgent(next.data()) }
  })

export const vault_revokeAgent = functions
  .region('us-central1')
  .https.onCall(async (_data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const uid = context.auth.uid
    const ref = agentRef(uid)
    const snap = await ref.get()
    const now = Date.now()
    const keyHash = snap.data()?.keyHash
    const pairingHash = snap.data()?.pairingCodeHash
    if (keyHash) {
      await db().collection('agentKeys').doc(String(keyHash)).delete().catch(() => undefined)
    }
    if (pairingHash) {
      await db()
        .collection('agentPairings')
        .doc(String(pairingHash))
        .delete()
        .catch(() => undefined)
    }
    const agentDoc = {
      status: 'none',
      name: null,
      keySuffix: null,
      keyHash: null,
      agentWallet: null,
      agentWalletRegisteredAtMs: null,
      pairingCodeHash: null,
      pairingExpiresAtMs: null,
      pendingSiws: null,
      lastActionText: null,
      lastActionAtMs: null,
      mandate: asMandate(snap.data()?.mandate, snap.data()?.mandate?.redeemToWallet ?? null),
      revokedAtMs: now,
      updatedAtMs: now,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }
    await ref.set(agentDoc, { merge: true })
    return { ok: true, agent: publicAgent(agentDoc) }
  })

export const vault_updateAgentMandate = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const uid = context.auth.uid
    const ref = agentRef(uid)
    const snap = await ref.get()
    const cur = String(snap.data()?.status || 'none')
    if (cur !== 'active' && cur !== 'paused') {
      throw new functions.https.HttpsError('failed-precondition', 'No connected agent')
    }
    const prev = asMandate(snap.data()?.mandate, snap.data()?.mandate?.redeemToWallet ?? null)
    const patch = (data || {}) as Record<string, unknown>
    // redeemToWallet is locked to the supply wallet — ignore client edits.
    const wallet = (await resolveSupplyWallet(uid)) || prev.redeemToWallet
    const nextMandate: Mandate = {
      maxAllocationUsdc:
        patch.maxAllocationUsdc == null
          ? prev.maxAllocationUsdc
          : Math.max(0, Number(patch.maxAllocationUsdc) || prev.maxAllocationUsdc),
      corridors: Array.isArray(patch.corridors)
        ? patch.corridors.map((c) => String(c)).filter(Boolean)
        : prev.corridors,
      minReturnPct:
        patch.minReturnPct == null
          ? prev.minReturnPct
          : Math.max(0, Number(patch.minReturnPct) || prev.minReturnPct),
      maxCommitmentHours:
        patch.maxCommitmentHours == null
          ? prev.maxCommitmentHours
          : Math.max(1, Number(patch.maxCommitmentHours) || prev.maxCommitmentHours),
      redeemToWallet: wallet,
    }
    if (!nextMandate.corridors.length) nextMandate.corridors = [...DEFAULT_MANDATE.corridors]
    const now = Date.now()
    await ref.set(
      {
        mandate: nextMandate,
        updatedAtMs: now,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )
    const next = await ref.get()
    return { ok: true, agent: publicAgent(next.data()) }
  })

/**
 * Re-issue the pending SIWS challenge for the origin of the signing page.
 * Phantom rejects messages whose domain/uri do not match window.location.
 */
export const vault_alignPendingSiwsOrigin = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const uid = context.auth.uid
    const origin = String((data || {}).origin || '').trim()
    const ref = agentRef(uid)
    const snap = await ref.get()
    const agent = snap.data() || {}
    const pending = publicPendingSiws(agent.pendingSiws)
    if (!pending) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'No pending Phantom signature. Ask your agent to propose the action again.'
      )
    }
    const address = String(pending.address || '').trim()
    if (!isLikelySolanaAddress(address)) {
      throw new functions.https.HttpsError('invalid-argument', 'Valid Solana address required')
    }
    const challenge = await issueSiwsChallenge({
      uid,
      address,
      statement: String(pending.statement || 'Authorize PAGA vault action'),
      action: String(pending.action || pending.tool || 'generic'),
      origin,
    })
    await savePendingSiws({
      uid,
      action: String(pending.action || pending.tool || 'generic'),
      tool: String(pending.tool || pending.action || 'generic'),
      challenge,
      propose: pending.propose || null,
    })
    const next = await ref.get()
    return { ok: true, agent: publicAgent(next.data()) }
  })

/**
 * Owner signs a pending agent SIWS challenge in the PAGA app (Phantom),
 * then we complete the proposed write without pasting signatures into Cursor.
 */
export const vault_completePendingSiws = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const uid = context.auth.uid
    const signature = String((data || {}).signature || '').trim()
    const addressOverride = String((data || {}).address || '').trim()
    if (!signature) {
      throw new functions.https.HttpsError('invalid-argument', 'signature required')
    }

    const ref = agentRef(uid)
    const snap = await ref.get()
    const agent = snap.data() || {}
    const pending = publicPendingSiws(agent.pendingSiws)
    if (!pending) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'No pending Phantom signature. Ask your agent to propose the action again.'
      )
    }
    const address = String(addressOverride || pending.address || '').trim()
    if (!isLikelySolanaAddress(address)) {
      throw new functions.https.HttpsError('invalid-argument', 'Valid Solana address required')
    }
    if (pending.address && address !== pending.address) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        `Connect Phantom account ${pending.address.slice(0, 4)}…${pending.address.slice(-4)}`
      )
    }

    await consumeSiwsProof({
      uid,
      address,
      message: pending.message,
      signature,
      expectedAction: pending.action || undefined,
    })

    const action = String(pending.action || pending.tool || '')
    const propose = pending.propose || {}
    const mandate = asMandate(agent.mandate, agent.mandate?.redeemToWallet ?? null)
    let result: Record<string, unknown> = { ok: true, action }

    if (action === 'register_agent_wallet') {
      await assertWalletCleared(address)
      const now = Date.now()
      await ref.set(
        {
          agentWallet: address,
          agentWalletRegisteredAtMs: now,
          pendingSiws: admin.firestore.FieldValue.delete(),
          lastActionText: 'registered_agent_wallet',
          lastActionAtMs: now,
          updatedAtMs: now,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          mandate: { ...mandate, redeemToWallet: address },
        },
        { merge: true }
      )
      result = { ok: true, action, agentWallet: address }
    } else if (action === 'deposit_instructions') {
      result = {
        ...(await createAgentDepositIntent(uid, propose.amountUsdc)),
        action,
      }
      await clearPendingSiws(uid)
    } else if (action === 'supply' || action === 'commit_to_cycle') {
      checkSupplyAgainstMandate(mandate, Number(propose.amountUsdc) || 0)
      const offer = await capitalOffer({
        uid,
        amountUsdc: Number(propose.amountUsdc) || 0,
        mandate: {
          maxAllocationUsdc: mandate.maxAllocationUsdc,
          corridors: mandate.corridors,
          minReturnPct: mandate.minReturnPct,
          maxCommitmentHours: mandate.maxCommitmentHours,
        },
      })
      result = { ok: true, action: 'offer', ...offer, mandate }
      await clearPendingSiws(uid)
    } else if (action === 'cancel_offer' || action === 'withdraw_commitment') {
      const cancel = await capitalCancelOffer({
        uid,
        amountUsdc:
          propose.amountUsdc != null && Number(propose.amountUsdc) > 0
            ? Number(propose.amountUsdc)
            : undefined,
      })
      result = { ok: true, action: 'cancel_offer', ...cancel, mandate }
      await clearPendingSiws(uid)
    } else if (action === 'request_redemption') {
      const amountUsdc = Number(propose.amountUsdc) || 0
      if (!(amountUsdc > 0)) {
        throw new functions.https.HttpsError('invalid-argument', 'amountUsdc must be positive')
      }
      const redemption = await capitalRequestRedemption({ uid, amountUsdc })
      result = { ok: true, action: 'request_redemption', ...redemption, mandate }
      await clearPendingSiws(uid)
    } else if (action === 'request_withdrawal') {
      const amountUsdc =
        propose.amountUsdc == null ? undefined : Number(propose.amountUsdc)
      const withdrawal = await withVaultIdempotency({
        uid,
        key: propose.idempotencyKey == null ? null : String(propose.idempotencyKey),
        action: 'request_withdrawal',
        run: () =>
          requestUsdcWithdrawalForUser(uid, {
            amountUsdc,
            source: 'agent',
          }),
      })
      result = { ok: true, action: 'request_withdrawal', ...withdrawal, mandate }
      await clearPendingSiws(uid)
    } else {
      await clearPendingSiws(uid)
      throw new functions.https.HttpsError(
        'failed-precondition',
        `Unknown pending action: ${action || 'none'}`
      )
    }

    const next = await ref.get()
    return { ...result, agent: publicAgent(next.data()) }
  })

async function resolveOauthAccessToken(
  token: string
): Promise<{ uid: string } | null> {
  const key = String(token || '').trim()
  if (!key.startsWith('paga_oauth_')) return null
  const snap = await db().collection('deskOauthTokens').doc(hashSecret(key)).get()
  if (!snap.exists) return null
  const data = snap.data() || {}
  if (String(data.type) !== 'access') return null
  if (Number(data.expiresAtMs) < Date.now()) return null
  const resource = String(data.resource || '')
  if (resource && !VAULT_OAUTH_RESOURCES.has(resource)) return null
  const uid = String(data.uid || '')
  if (!uid) return null
  return { uid }
}

async function resolveAgentFromBearer(
  req: functions.https.Request
): Promise<{
  uid: string
  agent: admin.firestore.DocumentData
  authMode: 'pair' | 'oauth'
}> {
  const header = String(req.get('authorization') || '')
  const match = header.match(/^Bearer\s+(.+)$/i)
  const key = match?.[1]?.trim()
  if (!key) {
    throw Object.assign(new Error('Missing Bearer token'), { status: 401 })
  }

  const oauth = await resolveOauthAccessToken(key)
  if (oauth) {
    return {
      uid: oauth.uid,
      agent: {
        status: 'active',
        name: 'OAuth directory',
        agentWallet: null,
        mandate: DEFAULT_MANDATE,
      },
      authMode: 'oauth',
    }
  }

  const keyHash = hashSecret(key)
  const keySnap = await db().collection('agentKeys').doc(keyHash).get()
  if (!keySnap.exists) {
    throw Object.assign(new Error('Invalid agent key'), { status: 401 })
  }
  const uid = String(keySnap.data()?.uid || '')
  if (!uid) {
    throw Object.assign(new Error('Invalid agent key'), { status: 401 })
  }
  const agentSnap = await agentRef(uid).get()
  if (!agentSnap.exists || String(agentSnap.data()?.keyHash) !== keyHash) {
    throw Object.assign(new Error('Agent key revoked'), { status: 401 })
  }
  return { uid, agent: agentSnap.data() || {}, authMode: 'pair' }
}

const OAUTH_READ_TOOLS = new Set([
  'get_mandate',
  'get_position',
  'get_terms',
  'get_vault_terms',
  'get_risk_disclosure',
  'get_risk',
  'get_capacity',
  'get_utilization',
  'get_withdrawal_status',
  'get_withdrawals',
  'get_withdrawal',
  'get_cycle_history',
  'get_cycles',
  'get_cycle_risk',
  'get_delivery_risk',
  'get_opportunity',
  'get_data_catalog',
  'get_float_series',
  'get_market_risk',
  'get_siws_challenge',
  'siws_challenge',
])

function cors(res: functions.Response) {
  res.set('Access-Control-Allow-Origin', '*')
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.set(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, Accept, Idempotency-Key, Mcp-Session-Id'
  )
}

/**
 * MCP-compatible HTTP surface for pairing + read/write tools.
 * Stage 3 reads + Stage 4: agent wallet registration, SIWS challenges,
 * wallet-signed writes (request_withdrawal + aliases) on human vault rails.
 */
export const vault_mcpEarnAgent = functions
  .region('us-central1')
  .https.onRequest(async (req, res) => {
    cors(res)
    if (req.method === 'OPTIONS') {
      res.status(204).send('')
      return
    }

    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
      // Idempotency-Key header wins when body omits the field (REST + MCP facades).
      const headerIdem = req.get('Idempotency-Key') || req.get('idempotency-key')
      if (headerIdem && body.idempotencyKey == null) {
        body.idempotencyKey = String(headerIdem)
      }
      const tool = String(body.tool || body.method || req.query.tool || '').replace(/^tools\//, '')

      // Pairing: exchange single-use code for scoped API key (no prior Bearer).
      if (tool === 'pair' || tool === 'exchange_pairing') {
        const code = String(body.code || body.pairing_code || '').trim().toUpperCase()
        const name = String(body.name || body.agent_name || 'Treasury bot').slice(0, 64)
        if (!code) {
          res.status(400).json({ error: 'pairing code required' })
          return
        }
        const codeHash = hashSecret(code)
        const pairingRef = db().collection('agentPairings').doc(codeHash)
        const pairingSnap = await pairingRef.get()
        if (!pairingSnap.exists) {
          res.status(400).json({ error: 'Invalid or used pairing code' })
          return
        }
        const pairing = pairingSnap.data() || {}
        const expiresAtMs = Number(pairing.expiresAtMs) || 0
        if (Date.now() > expiresAtMs) {
          await pairingRef.delete().catch(() => undefined)
          res.status(400).json({ error: 'Pairing code expired' })
          return
        }
        const uid = String(pairing.uid || '')
        if (!uid) {
          res.status(400).json({ error: 'Invalid pairing code' })
          return
        }

        const apiKey = randomApiKey()
        const keyHash = hashSecret(apiKey)
        const keySuffix = apiKey.slice(-4)
        const now = Date.now()
        const wallet =
          pairing.redeemToWallet == null
            ? (await resolveSupplyWallet(uid)) || null
            : String(pairing.redeemToWallet)

        const agentSnap = await agentRef(uid).get()
        const mandate = asMandate(agentSnap.data()?.mandate, wallet)
        mandate.redeemToWallet = wallet

        await db().runTransaction(async (tx) => {
          const fresh = await tx.get(pairingRef)
          if (!fresh.exists) throw new Error('Pairing already used')
          tx.delete(pairingRef)
          tx.set(
            agentRef(uid),
            {
              status: 'active',
              name,
              keySuffix,
              keyHash,
              pairingCodeHash: null,
              pairingExpiresAtMs: null,
              mandate,
              lastActionText: 'paired',
              lastActionAtMs: now,
              updatedAtMs: now,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          )
          tx.set(db().collection('agentKeys').doc(keyHash), {
            uid,
            status: 'active',
            name,
            createdAtMs: now,
          })
        })

        res.status(200).json({
          ok: true,
          api_key: apiKey,
          agent_name: name,
          mandate,
          mcp_server: MCP_URL_PUBLIC,
          rest_base: REST_URL_PUBLIC,
          openapi: OPENAPI_URL_PUBLIC,
          treasury: VAULT_USDC_TREASURY,
          mint: VAULT_USDC_MINT,
          fundFirst:
            'Tell the human the treasury address and call deposit_instructions for solanaPayUrl before expecting a funded position.',
          note: 'Store api_key securely. Same key for MCP and REST. Authorization: Bearer <api_key>.',
        })
        return
      }

      const { uid, agent, authMode } = await resolveAgentFromBearer(req)
      const mandate =
        authMode === 'oauth'
          ? asMandate(DEFAULT_MANDATE, null)
          : assertActiveMandate(agent)

      if (authMode === 'oauth' && !OAUTH_READ_TOOLS.has(tool)) {
        res.status(403).json({
          ok: false,
          error:
            'OAuth directory tokens are read-only on the vault MCP. Pair with an API key + SIWS for writes.',
          authMode: 'oauth',
        })
        return
      }

      if (tool === 'get_mandate') {
        res.status(200).json({
          ok: true,
          job: 'Check capacity and position; deposit/commit within limits; withdraw to the agent wallet only.',
          mandate,
          status: agent.status,
          name: agent.name,
          agentWallet: agent.agentWallet == null ? null : String(agent.agentWallet),
          treasury: VAULT_USDC_TREASURY,
          mint: VAULT_USDC_MINT,
          fundFirst:
            'If position is empty, tell the human to send SPL USDC to treasury (or pay solanaPayUrl from deposit_instructions).',
          authMode,
          firstJobTools: [
            'get_mandate',
            'get_capacity',
            'get_position',
            'get_terms',
            'get_withdrawal_status',
            'register_agent_wallet',
            'deposit_instructions',
            'commit_to_cycle',
            'request_withdrawal',
          ],
        })
        return
      }

      if (tool === 'get_position') {
        const pos = await positionRef(uid).get()
        res.status(200).json({
          ok: true,
          position: buildPart27Position(
            (pos.data() || {}) as Record<string, unknown>,
            mandate.redeemToWallet
          ),
        })
        return
      }

      if (tool === 'get_terms' || tool === 'get_vault_terms') {
        res.status(200).json(await vaultTermsPayload())
        return
      }

      if (tool === 'get_risk_disclosure' || tool === 'get_risk') {
        res.status(200).json(riskDisclosurePayload())
        return
      }

      if (tool === 'get_capacity' || tool === 'get_utilization') {
        res.status(200).json(await capacityPayload(mandate))
        return
      }

      if (tool === 'get_withdrawal_status' || tool === 'get_withdrawals') {
        res.status(200).json(await withdrawalStatusPayload(uid))
        return
      }

      if (tool === 'get_withdrawal') {
        const id = String(body.id || body.withdrawalId || req.query.id || '').trim()
        if (!id) {
          res.status(400).json({ error: 'id required' })
          return
        }
        const all = await withdrawalStatusPayload(uid)
        const pending = all.pending as { id?: string } | null
        const fromRecent = (all.recent || []).find(
          (w: { id?: string }) => String(w.id || '') === id
        )
        const fromPending =
          pending && String(pending.id || '') === id ? pending : null
        const withdrawal = fromRecent || fromPending
        if (!withdrawal) {
          res.status(404).json({ ok: false, error: 'Withdrawal not found', id })
          return
        }
        res.status(200).json({ ok: true, withdrawal })
        return
      }

      if (tool === 'get_cycle_history' || tool === 'get_cycles') {
        const limit =
          body.limit != null && Number(body.limit) > 0 ? Number(body.limit) : 14
        res.status(200).json(await cycleHistoryPayload(limit))
        return
      }

      if (tool === 'get_cycle_risk' || tool === 'get_delivery_risk') {
        res.status(200).json(await cycleRiskPayload())
        return
      }

      if (tool === 'get_opportunity') {
        const feed = await getOpportunityFeed(mandate)
        res.status(200).json(feed)
        return
      }

      if (tool === 'get_data_catalog') {
        res.status(200).json(await dataCatalogPayload())
        return
      }

      if (tool === 'get_float_series') {
        const limit =
          body.limit != null && Number(body.limit) > 0 ? Number(body.limit) : 96
        res.status(200).json(await floatSeriesPayload(limit))
        return
      }

      if (tool === 'get_market_risk') {
        res.status(200).json(await marketRiskPayload())
        return
      }

      if (tool === 'get_siws_challenge' || tool === 'siws_challenge') {
        const agentWallet =
          agent.agentWallet == null ? null : String(agent.agentWallet)
        const address = String(body.address || agentWallet || '').trim()
        if (!isLikelySolanaAddress(address)) {
          res.status(400).json({
            error:
              'address required (registered agentWallet or Solana pubkey to register)',
          })
          return
        }
        const action = String(body.action || 'generic').slice(0, 64)
        const statement = String(
          body.statement ||
            `Authorize PAGA vault action "${action}" for agent ${agent.name || 'bot'}`
        )
        const challenge = await issueSiwsChallenge({
          uid,
          address,
          statement,
          action,
          origin: body.origin != null ? String(body.origin) : undefined,
        })
        res.status(200).json({ ok: true, challenge })
        return
      }

      if (tool === 'register_agent_wallet' || tool === 'register_wallet') {
        const siws = readSiwsFromBody(body as Record<string, unknown>)
        const address = String(siws.address || body.wallet || '').trim()
        if (!isLikelySolanaAddress(address)) {
          res.status(400).json({ error: 'wallet / address required' })
          return
        }
        if (!siws.message || !siws.signature) {
          const challenge = await issueSiwsChallenge({
            uid,
            address,
            statement: `Register ${address} as my PAGA capital-provider agent wallet.`,
            action: 'register_agent_wallet',
          })
          await savePendingSiws({
            uid,
            action: 'register_agent_wallet',
            tool: 'register_agent_wallet',
            challenge,
            propose: { address, wallet: address },
          })
          res.status(200).json({
            ok: false,
            needsSiws: true,
            challenge,
            openInApp: 'Open PAGA Earn and tap Sign with Phantom.',
            note: 'Do not invent a signature. The owner signs in the PAGA app with Phantom.',
          })
          return
        }
        const existingWallet =
          agent.agentWallet == null ? null : String(agent.agentWallet)
        if (existingWallet && existingWallet !== address) {
          res.status(400).json({
            error:
              'An agent wallet is already registered. Revoke the agent to clear it, then pair again.',
            agentWallet: existingWallet,
          })
          return
        }
        await consumeSiwsProof({
          uid,
          address,
          message: siws.message,
          signature: siws.signature,
          expectedAction: 'register_agent_wallet',
        })
        await assertWalletCleared(address)
        const now = Date.now()
        await agentRef(uid).set(
          {
            agentWallet: address,
            agentWalletRegisteredAtMs: now,
            pendingSiws: admin.firestore.FieldValue.delete(),
            lastActionText: 'registered_agent_wallet',
            lastActionAtMs: now,
            updatedAtMs: now,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            mandate: {
              ...mandate,
              // Prefer agent wallet as redeem target when registering.
              redeemToWallet: address,
            },
          },
          { merge: true }
        )
        const next = await agentRef(uid).get()
        res.status(200).json({
          ok: true,
          agentWallet: address,
          agent: publicAgent(next.data()),
        })
        return
      }

      if (tool === 'deposit_instructions' || tool === 'create_deposit_intent') {
        // No SIWS: intent only creates a Solana Pay reference. User still pays from their wallet.
        const deposit = await createAgentDepositIntent(uid, body.amountUsdc)
        res.status(200).json(deposit)
        return
      }

      if (tool === 'supply' || tool === 'commit_to_cycle') {
        const gate = await requireAgentSiwsOrChallenge({
          uid,
          agent,
          body: body as Record<string, unknown>,
          action: 'supply',
          tool: tool === 'commit_to_cycle' ? 'commit_to_cycle' : 'supply',
          statement: `Commit ${Number(body.amountUsdc) || 0} USDC into the PAGA cycle.`,
          propose: { amountUsdc: body.amountUsdc ?? null },
        })
        if ('needsSiws' in gate) {
          res.status(200).json({
            ok: false,
            needsSiws: true,
            challenge: gate.challenge,
            openInApp: 'Open PAGA Earn and tap Sign with Phantom.',
            propose: { tool: 'commit_to_cycle', amountUsdc: body.amountUsdc ?? null },
          })
          return
        }
        // Legacy: offer idle USDC into the cycle. New Phantom/agent deposits
        // auto-commit on credit (capitalAutoCommitDeposit) — use this for
        // residual idle that was never committed.
        checkSupplyAgainstMandate(mandate, Number(body.amountUsdc) || 0)
        const result = await capitalOffer({
          uid,
          amountUsdc: Number(body.amountUsdc) || 0,
          mandate: {
            maxAllocationUsdc: mandate.maxAllocationUsdc,
            corridors: mandate.corridors,
            minReturnPct: mandate.minReturnPct,
            maxCommitmentHours: mandate.maxCommitmentHours,
          },
        })
        res.status(200).json({ ok: true, action: 'offer', ...result, mandate })
        return
      }

      if (tool === 'cancel_offer' || tool === 'withdraw_commitment') {
        const gate = await requireAgentSiwsOrChallenge({
          uid,
          agent,
          body: body as Record<string, unknown>,
          action: 'cancel_offer',
          tool: tool === 'withdraw_commitment' ? 'withdraw_commitment' : 'cancel_offer',
          statement: 'Cancel open PAGA capital offers back to available.',
          propose: { amountUsdc: body.amountUsdc ?? null },
        })
        if ('needsSiws' in gate) {
          res.status(200).json({
            ok: false,
            needsSiws: true,
            challenge: gate.challenge,
            openInApp: 'Open PAGA Earn and tap Sign with Phantom.',
            propose: {
              tool: 'withdraw_commitment',
              amountUsdc: body.amountUsdc ?? null,
            },
          })
          return
        }
        const result = await capitalCancelOffer({
          uid,
          amountUsdc:
            body.amountUsdc != null && Number(body.amountUsdc) > 0
              ? Number(body.amountUsdc)
              : undefined,
        })
        res.status(200).json({ ok: true, action: 'cancel_offer', ...result, mandate })
        return
      }

      if (tool === 'request_redemption') {
        const gate = await requireAgentSiwsOrChallenge({
          uid,
          agent,
          body: body as Record<string, unknown>,
          action: 'request_redemption',
          tool: 'request_redemption',
          statement: `Queue redemption of ${Number(body.amountUsdc) || 0} USDC at cycle release.`,
          propose: { amountUsdc: body.amountUsdc ?? null },
        })
        if ('needsSiws' in gate) {
          res.status(200).json({
            ok: false,
            needsSiws: true,
            challenge: gate.challenge,
            openInApp: 'Open PAGA Earn and tap Sign with Phantom.',
            propose: {
              tool: 'request_redemption',
              amountUsdc: body.amountUsdc ?? null,
            },
          })
          return
        }
        const amountUsdc = Number(body.amountUsdc) || 0
        if (!(amountUsdc > 0)) {
          res.status(400).json({ error: 'amountUsdc must be positive' })
          return
        }
        const result = await capitalRequestRedemption({ uid, amountUsdc })
        res.status(200).json({ ok: true, action: 'request_redemption', ...result, mandate })
        return
      }

      if (tool === 'request_withdrawal' || tool === 'request_usdc_withdrawal') {
        const gate = await requireAgentSiwsOrChallenge({
          uid,
          agent,
          body: body as Record<string, unknown>,
          action: 'request_withdrawal',
          tool: 'request_withdrawal',
          statement: `Withdraw ${
            body.amountUsdc != null ? Number(body.amountUsdc) : 'available'
          } USDC from PAGA to the deposit wallet within 24h.`,
          propose: {
            amountUsdc: body.amountUsdc ?? null,
            idempotencyKey: body.idempotencyKey ?? null,
          },
        })
        if ('needsSiws' in gate) {
          res.status(200).json({
            ok: false,
            needsSiws: true,
            challenge: gate.challenge,
            openInApp: 'Open PAGA Earn and tap Sign with Phantom.',
            propose: {
              tool: 'request_withdrawal',
              amountUsdc: body.amountUsdc ?? null,
            },
          })
          return
        }
        const amountUsdc =
          body.amountUsdc == null ? undefined : Number(body.amountUsdc)
        const result = await withVaultIdempotency({
          uid,
          key:
            body.idempotencyKey == null ? null : String(body.idempotencyKey),
          action: 'request_withdrawal',
          run: () =>
            requestUsdcWithdrawalForUser(uid, {
              amountUsdc,
              source: 'agent',
            }),
        })
        res.status(200).json({ ok: true, action: 'request_withdrawal', ...result, mandate })
        return
      }

      if (tool === 'claim_rewards') {
        res.status(403).json({
          ok: false,
          error:
            'PAG claim → USDC is legally gated and not enabled yet. Accrued points remain on get_position.pagPoints.',
          gated: true,
        })
        return
      }

      res.status(400).json({
        error: 'Unknown tool',
        tools: [
          'pair',
          'get_mandate',
          'get_position',
          'get_terms',
          'get_capacity',
          'get_withdrawal_status',
          'get_withdrawal',
          'get_cycle_history',
          'get_cycle_risk',
          'get_risk_disclosure',
          'get_opportunity',
          'get_siws_challenge',
          'register_agent_wallet',
          'deposit_instructions',
          'create_deposit_intent',
          'supply',
          'commit_to_cycle',
          'cancel_offer',
          'withdraw_commitment',
          'request_redemption',
          'request_withdrawal',
          'claim_rewards',
        ],
      })
    } catch (err: unknown) {
      const status = Number((err as { status?: number })?.status) || 500
      const message = err instanceof Error ? err.message : 'Server error'
      if (status === 401) {
        res.status(401).json({ error: message })
        return
      }
      if (err instanceof functions.https.HttpsError) {
        res.status(400).json({ error: err.message })
        return
      }
      functions.logger.error('vault_mcpEarnAgent', err)
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message })
    }
  })

/** Expire unused waiting pairings (client also handles UX). */
export const vault_expireAgentPairings = functions
  .region('us-central1')
  .pubsub.schedule('every 15 minutes')
  .onRun(async () => {
    const now = Date.now()
    const snap = await db()
      .collection('agentPairings')
      .where('expiresAtMs', '<', now)
      .limit(100)
      .get()
    const batch = db().batch()
    for (const docSnap of snap.docs) {
      batch.delete(docSnap.ref)
      const uid = String(docSnap.data()?.uid || '')
      if (!uid) continue
      batch.set(
        agentRef(uid),
        {
          status: 'none',
          pairingCodeHash: null,
          pairingExpiresAtMs: null,
          updatedAtMs: now,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
    }
    if (!snap.empty) await batch.commit()
    return null
  })
