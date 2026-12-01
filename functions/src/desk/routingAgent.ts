/**
 * Phase E — desk routing AI: pairing, mandate, HTTP tools.
 * Tools: get_rates, get_payments, get_linked_banks, get_mandate, split_payout.
 * hold_rands / convert_reward rejected while DESK_AI_HOLD_CONVERT_ENABLED is off.
 * Never pay in. Destinations = caller's verified linkedBanks only.
 */
import * as functions from 'firebase-functions'
import * as admin from 'firebase-admin'
import * as crypto from 'crypto'
import { fetchQuotedMznPerZar } from '../fx/quotedMznZar'
import { createBankWithdrawalRequestForUser } from '../tx/createBankWithdrawalRequest'
import { deskAiHoldConvertEnabled, deskRoutingAiEnabled } from './routingAgentFlags'
import {
  linkedBankKey,
  resolveSplitLegs,
  type DeskLinkedBank,
  type SplitLegInput,
} from './routingAgentMandate'

function db() {
  return admin.firestore()
}

const PAIRING_TTL_MS = 15 * 60 * 1000
const HTTP_URL =
  'https://us-central1-gobankless-dev.cloudfunctions.net/desk_mcpRoutingAgent'

const DEFAULT_MANDATE = {
  canReadRates: true,
  canReadPayments: true,
  canSplitPayouts: true,
  canHoldRands: false,
  canConvertReward: false,
  maxSplitLegs: 5,
}

type Mandate = typeof DEFAULT_MANDATE

function agentRef(uid: string) {
  return db().collection('users').doc(uid).collection('desk').doc('agent')
}

function hashSecret(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

function randomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.randomBytes(8)
  let out = ''
  for (let i = 0; i < 8; i++) out += alphabet[bytes[i]! % alphabet.length]
  return `${out.slice(0, 4)}-${out.slice(4)}`
}

function randomApiKey(): string {
  return `paga_desk_${crypto.randomBytes(24).toString('base64url')}`
}

function asMandate(raw: unknown): Mandate {
  const m = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    canReadRates: m.canReadRates !== false,
    canReadPayments: m.canReadPayments !== false,
    canSplitPayouts: m.canSplitPayouts !== false,
    canHoldRands: deskAiHoldConvertEnabled() && m.canHoldRands === true,
    canConvertReward: deskAiHoldConvertEnabled() && m.canConvertReward === true,
    maxSplitLegs: Math.max(
      1,
      Math.min(10, Number(m.maxSplitLegs) || DEFAULT_MANDATE.maxSplitLegs)
    ),
  }
}

function publicAgent(data: admin.firestore.DocumentData | undefined) {
  return {
    status: String(data?.status || 'none'),
    name: data?.name == null ? null : String(data.name),
    keySuffix: data?.keySuffix == null ? null : String(data.keySuffix),
    pairingExpiresAtMs:
      data?.pairingExpiresAtMs == null ? null : Number(data.pairingExpiresAtMs) || null,
    lastActionText: data?.lastActionText == null ? null : String(data.lastActionText),
    lastActionAtMs: data?.lastActionAtMs == null ? null : Number(data.lastActionAtMs) || null,
    mandate: asMandate(data?.mandate),
    connectedAtMs: data?.connectedAtMs == null ? null : Number(data.connectedAtMs) || null,
    updatedAtMs: data?.updatedAtMs == null ? null : Number(data.updatedAtMs) || null,
  }
}

function buildPrompt(code: string): string {
  return [
    'Connect to PAGA as my routing desk AI.',
    '',
    `HTTP tools endpoint (POST JSON): ${HTTP_URL}`,
    `Pairing code: ${code} (expires in 15 min)`,
    '',
    `1) Pair: POST {"tool":"pair","code":"${code}","name":"Claude"}`,
    '   Use name "Claude", "Cursor", or "ChatGPT" so the desk shows the right icon.',
    '   → save api_key from the response.',
    '2) Then call tools with header Authorization: Bearer <api_key>',
    '   {"tool":"get_rates"} {"tool":"get_payments"} {"tool":"get_linked_banks"}',
    '   {"tool":"split_payout","legs":[{"amountZar":1000,"linkedBankId":"..."}]}',
    '',
    'You may: read rates, payments and arrival times; split ZAR payouts to my verified accounts only.',
    'Never pay in. Only see my data.',
    'Hold rands / convert rewards are not enabled yet (legal review).',
    'ChatGPT mobile cannot attach custom MCP — use HTTP/curl or Cursor.',
  ].join('\n')
}

function assertRoutingEnabled() {
  if (!deskRoutingAiEnabled()) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Desk routing AI is disabled.'
    )
  }
}

async function loadLinkedBanks(uid: string): Promise<DeskLinkedBank[]> {
  const snap = await db().collection('users').doc(uid).get()
  const raw = snap.data()?.linkedBanks
  const banks: DeskLinkedBank[] = []
  if (Array.isArray(raw)) {
    raw.forEach((row, i) => {
      if (!row || typeof row !== 'object') return
      const b = row as DeskLinkedBank
      banks.push({
        ...b,
        id: linkedBankKey(b, i),
      })
    })
  }
  // Fallback: first-payout details on cashZAR
  if (!banks.length) {
    const zar = await db()
      .collection('users')
      .doc(uid)
      .collection('wallets')
      .doc('cashZAR')
      .get()
    const details = zar.data()?.firstPayoutDetails as DeskLinkedBank | undefined
    if (details?.accountNumber) {
      banks.push({
        ...details,
        country: details.country || 'South Africa',
        id: linkedBankKey(details, 0),
        isDefault: true,
      })
    }
  }
  return banks
}

/** Create / refresh a 15-minute pairing code + copyable prompt. */
export const desk_createAgentPairing = functions
  .region('us-central1')
  .https.onCall(async (_data, context) => {
    assertRoutingEnabled()
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const uid = context.auth.uid
    const code = randomCode()
    const codeHash = hashSecret(code)
    const now = Date.now()
    const expiresAtMs = now + PAIRING_TTL_MS

    const existing = await agentRef(uid).get()
    const existingStatus = String(existing.data()?.status || 'none')
    if (existingStatus === 'active' || existingStatus === 'paused') {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'An AI is already connected. Disconnect it before pairing a new one.'
      )
    }

    const prevHash = existing.data()?.pairingCodeHash
    if (prevHash) {
      await db()
        .collection('deskAgentPairings')
        .doc(String(prevHash))
        .delete()
        .catch(() => undefined)
    }

    const mandate = asMandate(existing.data()?.mandate)
    await db().collection('deskAgentPairings').doc(codeHash).set({
      uid,
      expiresAtMs,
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
      prompt: buildPrompt(code),
      expiresAtMs,
      agent: publicAgent(agentDoc),
      httpUrl: HTTP_URL,
    }
  })

export const desk_setAgentStatus = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    assertRoutingEnabled()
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
      throw new functions.https.HttpsError('failed-precondition', 'No connected AI to update')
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
      await db().collection('deskAgentKeys').doc(String(keyHash)).set(
        { status, updatedAtMs: now },
        { merge: true }
      )
    }
    const next = await ref.get()
    return { ok: true, agent: publicAgent(next.data()) }
  })

export const desk_revokeAgent = functions
  .region('us-central1')
  .https.onCall(async (_data, context) => {
    assertRoutingEnabled()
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
      await db().collection('deskAgentKeys').doc(String(keyHash)).delete().catch(() => undefined)
    }
    if (pairingHash) {
      await db()
        .collection('deskAgentPairings')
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
      mandate: asMandate(snap.data()?.mandate),
      revokedAtMs: now,
      updatedAtMs: now,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }
    await ref.set(agentDoc, { merge: true })
    return { ok: true, agent: publicAgent(agentDoc) }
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
  const keySnap = await db().collection('deskAgentKeys').doc(keyHash).get()
  if (!keySnap.exists) {
    throw Object.assign(new Error('Invalid agent key'), { status: 401 })
  }
  const uid = String(keySnap.data()?.uid || '')
  if (!uid) {
    throw Object.assign(new Error('Invalid agent key'), { status: 401 })
  }
  if (String(keySnap.data()?.status || '') === 'revoked') {
    throw Object.assign(new Error('Agent key revoked'), { status: 401 })
  }
  const agentSnap = await agentRef(uid).get()
  return { uid, agent: agentSnap.data() || {} }
}

function assertActive(agent: admin.firestore.DocumentData | undefined): Mandate {
  const status = String(agent?.status || 'none')
  if (status === 'paused') {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'AI is paused. Resume it in Your AI before acting.'
    )
  }
  if (status !== 'active') {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'No active desk AI mandate for this key.'
    )
  }
  return asMandate(agent?.mandate)
}

function cors(res: functions.Response) {
  res.set('Access-Control-Allow-Origin', '*')
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type')
}

export const desk_mcpRoutingAgent = functions
  .region('us-central1')
  .https.onRequest(async (req, res) => {
    cors(res)
    if (req.method === 'OPTIONS') {
      res.status(204).send('')
      return
    }
    if (!deskRoutingAiEnabled()) {
      res.status(503).json({ error: 'Desk routing AI is disabled' })
      return
    }

    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
      const tool = String(body.tool || body.method || req.query.tool || '').replace(/^tools\//, '')

      if (tool === 'pair' || tool === 'exchange_pairing') {
        const code = String(body.code || body.pairing_code || '').trim().toUpperCase()
        const name = String(body.name || body.agent_name || 'Routing AI').slice(0, 64)
        if (!code) {
          res.status(400).json({ error: 'pairing code required' })
          return
        }
        const codeHash = hashSecret(code)
        const pairingRef = db().collection('deskAgentPairings').doc(codeHash)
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
        const agentSnap = await agentRef(uid).get()
        const mandate = asMandate(agentSnap.data()?.mandate)
        const nameLower = name.toLowerCase()
        const clientKind =
          nameLower.includes('claude') || nameLower.includes('anthropic')
            ? 'claude'
            : nameLower.includes('cursor')
              ? 'cursor'
              : nameLower.includes('chatgpt') ||
                  nameLower.includes('openai') ||
                  /\bgpt\b/.test(nameLower)
                ? 'chatgpt'
                : 'unknown'

        await db().runTransaction(async (tx) => {
          const fresh = await tx.get(pairingRef)
          if (!fresh.exists) throw new Error('Pairing already used')
          tx.delete(pairingRef)
          tx.set(
            agentRef(uid),
            {
              status: 'active',
              name,
              clientKind,
              keySuffix,
              keyHash,
              pairingCodeHash: null,
              pairingExpiresAtMs: null,
              mandate,
              connectedAtMs: now,
              lastActionText: 'paired',
              lastActionAtMs: now,
              updatedAtMs: now,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          )
          tx.set(db().collection('deskAgentKeys').doc(keyHash), {
            uid,
            status: 'active',
            name,
            clientKind,
            createdAtMs: now,
          })
        })

        res.status(200).json({
          ok: true,
          api_key: apiKey,
          agent_name: name,
          mandate,
          http_url: HTTP_URL,
          note: 'Store api_key securely. Use Authorization: Bearer <api_key> for tools.',
        })
        return
      }

      const { uid, agent } = await resolveAgentFromBearer(req)
      const mandate = assertActive(agent)

      if (tool === 'get_mandate') {
        res.status(200).json({
          ok: true,
          mandate,
          status: agent.status,
          name: agent.name,
          holdConvertEnabled: deskAiHoldConvertEnabled(),
        })
        return
      }

      if (tool === 'get_rates') {
        if (!mandate.canReadRates) {
          res.status(403).json({ error: 'Mandate does not allow reading rates' })
          return
        }
        const sellRate = await fetchQuotedMznPerZar()
        res.status(200).json({
          ok: true,
          corridor: 'MZN_ZAR',
          sellRateMZNperZAR: sellRate,
          cutoff: '15:00 SAST',
          nextLiquidityOpen: '09:00 SAST',
          note: 'Rates are live quotes — not a fixed APY.',
        })
        return
      }

      if (tool === 'get_payments') {
        if (!mandate.canReadPayments) {
          res.status(403).json({ error: 'Mandate does not allow reading payments' })
          return
        }
        const [events, zarWallet] = await Promise.all([
          db()
            .collection('users')
            .doc(uid)
            .collection('activityEvents')
            .orderBy('createdAt', 'desc')
            .limit(20)
            .get(),
          db().collection('users').doc(uid).collection('wallets').doc('cashZAR').get(),
        ])
        const payments = events.docs.map((d) => {
          const x = d.data()
          return {
            id: d.id,
            kind: x.kind || null,
            title: x.title || null,
            body: x.body || null,
            amountValue: x.amountValue ?? null,
            amountCurrency: x.amountCurrency || null,
            createdAtMs: x.createdAt?.toMillis?.() || null,
          }
        })
        const zar = zarWallet.data() || {}
        res.status(200).json({
          ok: true,
          zarBalance: Number(zar.fiatBalance) || 0,
          liquidZar: Number(zar.liquidZarBalance ?? zar.fiatBalance) || 0,
          payments,
        })
        return
      }

      if (tool === 'get_linked_banks') {
        const banks = await loadLinkedBanks(uid)
        res.status(200).json({
          ok: true,
          banks: banks.map((b, i) => ({
            linkedBankId: linkedBankKey(b, i),
            country: b.country || null,
            bankName: b.bankName || null,
            accountHolderName: b.accountHolderName || null,
            accountMasked: String(b.accountNumber || '').replace(/\d(?=\d{4})/g, '•'),
            isDefault: Boolean(b.isDefault),
          })),
        })
        return
      }

      if (tool === 'hold_rands' || tool === 'convert_reward') {
        res.status(403).json({
          error: `${tool} is not enabled (pending legal review). Feature flag DESK_AI_HOLD_CONVERT_ENABLED is off.`,
          holdConvertEnabled: false,
        })
        return
      }

      if (tool === 'split_payout') {
        if (!mandate.canSplitPayouts) {
          res.status(403).json({ error: 'Mandate does not allow split payouts' })
          return
        }
        const legsRaw = Array.isArray(body.legs) ? (body.legs as SplitLegInput[]) : []
        if (legsRaw.length > mandate.maxSplitLegs) {
          res.status(400).json({
            error: `Too many legs (max ${mandate.maxSplitLegs})`,
          })
          return
        }
        const banks = await loadLinkedBanks(uid)
        const resolved = resolveSplitLegs(banks, legsRaw)
        if (!resolved.ok) {
          res.status(400).json({ error: resolved.error })
          return
        }

        const groupId = `desk-ai-split-${Date.now()}`
        const results: Array<{ txId: string; amountZar: number; linkedBankId: string }> = []
        for (const leg of resolved.legs) {
          const bank = leg.bank
          const out = await createBankWithdrawalRequestForUser(
            uid,
            {
              country: String(bank.country || 'South Africa'),
              bankName: String(bank.bankName || 'Bank'),
              accountHolderName: String(bank.accountHolderName || ''),
              accountNumber: String(bank.accountNumber || ''),
              swiftBic: String(bank.swiftBic || 'ZARZAJJ'),
              sourceCurrency: 'ZAR',
              amountZAR: leg.amountZar,
              linkedBankId: leg.linkedBankId,
              groupId,
            },
            {
              instructionSource: 'AGENT_INSTRUCTED',
              recordingSource: 'ROUTING_AI',
            }
          )
          results.push({
            txId: out.txId,
            amountZar: leg.amountZar,
            linkedBankId: leg.linkedBankId,
          })
        }

        const now = Date.now()
        await agentRef(uid).set(
          {
            lastActionText: `split payout ${results.length} leg(s)`,
            lastActionAtMs: now,
            updatedAtMs: now,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        )

        res.status(200).json({
          ok: true,
          action: 'split_payout',
          groupId,
          legs: results,
        })
        return
      }

      res.status(400).json({
        error: 'Unknown tool',
        tools: [
          'pair',
          'get_mandate',
          'get_rates',
          'get_payments',
          'get_linked_banks',
          'split_payout',
          'hold_rands',
          'convert_reward',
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
      functions.logger.error('desk_mcpRoutingAgent', err)
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message })
    }
  })

export const desk_expireAgentPairings = functions
  .region('us-central1')
  .pubsub.schedule('every 15 minutes')
  .onRun(async () => {
    const now = Date.now()
    const snap = await db()
      .collection('deskAgentPairings')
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
