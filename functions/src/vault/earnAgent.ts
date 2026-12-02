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
  riskDisclosurePayload,
  vaultTermsPayload,
  withdrawalStatusPayload,
} from './earnAgentReads'

function db() {
  return admin.firestore()
}

const PAIRING_TTL_MS = 15 * 60 * 1000
/** Live HTTP tool host (Firebase). mcp.mozpaga.xyz is not a ChatGPT plugin yet. */
const MCP_URL =
  'https://us-central1-gobankless-dev.cloudfunctions.net/vault_mcpEarnAgent'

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

function publicAgent(data: admin.firestore.DocumentData | undefined) {
  const mandate = asMandate(data?.mandate, data?.mandate?.redeemToWallet ?? null)
  return {
    status: String(data?.status || 'none'),
    name: data?.name == null ? null : String(data.name),
    keySuffix: data?.keySuffix == null ? null : String(data.keySuffix),
    pairingExpiresAtMs:
      data?.pairingExpiresAtMs == null ? null : Number(data.pairingExpiresAtMs) || null,
    lastActionText: data?.lastActionText == null ? null : String(data.lastActionText),
    lastActionAtMs: data?.lastActionAtMs == null ? null : Number(data.lastActionAtMs) || null,
    mandate,
    updatedAtMs: data?.updatedAtMs == null ? null : Number(data.updatedAtMs) || null,
  }
}

function buildPrompt(code: string, wallet: string): string {
  const w = wallet || '{WALLET}'
  return [
    'Connect to PAGA Treasury as my capital-provider agent.',
    '',
    `HTTP tools endpoint (POST JSON): ${MCP_URL}`,
    `Pairing code: ${code} (expires in 15 min)`,
    '',
    '1) Pair: POST {"tool":"pair","code":"' + code + '","name":"Treasury bot"}',
    '   → save api_key from the response.',
    '2) Then call tools with header Authorization: Bearer <api_key>',
    '   Reads: get_position, get_terms, get_capacity, get_withdrawal_status,',
    '           get_cycle_history, get_risk_disclosure, get_opportunity, get_mandate',
    '   Writes: {"tool":"supply","amountUsdc":100}',
    '           {"tool":"deposit_instructions","amountUsdc":100}  (Solana Pay; you sign)',
    '           cancel_offer, request_redemption',
    '',
    `You may: read vault terms/capacity/position, supply USDC from ${w}, cancel`,
    'idle offers and request redemptions, within my mandate.',
    `Never send funds anywhere except ${w}.`,
    'PAGA never holds your keys. ChatGPT mobile cannot attach custom MCP — use HTTP/curl or Cursor.',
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
      pairingCodeHash: null,
      pairingExpiresAtMs: null,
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

async function resolveAgentFromBearer(
  req: functions.https.Request
): Promise<{ uid: string; agent: admin.firestore.DocumentData }> {
  const header = String(req.get('authorization') || '')
  const match = header.match(/^Bearer\s+(.+)$/i)
  const key = match?.[1]?.trim()
  if (!key) {
    throw Object.assign(new Error('Missing Bearer token'), { status: 401 })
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
  return { uid, agent: agentSnap.data() || {} }
}

function cors(res: functions.Response) {
  res.set('Access-Control-Allow-Origin', '*')
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type')
}

/**
 * MCP-compatible HTTP surface for pairing + read/write tools.
 * Stage 3 reads: get_position (Part 27 balances), get_terms, get_capacity,
 * get_withdrawal_status, get_cycle_history, get_risk_disclosure.
 * Writes: supply / cancel_offer / request_redemption / deposit_instructions.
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
          mcp_server: MCP_URL,
          note: 'Store api_key securely. Use Authorization: Bearer <api_key> for tools.',
        })
        return
      }

      const { uid, agent } = await resolveAgentFromBearer(req)
      const mandate = assertActiveMandate(agent)

      if (tool === 'get_mandate') {
        res.status(200).json({ ok: true, mandate, status: agent.status, name: agent.name })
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
        res.status(200).json(vaultTermsPayload())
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

      if (tool === 'get_cycle_history' || tool === 'get_cycles') {
        const limit =
          body.limit != null && Number(body.limit) > 0 ? Number(body.limit) : 14
        res.status(200).json(await cycleHistoryPayload(limit))
        return
      }

      if (tool === 'get_opportunity') {
        const feed = await getOpportunityFeed(mandate)
        res.status(200).json(feed)
        return
      }

      if (tool === 'deposit_instructions') {
        // Bot or human deposits via Solana Pay; PAGA never holds keys.
        const TREASURY = '2pVRNVuUekuTgpY7nCj7aUD1mZ7LApBNspxVCiuTYHyh'
        const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
        const bs58 = (await import('bs58')).default
        const reference = bs58.encode(crypto.randomBytes(32))
        const supplyId = db().collection('_').doc().id
        const amountHint =
          body.amountUsdc != null && Number(body.amountUsdc) > 0
            ? Number(body.amountUsdc)
            : null
        const payParams = new URLSearchParams()
        payParams.set('spl-token', USDC_MINT)
        payParams.set('reference', reference)
        payParams.set('label', 'PAGA')
        payParams.set('message', 'Supply USDC to PAGA')
        if (amountHint != null) payParams.set('amount', String(amountHint))
        const solanaPayUrl = `solana:${TREASURY}?${payParams.toString()}`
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
            treasury: TREASURY,
            mint: USDC_MINT,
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
        res.status(200).json({
          ok: true,
          supplyId,
          reference,
          treasury: TREASURY,
          mint: USDC_MINT,
          amountUsdc: amountHint,
          solanaPayUrl,
          note:
            'Sign and send USDC from the agent wallet (or open solanaPayUrl in Phantom). Sender becomes redeemToWallet. PAGA never holds keys.',
        })
        return
      }

      if (tool === 'supply') {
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

      if (tool === 'cancel_offer') {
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
        const amountUsdc = Number(body.amountUsdc) || 0
        if (!(amountUsdc > 0)) {
          res.status(400).json({ error: 'amountUsdc must be positive' })
          return
        }
        const result = await capitalRequestRedemption({ uid, amountUsdc })
        res.status(200).json({ ok: true, action: 'request_redemption', ...result, mandate })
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
          'get_cycle_history',
          'get_risk_disclosure',
          'get_opportunity',
          'deposit_instructions',
          'supply',
          'cancel_offer',
          'request_redemption',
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
