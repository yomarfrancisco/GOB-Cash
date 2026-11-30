/**
 * Persist / load Phase C opportunity snapshots for MCP + metrics.
 */
import * as admin from 'firebase-admin'
import {
  buildOpportunitySnapshot,
  liveCycleReturnPct,
  opportunityFeedPayload,
  type OpportunitySnapshot,
} from './capitalOpportunity'

function db() {
  return admin.firestore()
}

function sastCycleDayKey(atMs: number = Date.now()): string {
  const sast = new Date(atMs + 2 * 3600_000)
  const y = sast.getUTCFullYear()
  const m = String(sast.getUTCMonth() + 1).padStart(2, '0')
  const d = String(sast.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function currentRef() {
  return db().collection('vaultOpportunity').doc('current')
}

function snapshotRef(cycleDay: string) {
  return db().collection('vaultRateSnapshots').doc(cycleDay)
}

function offersCol() {
  return db().collection('vaultCapitalOffers')
}

async function sumOpenOfferUsdc(): Promise<number> {
  const snap = await offersCol().where('status', '==', 'open').get()
  let total = 0
  for (const docSnap of snap.docs) {
    total += Math.max(0, Number(docSnap.data()?.amountUsdc) || 0)
  }
  return Math.round(total * 1e6) / 1e6
}

export async function writeOpportunitySnapshot(
  snap: OpportunitySnapshot
): Promise<void> {
  const batch = db().batch()
  batch.set(
    currentRef(),
    { ...snap, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
    { merge: true }
  )
  batch.set(
    snapshotRef(snap.cycleDay),
    { ...snap, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
    { merge: true }
  )
  await batch.commit()
}

export async function recordCommitOpportunity(params: {
  cycleDay: string
  demandUsdc: number
  filledUsdc: number
  cycleReturnPct: number
  lockHours: number
  expectedMarginUsdc?: number | null
  shortfallZar?: number | null
  usdZar?: number | null
  nowMs?: number
}): Promise<OpportunitySnapshot> {
  const openOfferUsdc = await sumOpenOfferUsdc()
  const snap = buildOpportunitySnapshot({
    atMs: params.nowMs ?? Date.now(),
    cycleDay: params.cycleDay,
    demandUsdc: params.demandUsdc,
    filledUsdc: params.filledUsdc,
    openOfferUsdc,
    cycleReturnPct: params.cycleReturnPct,
    lockHours: params.lockHours,
    status: 'committed',
    expectedMarginUsdc: params.expectedMarginUsdc ?? null,
    shortfallZar: params.shortfallZar ?? null,
    usdZar: params.usdZar ?? null,
  })
  await writeOpportunitySnapshot(snap)
  return snap
}

export async function recordSettleOpportunity(params: {
  cycleDay: string
  filledUsdc: number
  cycleReturnPct: number
  lockHours?: number
  realizedMarginUsdc: number
  demandUsdc?: number
  shortfallZar?: number | null
  usdZar?: number | null
  nowMs?: number
}): Promise<OpportunitySnapshot> {
  const prior = await snapshotRef(params.cycleDay).get()
  const prev = prior.data() || {}
  const snap = buildOpportunitySnapshot({
    atMs: params.nowMs ?? Date.now(),
    cycleDay: params.cycleDay,
    demandUsdc: params.demandUsdc ?? (Number(prev.demandUsdc) || 0),
    filledUsdc: params.filledUsdc,
    openOfferUsdc: Number(prev.openOfferUsdc) || 0,
    cycleReturnPct: params.cycleReturnPct,
    lockHours: params.lockHours ?? (Number(prev.lockHours) || 18),
    status: 'settled',
    expectedMarginUsdc:
      prev.expectedMarginUsdc == null ? null : Number(prev.expectedMarginUsdc),
    realizedMarginUsdc: params.realizedMarginUsdc,
    shortfallZar:
      params.shortfallZar != null
        ? params.shortfallZar
        : prev.shortfallZar == null
          ? null
          : Number(prev.shortfallZar),
    usdZar:
      params.usdZar != null
        ? params.usdZar
        : prev.usdZar == null
          ? null
          : Number(prev.usdZar),
  })
  await writeOpportunitySnapshot(snap)
  return snap
}

/** Build a live pre-commit opportunity from open offers + today's cycle doc. */
export async function buildLiveOpportunity(
  nowMs: number = Date.now()
): Promise<OpportunitySnapshot> {
  const cycleDay = sastCycleDayKey(nowMs)
  const [openOfferUsdc, cycleSnap, currentSnap] = await Promise.all([
    sumOpenOfferUsdc(),
    db().collection('vaultCycles').doc(cycleDay).get(),
    currentRef().get(),
  ])
  const cycle = cycleSnap.data() || {}
  const current = currentSnap.data() || {}
  const statusRaw = String(cycle.status || '')
  const status: OpportunitySnapshot['status'] =
    statusRaw === 'committed' || statusRaw === 'settled'
      ? statusRaw
      : openOfferUsdc > 0
        ? 'open'
        : 'preopen'

  return buildOpportunitySnapshot({
    atMs: nowMs,
    cycleDay,
    demandUsdc: Number(cycle.demandUsdc) || Number(current.demandUsdc) || 0,
    filledUsdc: Number(cycle.filledUsdc) || 0,
    openOfferUsdc,
    cycleReturnPct:
      Number(cycle.cycleReturnPct) || liveCycleReturnPct(nowMs),
    lockHours: Number(cycle.lockHours) || Number(current.lockHours) || 18,
    status,
    expectedMarginUsdc:
      cycle.expectedMarginUsdc != null
        ? Number(cycle.expectedMarginUsdc)
        : current.expectedMarginUsdc != null
          ? Number(current.expectedMarginUsdc)
          : null,
    realizedMarginUsdc:
      cycle.marginUsdc != null && status === 'settled'
        ? Number(cycle.marginUsdc)
        : null,
    shortfallZar:
      cycle.shortfallZar != null
        ? Number(cycle.shortfallZar)
        : current.shortfallZar != null
          ? Number(current.shortfallZar)
          : null,
    usdZar:
      cycle.usdZarUsed != null
        ? Number(cycle.usdZarUsed)
        : current.usdZar != null
          ? Number(current.usdZar)
          : null,
  })
}

export async function loadOpportunityHistory(limit = 14): Promise<OpportunitySnapshot[]> {
  const snap = await db()
    .collection('vaultRateSnapshots')
    .orderBy('atMs', 'desc')
    .limit(limit)
    .get()
  return snap.docs.map((d) => {
    const x = d.data()
    return buildOpportunitySnapshot({
      atMs: Number(x.atMs) || Date.now(),
      cycleDay: String(x.cycleDay || d.id),
      demandUsdc: Number(x.demandUsdc) || 0,
      filledUsdc: Number(x.filledUsdc) || 0,
      openOfferUsdc: Number(x.openOfferUsdc) || 0,
      cycleReturnPct: Number(x.cycleReturnPct) || 6,
      lockHours: Number(x.lockHours) || 18,
      status: (String(x.status || 'preopen') as OpportunitySnapshot['status']) || 'preopen',
      expectedMarginUsdc: x.expectedMarginUsdc == null ? null : Number(x.expectedMarginUsdc),
      realizedMarginUsdc: x.realizedMarginUsdc == null ? null : Number(x.realizedMarginUsdc),
      shortfallZar: x.shortfallZar == null ? null : Number(x.shortfallZar),
      usdZar: x.usdZar == null ? null : Number(x.usdZar),
    })
  })
}

export async function getOpportunityFeed(mandate: unknown) {
  const current = await buildLiveOpportunity()
  // Refresh current doc so metrics/MCP stay warm without waiting for cron.
  await writeOpportunitySnapshot(current)
  const history = await loadOpportunityHistory(14)
  return opportunityFeedPayload(current, history, mandate)
}
