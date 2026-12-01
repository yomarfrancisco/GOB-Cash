/**
 * Phase F — build / persist / serve Goal proof snapshots.
 */
import * as functions from 'firebase-functions'
import * as admin from 'firebase-admin'
import { FALLBACK_USD_ZAR } from './capitalDeskBridge'
import { bucketsFromPosition } from './capitalLedger'
import { sastCycleDayKey } from './capitalOps'
import { buildGoalProofPayload, type VaultBookTotals } from './goalProofs'

function db() {
  return admin.firestore()
}

const TREASURY = '2pVRNVuUekuTgpY7nCj7aUD1mZ7LApBNspxVCiuTYHyh'
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
/** Observed treasury USDC ATA (owner = TREASURY). */
const TREASURY_USDC_ATA = '3BWBdkrcQ2o51927WAniP1hSjhcaECF9px3EZcABPA74'

function solanaRpcUrl(): string {
  const fromConfig = functions.config()?.solana?.rpc_url
  if (typeof fromConfig === 'string' && fromConfig.trim()) return fromConfig.trim()
  return process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com'
}

async function solanaRpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(solanaRpcUrl(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`)
  const json = (await res.json()) as { result?: T; error?: { message?: string } }
  if (json.error) throw new Error(json.error.message || 'Solana RPC error')
  return json.result as T
}

export async function readTreasuryUsdcOnChain(): Promise<number | null> {
  try {
    const bal = await solanaRpc<{
      value?: { uiAmount?: number | null; uiAmountString?: string | null }
    }>('getTokenAccountBalance', [TREASURY_USDC_ATA, { commitment: 'confirmed' }])
    const n = Number(bal?.value?.uiAmountString ?? bal?.value?.uiAmount)
    if (Number.isFinite(n) && n >= 0) return Math.round(n * 1e6) / 1e6
  } catch (err) {
    functions.logger.warn('[goalProofs] treasury USDC balance failed', err)
  }
  return null
}

async function sumVaultBook(): Promise<VaultBookTotals> {
  // Positions live at users/{uid}/vault/position — filter by doc id after scan.
  let idleUsdc = 0
  let offeredUsdc = 0
  let usedUsdc = 0
  try {
    const snap = await db().collectionGroup('vault').limit(500).get()
    for (const docSnap of snap.docs) {
      if (docSnap.id !== 'position') continue
      const b = bucketsFromPosition(docSnap.data() || {})
      idleUsdc += b.idleUsdc
      offeredUsdc += b.offeredUsdc
      usedUsdc += b.usedUsdc
    }
  } catch (err) {
    functions.logger.warn('[goalProofs] vault book scan failed; using offer fallback', err)
    const offers = await db().collection('vaultCapitalOffers').limit(500).get()
    for (const d of offers.docs) {
      const st = String(d.data()?.status || '')
      const amt = Math.max(0, Number(d.data()?.amountUsdc) || Number(d.data()?.committedUsdc) || 0)
      if (st === 'open') offeredUsdc += amt
      else if (st === 'committed') usedUsdc += amt
    }
  }
  return {
    idleUsdc: Math.round(idleUsdc * 1e6) / 1e6,
    offeredUsdc: Math.round(offeredUsdc * 1e6) / 1e6,
    usedUsdc: Math.round(usedUsdc * 1e6) / 1e6,
  }
}

async function readReserves(): Promise<{ zar: number; mzn: number }> {
  const [zar, mzn] = await Promise.all([
    db().collection('treasury').doc('zarReserve').get(),
    db().collection('treasury').doc('mznReserve').get(),
  ])
  return {
    zar: Math.max(0, Number(zar.data()?.fiatBalance) || 0),
    mzn: Math.max(0, Number(mzn.data()?.fiatBalance) || 0),
  }
}

async function readUsdZar(): Promise<number> {
  try {
    const hourly = await db()
      .collection('fxHourlyMznZar')
      .orderBy('providerUpdatedAt', 'desc')
      .limit(1)
      .get()
    const v = Number(hourly.docs[0]?.data()?.usdZar)
    if (Number.isFinite(v) && v > 0) return v
  } catch {
    /* fall through */
  }
  return FALLBACK_USD_ZAR
}

async function countWithdrawals14d(nowMs: number): Promise<{
  total: number
  ai: number
}> {
  const since = admin.firestore.Timestamp.fromMillis(nowMs - 14 * 24 * 3600_000)
  // Prefer top-level txs stamped by desk AI; fall back to activity kind counts.
  let total = 0
  let ai = 0
  try {
    const snap = await db()
      .collection('transactions')
      .where('transactionType', '==', 'WITHDRAWAL')
      .where('createdAt', '>=', since)
      .limit(500)
      .get()
    for (const d of snap.docs) {
      const x = d.data()
      total += 1
      if (
        String(x.instructionSource || '') === 'AGENT_INSTRUCTED' ||
        String(x.recordingSource || '') === 'ROUTING_AI'
      ) {
        ai += 1
      }
    }
    return { total, ai }
  } catch (err) {
    functions.logger.warn('[goalProofs] withdrawal count query failed', err)
  }
  return { total: 0, ai: 0 }
}

async function connectedProviderAgents(): Promise<number> {
  const offers = await db().collection('vaultCapitalOffers').limit(500).get()
  const uids = new Set<string>()
  for (const d of offers.docs) {
    const st = String(d.data()?.status || '')
    if (st === 'open' || st === 'committed') {
      const uid = String(d.data()?.uid || '')
      if (uid) uids.add(uid)
    }
  }
  return uids.size
}

export async function buildLiveGoalProof(nowMs: number = Date.now()) {
  const [usdcOnChain, book, reserves, usdZar, withdrawals, agents, cycles, opportunity] =
    await Promise.all([
      readTreasuryUsdcOnChain(),
      sumVaultBook(),
      readReserves(),
      readUsdZar(),
      countWithdrawals14d(nowMs),
      connectedProviderAgents(),
      db().collection('vaultCycles').orderBy('committedAtMs', 'desc').limit(1).get(),
      db().collection('vaultOpportunity').doc('current').get(),
    ])

  const cycleDoc = cycles.docs[0]
  const cycle = cycleDoc?.data() || null
  const opp = opportunity.data() || {}

  const lastCycle = cycle
    ? {
        cycleDay: String(cycleDoc!.id),
        filledUsdc: Number(cycle.filledUsdc) || 0,
        marginUsdc: Number(cycle.marginUsdc) || 0,
        status: String(cycle.status || ''),
        providerShareUsdc:
          cycle.providerShareUsdc == null ? null : Number(cycle.providerShareUsdc),
      }
    : null

  return buildGoalProofPayload({
    atMs: nowMs,
    usdcOnChain,
    book,
    zarReserve: reserves.zar,
    mznReserve: reserves.mzn,
    usdZar,
    utilizationPct: Number(opp.utilizationPct) || 0,
    lockHours: Number(opp.lockHours) || Number(cycle?.lockHours) || 18,
    providerReturnPct: null,
    connectedProviderAgents: agents,
    withdrawalsTotal: withdrawals.total,
    withdrawalsAiInstructed: withdrawals.ai,
    lastCycle,
    treasuryAddress: TREASURY,
    usdcMint: USDC_MINT,
  })
}

export async function writeGoalSnapshot(params?: {
  nowMs?: number
  cycleDay?: string
}): Promise<Record<string, unknown>> {
  const nowMs = params?.nowMs ?? Date.now()
  const cycleDay = params?.cycleDay || sastCycleDayKey(nowMs)
  const payload = await buildLiveGoalProof(nowMs)
  const doc = {
    ...payload,
    cycleDay,
    writtenAtMs: nowMs,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }
  await db().collection('goalSnapshots').doc(cycleDay).set(doc, { merge: true })
  await db().collection('goalSnapshots').doc('latest').set(doc, { merge: true })
  return doc
}

/** Auth callable — full Goal + proof dump for internal metrics. */
export const vault_goalProofs = functions
  .region('us-central1')
  .https.onCall(async (_data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const live = await buildLiveGoalProof()
    return { ok: true, ...live }
  })

/** Auth callable — force-write today's goalSnapshots/latest. */
export const vault_writeGoalSnapshot = functions
  .region('us-central1')
  .https.onCall(async (_data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const doc = await writeGoalSnapshot()
    return { ok: true, ...doc }
  })

/** Public unauthenticated JSON — aggregates only, no user data. */
export const public_vaultProofs = functions
  .region('us-central1')
  .https.onRequest(async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*')
    res.set('Access-Control-Allow-Methods', 'GET, OPTIONS')
    res.set('Cache-Control', 'public, max-age=60')
    if (req.method === 'OPTIONS') {
      res.status(204).send('')
      return
    }
    try {
      // Prefer latest snapshot for speed; refresh live if missing.
      const latest = await db().collection('goalSnapshots').doc('latest').get()
      if (latest.exists) {
        const data = latest.data() || {}
        // Strip Firestore Timestamp
        const { updatedAt: _u, ...rest } = data
        res.status(200).json({ ok: true, source: 'snapshot', ...rest })
        return
      }
      const live = await buildLiveGoalProof()
      res.status(200).json({ ok: true, source: 'live', ...live })
    } catch (err) {
      functions.logger.error('public_vaultProofs', err)
      res.status(500).json({ ok: false, error: 'Failed to load proofs' })
    }
  })

/** Daily snapshot after morning settle window. */
export const vault_writeGoalSnapshotDaily = functions
  .region('us-central1')
  .pubsub.schedule('40 9 * * *')
  .timeZone('Africa/Johannesburg')
  .onRun(async () => {
    const out = await writeGoalSnapshot()
    functions.logger.info('[vault_writeGoalSnapshotDaily]', {
      cycleDay: out.cycleDay,
      reconciled: out.reconciled,
    })
    return null
  })
