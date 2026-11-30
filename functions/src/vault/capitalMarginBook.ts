/**
 * Phase D — load reserve_instant spreads for a vault cycle window and book marginUsdc.
 */
import * as admin from 'firebase-admin'
import * as functions from 'firebase-functions'
import { FX_HOURLY_COLLECTION } from '../fx/mznZarRepricingRisk'
import { FALLBACK_USD_ZAR } from './capitalDeskBridge'
import { sumCorridorMarginUsdc } from './capitalMargin'

function db() {
  return admin.firestore()
}

const FALLBACK_USD_MZN = 64

async function readUsdMzn(): Promise<number> {
  try {
    const hourly = await db()
      .collection(FX_HOURLY_COLLECTION)
      .orderBy('providerUpdatedAt', 'desc')
      .limit(1)
      .get()
    const v = Number(hourly.docs[0]?.data()?.usdMzn)
    if (Number.isFinite(v) && v > 0) return v
  } catch (err) {
    functions.logger.warn('[capitalMargin] usdMzn read failed', err)
  }
  return FALLBACK_USD_MZN
}

/** Cycle D commits ~15:00 SAST D → settle ~09:xx SAST D+1. */
export function cycleMarginWindowMs(cycleDay: string): { fromMs: number; toMs: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cycleDay)
  if (!m) {
    const now = Date.now()
    return { fromMs: now - 24 * 3600_000, toMs: now }
  }
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  // 15:00 SAST = 13:00 UTC
  const fromMs = Date.UTC(y, mo - 1, d, 13, 0, 0)
  // End of next-day morning drain window 09:30 SAST = 07:30 UTC next calendar day
  const toMs = Date.UTC(y, mo - 1, d + 1, 7, 30, 0)
  return { fromMs, toMs }
}

export async function loadReserveInstantTxs(fromMs: number, toMs: number) {
  // Prefer settledAt range; fall back to createdAt if needed.
  let snap: FirebaseFirestore.QuerySnapshot
  try {
    snap = await db()
      .collection('transactions')
      .where('settlementPath', '==', 'reserve_instant')
      .where('settledAt', '>=', admin.firestore.Timestamp.fromMillis(fromMs))
      .where('settledAt', '<=', admin.firestore.Timestamp.fromMillis(toMs))
      .limit(500)
      .get()
  } catch (err) {
    functions.logger.warn('[capitalMargin] settledAt query failed; trying createdAt', err)
    snap = await db()
      .collection('transactions')
      .where('settlementPath', '==', 'reserve_instant')
      .where('createdAt', '>=', admin.firestore.Timestamp.fromMillis(fromMs))
      .where('createdAt', '<=', admin.firestore.Timestamp.fromMillis(toMs))
      .limit(500)
      .get()
  }
  return snap.docs.map((d) => d.data())
}

export async function bookCorridorMarginForCycle(params: {
  cycleDay: string
  nowMs?: number
}): Promise<{
  cycleDay: string
  spreadMzn: number
  marginUsdc: number
  txCount: number
  usdMzn: number
  fromMs: number
  toMs: number
  source: 'corridor_spread'
}> {
  const nowMs = params.nowMs ?? Date.now()
  const window = cycleMarginWindowMs(params.cycleDay)
  const toMs = Math.min(window.toMs, nowMs)
  const txs = await loadReserveInstantTxs(window.fromMs, toMs)
  const usdMzn = await readUsdMzn()
  const summed = sumCorridorMarginUsdc({ txs, usdMzn })

  await db()
    .collection('vaultCycles')
    .doc(params.cycleDay)
    .set(
      {
        marginUsdc: summed.marginUsdc,
        corridorSpreadMzn: summed.spreadMzn,
        corridorMarginTxCount: summed.txCount,
        corridorMarginUsdMzn: usdMzn,
        corridorMarginFromMs: window.fromMs,
        corridorMarginToMs: toMs,
        marginSource: summed.marginUsdc > 0 ? 'corridor_spread' : 'pending',
        marginBookedAtMs: nowMs,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )

  return {
    cycleDay: params.cycleDay,
    ...summed,
    usdMzn,
    fromMs: window.fromMs,
    toMs,
    source: 'corridor_spread',
  }
}

/** Kept for typing consumers that still import FALLBACK_USD_ZAR via this module. */
export { FALLBACK_USD_ZAR }
