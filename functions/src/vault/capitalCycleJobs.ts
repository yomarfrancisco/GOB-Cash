/**
 * Phase B cycle jobs:
 * - 15:00 SAST: commit open vault offers against desk ZAR shortfall (as USDC demand)
 * - 09:05 SAST: settle yesterday's cycle using recorded margin or filled×return floor
 */
import * as functions from 'firebase-functions'
import * as admin from 'firebase-admin'
import { refreshNextOpenBookings } from '../treasury/nextOpenBooking'
import {
  FX_HOURLY_COLLECTION,
  FX_RISK_SNAPSHOT_COLLECTION,
  FX_RISK_SNAPSHOT_ID,
} from '../fx/mznZarRepricingRisk'
import {
  FALLBACK_USD_ZAR,
  cycleDayToSettleAt,
  demandUsdcFromDeskPlan,
  resolveCycleMarginUsdc,
} from './capitalDeskBridge'
import {
  capitalCommitCycle,
  capitalSettleCycle,
  sastCycleDayKey,
} from './capitalOps'
import {
  recordCommitOpportunity,
  recordSettleOpportunity,
} from './capitalOpportunityStore'

function db() {
  return admin.firestore()
}

async function readUsdZar(): Promise<number> {
  try {
    const snap = await db().collection(FX_RISK_SNAPSHOT_COLLECTION).doc(FX_RISK_SNAPSHOT_ID).get()
    const fromRisk = Number(snap.data()?.usdZar)
    if (Number.isFinite(fromRisk) && fromRisk > 0) return fromRisk
  } catch (err) {
    functions.logger.warn('[capitalCycle] risk snapshot usdZar failed', err)
  }
  try {
    const hourly = await db()
      .collection(FX_HOURLY_COLLECTION)
      .orderBy('providerUpdatedAt', 'desc')
      .limit(1)
      .get()
    const fromHourly = Number(hourly.docs[0]?.data()?.usdZar)
    if (Number.isFinite(fromHourly) && fromHourly > 0) return fromHourly
  } catch (err) {
    functions.logger.warn('[capitalCycle] hourly usdZar failed', err)
  }
  return FALLBACK_USD_ZAR
}

export async function runCapitalCommitFromDesk(params?: {
  nowMs?: number
  cycleReturnPct?: number
  lockHours?: number
}): Promise<Record<string, unknown>> {
  const nowMs = params?.nowMs ?? Date.now()
  const cycleDay = sastCycleDayKey(nowMs)
  const cycleRef = db().collection('vaultCycles').doc(cycleDay)
  const existing = await cycleRef.get()
  if (existing.exists && String(existing.data()?.status) === 'committed') {
    return {
      ok: true,
      skipped: 'already_committed',
      cycleDay,
      filledUsdc: Number(existing.data()?.filledUsdc) || 0,
    }
  }
  if (existing.exists && String(existing.data()?.status) === 'settled') {
    return { ok: true, skipped: 'already_settled', cycleDay }
  }

  const plan = await refreshNextOpenBookings({ nowMs })
  const usdZar = await readUsdZar()
  const demand = demandUsdcFromDeskPlan(
    plan.bookings.map((b) => ({ wantZar: b.wantZar, bookedZar: b.bookedZar })),
    usdZar
  )
  const cycleReturnPct = params?.cycleReturnPct ?? 6
  const lockHours = params?.lockHours ?? 18

  const result = await capitalCommitCycle({
    demandUsdc: demand.demandUsdc,
    cycleReturnPct,
    lockHours,
    cycleDay,
    nowMs,
  })

  const expectedMarginUsdc = resolveCycleMarginUsdc({
    filledUsdc: result.filledUsdc,
    cycleReturnPct,
  }).marginUsdc

  await cycleRef.set(
    {
      shortfallZar: demand.shortfallZar,
      demandUsdc: demand.demandUsdc,
      usdZarUsed: demand.usdZar,
      expectedMarginUsdc,
      deskOpenAtMs: plan.openAtMs,
      deskDayKey: plan.dayKey,
      source: 'desk_shortfall',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  )

  await recordCommitOpportunity({
    cycleDay,
    demandUsdc: demand.demandUsdc,
    filledUsdc: result.filledUsdc,
    cycleReturnPct,
    lockHours,
    expectedMarginUsdc,
    shortfallZar: demand.shortfallZar,
    usdZar: demand.usdZar,
    nowMs,
  })

  functions.logger.info('[capitalCycle] commit', {
    cycleDay,
    ...demand,
    filledUsdc: result.filledUsdc,
    fills: result.fills.length,
  })

  return { ok: true, ...result, ...demand, expectedMarginUsdc }
}

export async function runCapitalSettleFromCycle(params?: {
  nowMs?: number
  cycleDay?: string
  marginUsdc?: number
  providerSharePct?: number
}): Promise<Record<string, unknown>> {
  const nowMs = params?.nowMs ?? Date.now()
  const cycleDay = params?.cycleDay || cycleDayToSettleAt(nowMs)
  const cycleRef = db().collection('vaultCycles').doc(cycleDay)
  const cycleSnap = await cycleRef.get()
  if (!cycleSnap.exists) {
    return { ok: true, skipped: 'no_cycle', cycleDay }
  }
  const cycle = cycleSnap.data() || {}
  if (String(cycle.status) === 'settled') {
    return { ok: true, skipped: 'already_settled', cycleDay }
  }
  if (String(cycle.status) !== 'committed' && !(Number(cycle.filledUsdc) > 0)) {
    return { ok: true, skipped: 'not_committed', cycleDay, status: cycle.status }
  }

  const filledUsdc = Number(cycle.filledUsdc) || 0
  const cycleReturnPct = Number(cycle.cycleReturnPct) || 6
  const resolved = resolveCycleMarginUsdc({
    marginUsdc: params?.marginUsdc != null ? params.marginUsdc : cycle.marginUsdc,
    filledUsdc,
    cycleReturnPct,
  })

  // If still no capital was filled, just mark settled empty.
  if (!(filledUsdc > 0)) {
    await cycleRef.set(
      {
        status: 'settled',
        marginUsdc: 0,
        settledAtMs: nowMs,
        marginSource: 'empty',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )
    return { ok: true, skipped: 'empty_fill', cycleDay }
  }

  const result = await capitalSettleCycle({
    cycleDay,
    marginUsdc: resolved.marginUsdc,
    providerSharePct: params?.providerSharePct ?? 0.5,
    nowMs,
  })

  await cycleRef.set(
    {
      marginSource: resolved.source,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  )

  await recordSettleOpportunity({
    cycleDay,
    filledUsdc: result.totalUsedUsdc || filledUsdc,
    cycleReturnPct,
    lockHours: Number(cycle.lockHours) || 18,
    realizedMarginUsdc: resolved.marginUsdc,
    demandUsdc: Number(cycle.demandUsdc) || 0,
    shortfallZar: cycle.shortfallZar == null ? null : Number(cycle.shortfallZar),
    usdZar: cycle.usdZarUsed == null ? null : Number(cycle.usdZarUsed),
    nowMs,
  })

  functions.logger.info('[capitalCycle] settle', {
    marginUsdc: resolved.marginUsdc,
    marginSource: resolved.source,
    ...result,
  })

  return {
    ok: true,
    marginUsdc: resolved.marginUsdc,
    marginSource: resolved.source,
    ...result,
  }
}

/** 15:00 SAST — lock offers into today's cycle from desk shortfall. */
export const vault_commitCapitalFromDesk = functions
  .region('us-central1')
  .pubsub.schedule('0 15 * * *')
  .timeZone('Africa/Johannesburg')
  .onRun(async () => {
    const out = await runCapitalCommitFromDesk()
    functions.logger.info('[vault_commitCapitalFromDesk]', out)
    return null
  })

/** 09:05 SAST — settle yesterday's cycle after liquidity open. */
export const vault_settleCapitalAtReturn = functions
  .region('us-central1')
  .pubsub.schedule('5 9 * * *')
  .timeZone('Africa/Johannesburg')
  .onRun(async () => {
    const out = await runCapitalSettleFromCycle()
    functions.logger.info('[vault_settleCapitalAtReturn]', out)
    return null
  })

/** Manual / smoke: commit from current desk plan. */
export const vault_runDeskCapitalCommit = functions
  .region('us-central1')
  .https.onCall(async (_data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    return runCapitalCommitFromDesk()
  })

/** Manual / smoke: settle return cycle (default: yesterday). */
export const vault_runDeskCapitalSettle = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    return runCapitalSettleFromCycle({
      cycleDay: data?.cycleDay ? String(data.cycleDay) : undefined,
      marginUsdc: data?.marginUsdc != null ? Number(data.marginUsdc) : undefined,
    })
  })
