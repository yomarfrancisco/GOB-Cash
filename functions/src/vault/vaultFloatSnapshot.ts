/**
 * 15-minute vault float snapshots for rate-panel U(t).
 * Spec: docs/vault-model-data-spec.md §A.2
 */
import * as functions from 'firebase-functions'
import * as admin from 'firebase-admin'
import { bucketsFromPosition } from './capitalLedger'
import { sastCycleDayKey } from './capitalOps'
import { buildLiveOpportunity } from './capitalOpportunityStore'
import { liveCycleReturnPct } from './capitalOpportunity'
import { FALLBACK_USD_ZAR } from './capitalDeskBridge'

function db() {
  return admin.firestore()
}

const COL = 'vaultFloatSnapshots'

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6
}

function sastHhmm(atMs: number): string {
  const shifted = new Date(atMs + 2 * 3600_000)
  const hh = String(shifted.getUTCHours()).padStart(2, '0')
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0')
  return `${hh}${mm}`
}

async function sumVaultBook(): Promise<{
  idleUsdc: number
  offeredUsdc: number
  usedUsdc: number
}> {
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
    functions.logger.warn('[vaultFloat] book scan failed; offer fallback', err)
    const offers = await db().collection('vaultCapitalOffers').limit(500).get()
    for (const d of offers.docs) {
      const st = String(d.data()?.status || '')
      const amt = Math.max(0, Number(d.data()?.amountUsdc) || Number(d.data()?.committedUsdc) || 0)
      if (st === 'open') offeredUsdc += amt
      else if (st === 'committed') usedUsdc += amt
    }
  }
  return {
    idleUsdc: round6(idleUsdc),
    offeredUsdc: round6(offeredUsdc),
    usedUsdc: round6(usedUsdc),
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

async function readUsdZar(): Promise<number | null> {
  try {
    const hourly = await db()
      .collection('fxHourlyMznZar')
      .orderBy('providerUpdatedAt', 'desc')
      .limit(1)
      .get()
    const v = Number(hourly.docs[0]?.data()?.usdZar)
    if (Number.isFinite(v) && v > 0) return v
  } catch {
    /* ignore */
  }
  return FALLBACK_USD_ZAR
}

async function readTreasuryUsdc(): Promise<number | null> {
  try {
    const { readTreasuryUsdcOnChain } = await import('./goalProofsOps')
    return await readTreasuryUsdcOnChain()
  } catch {
    return null
  }
}

export type VaultFloatSnapshot = {
  atMs: number
  cycleDay: string
  corridor: string
  idleUsdc: number
  offeredUsdc: number
  usedUsdc: number
  suppliedUsdc: number
  openOfferUsdc: number
  demandUsdc: number
  filledUsdc: number
  fillUtilizationPct: number
  vaultInUsePct: number
  treasuryUsdcOnChain: number | null
  zarReserve: number
  mznReserve: number
  cycleReturnPct: number
  usdZar: number | null
  source: 'cron' | 'manual'
}

export async function captureVaultFloatSnapshot(
  source: 'cron' | 'manual' = 'cron'
): Promise<VaultFloatSnapshot> {
  const atMs = Date.now()
  const cycleDay = sastCycleDayKey(atMs)
  const [book, opportunity, reserves, usdZar, treasuryUsdcOnChain] = await Promise.all([
    sumVaultBook(),
    buildLiveOpportunity(),
    readReserves(),
    readUsdZar(),
    readTreasuryUsdc(),
  ])

  const suppliedUsdc = round6(book.idleUsdc + book.offeredUsdc + book.usedUsdc)
  const vaultInUsePct =
    suppliedUsdc > 0.005
      ? Math.round((book.usedUsdc / suppliedUsdc) * 1000) / 10
      : 0

  const snap: VaultFloatSnapshot = {
    atMs,
    cycleDay,
    corridor: 'MZN_ZAR',
    idleUsdc: book.idleUsdc,
    offeredUsdc: book.offeredUsdc,
    usedUsdc: book.usedUsdc,
    suppliedUsdc,
    openOfferUsdc: round6(Number(opportunity.openOfferUsdc) || book.offeredUsdc),
    demandUsdc: round6(Number(opportunity.demandUsdc) || 0),
    filledUsdc: round6(Number(opportunity.filledUsdc) || 0),
    fillUtilizationPct: Number(opportunity.utilizationPct) || 0,
    vaultInUsePct,
    treasuryUsdcOnChain,
    zarReserve: reserves.zar,
    mznReserve: reserves.mzn,
    cycleReturnPct: Number(opportunity.cycleReturnPct) || liveCycleReturnPct(atMs),
    usdZar,
    source,
  }

  const docId = `${cycleDay}_${sastHhmm(atMs)}`
  const payload = {
    ...snap,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }
  await Promise.all([
    db().collection(COL).doc(docId).set(payload, { merge: true }),
    db().collection(COL).doc('latest').set(payload, { merge: true }),
  ])
  return snap
}

/** Last N float samples newest-first (excludes `latest` sentinel). */
export async function loadRecentFloatSnapshots(limit = 96): Promise<VaultFloatSnapshot[]> {
  const snap = await db()
    .collection(COL)
    .orderBy('atMs', 'desc')
    .limit(Math.min(200, Math.max(1, limit) + 5))
    .get()
  const out: VaultFloatSnapshot[] = []
  for (const d of snap.docs) {
    if (d.id === 'latest') continue
    const x = d.data()
    out.push({
      atMs: Number(x.atMs) || 0,
      cycleDay: String(x.cycleDay || ''),
      corridor: String(x.corridor || 'MZN_ZAR'),
      idleUsdc: Number(x.idleUsdc) || 0,
      offeredUsdc: Number(x.offeredUsdc) || 0,
      usedUsdc: Number(x.usedUsdc) || 0,
      suppliedUsdc: Number(x.suppliedUsdc) || 0,
      openOfferUsdc: Number(x.openOfferUsdc) || 0,
      demandUsdc: Number(x.demandUsdc) || 0,
      filledUsdc: Number(x.filledUsdc) || 0,
      fillUtilizationPct: Number(x.fillUtilizationPct) || 0,
      vaultInUsePct: Number(x.vaultInUsePct) || 0,
      treasuryUsdcOnChain:
        x.treasuryUsdcOnChain == null ? null : Number(x.treasuryUsdcOnChain),
      zarReserve: Number(x.zarReserve) || 0,
      mznReserve: Number(x.mznReserve) || 0,
      cycleReturnPct: Number(x.cycleReturnPct) || 0,
      usdZar: x.usdZar == null ? null : Number(x.usdZar),
      source: x.source === 'manual' ? 'manual' : 'cron',
    })
    if (out.length >= limit) break
  }
  return out
}

export async function loadLatestFloatSnapshot(): Promise<VaultFloatSnapshot | null> {
  const doc = await db().collection(COL).doc('latest').get()
  if (!doc.exists) return null
  const x = doc.data() || {}
  return {
    atMs: Number(x.atMs) || 0,
    cycleDay: String(x.cycleDay || ''),
    corridor: String(x.corridor || 'MZN_ZAR'),
    idleUsdc: Number(x.idleUsdc) || 0,
    offeredUsdc: Number(x.offeredUsdc) || 0,
    usedUsdc: Number(x.usedUsdc) || 0,
    suppliedUsdc: Number(x.suppliedUsdc) || 0,
    openOfferUsdc: Number(x.openOfferUsdc) || 0,
    demandUsdc: Number(x.demandUsdc) || 0,
    filledUsdc: Number(x.filledUsdc) || 0,
    fillUtilizationPct: Number(x.fillUtilizationPct) || 0,
    vaultInUsePct: Number(x.vaultInUsePct) || 0,
    treasuryUsdcOnChain:
      x.treasuryUsdcOnChain == null ? null : Number(x.treasuryUsdcOnChain),
    zarReserve: Number(x.zarReserve) || 0,
    mznReserve: Number(x.mznReserve) || 0,
    cycleReturnPct: Number(x.cycleReturnPct) || 0,
    usdZar: x.usdZar == null ? null : Number(x.usdZar),
    source: x.source === 'manual' ? 'manual' : 'cron',
  }
}

export const vault_writeFloatSnapshot = functions
  .region('us-central1')
  .pubsub.schedule('every 15 minutes')
  .onRun(async () => {
    const snap = await captureVaultFloatSnapshot('cron')
    functions.logger.info('[vaultFloat] wrote', {
      atMs: snap.atMs,
      vaultInUsePct: snap.vaultInUsePct,
      suppliedUsdc: snap.suppliedUsdc,
    })
    return null
  })
