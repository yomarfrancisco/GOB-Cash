/**
 * Same-day vault float: draw supplier USDC to extend per-user liquid ZAR
 * beyond the desk ceiling (R100k), only before 15:00 SAST.
 */
import * as admin from 'firebase-admin'
import * as functions from 'firebase-functions'
import { capitalCommitCycle, sastCycleDayKey } from './capitalOps'
import {
  DESK_FLOAT_CEILING_ZAR,
  isBeforeVaultSameDayCutoff,
} from './vaultFloatPolicy'
import { FALLBACK_USD_ZAR } from './capitalDeskBridge'
import {
  FX_HOURLY_COLLECTION,
  FX_RISK_SNAPSHOT_COLLECTION,
  FX_RISK_SNAPSHOT_ID,
} from '../fx/mznZarRepricingRisk'

function db() {
  return admin.firestore()
}

function roundUsdc(n: number): number {
  return Math.round(Math.max(0, n) * 1e6) / 1e6
}

function roundZar(n: number): number {
  return Math.round(Math.max(0, n) * 100) / 100
}

async function readUsdZar(): Promise<number> {
  try {
    const snap = await db().collection(FX_RISK_SNAPSHOT_COLLECTION).doc(FX_RISK_SNAPSHOT_ID).get()
    const fromRisk = Number(snap.data()?.usdZar)
    if (Number.isFinite(fromRisk) && fromRisk > 0) return fromRisk
  } catch (err) {
    functions.logger.warn('[vaultSameDay] risk usdZar failed', err)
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
    functions.logger.warn('[vaultSameDay] hourly usdZar failed', err)
  }
  return FALLBACK_USD_ZAR
}

/**
 * Commit vault open offers (FIFO) to fund ZAR above the desk per-user ceiling.
 * Returns how much extra ZAR capacity was backed by vault USDC.
 */
export async function drawVaultSameDayForZar(params: {
  zarNeeded: number
  beneficiaryUid: string
  nowMs?: number
}): Promise<{
  zarFunded: number
  usdcDrawn: number
  cycleDay: string | null
  skipped?: string
}> {
  const nowMs = params.nowMs ?? Date.now()
  const zarNeeded = roundZar(params.zarNeeded)
  if (!(zarNeeded > 0.005)) {
    return { zarFunded: 0, usdcDrawn: 0, cycleDay: null, skipped: 'none' }
  }
  if (!isBeforeVaultSameDayCutoff(nowMs)) {
    return { zarFunded: 0, usdcDrawn: 0, cycleDay: null, skipped: 'after_cutoff' }
  }

  const usdZar = await readUsdZar()
  if (!(usdZar > 0)) {
    return { zarFunded: 0, usdcDrawn: 0, cycleDay: null, skipped: 'no_fx' }
  }

  const usdcNeeded = roundUsdc(zarNeeded / usdZar)
  if (!(usdcNeeded > 0)) {
    return { zarFunded: 0, usdcDrawn: 0, cycleDay: null, skipped: 'dust_usdc' }
  }

  const cycleDay = sastCycleDayKey(nowMs)
  let filledUsdc = 0
  try {
    const committed = await capitalCommitCycle({
      demandUsdc: usdcNeeded,
      cycleDay,
      nowMs,
    })
    filledUsdc = roundUsdc(committed.filledUsdc)
  } catch (err) {
    functions.logger.warn('[vaultSameDay] commit failed', {
      beneficiaryUid: params.beneficiaryUid,
      usdcNeeded,
      error: err instanceof Error ? err.message : String(err),
    })
    return { zarFunded: 0, usdcDrawn: 0, cycleDay, skipped: 'commit_failed' }
  }

  if (!(filledUsdc > 0)) {
    return { zarFunded: 0, usdcDrawn: 0, cycleDay, skipped: 'no_vault_float' }
  }

  const zarFunded = roundZar(Math.min(zarNeeded, filledUsdc * usdZar))

  await db()
    .collection('vaultCycles')
    .doc(cycleDay)
    .set(
      {
        sameDayDraws: admin.firestore.FieldValue.arrayUnion({
          atMs: nowMs,
          beneficiaryUid: params.beneficiaryUid,
          zarFunded,
          usdcDrawn: filledUsdc,
          usdZar,
          deskFloatCeilingZar: DESK_FLOAT_CEILING_ZAR,
        }),
        sameDayUsdcDrawn: admin.firestore.FieldValue.increment(filledUsdc),
        sameDayZarFunded: admin.firestore.FieldValue.increment(zarFunded),
        deskFloatCeilingZar: DESK_FLOAT_CEILING_ZAR,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )

  functions.logger.info('[vaultSameDay] drew vault float', {
    beneficiaryUid: params.beneficiaryUid,
    cycleDay,
    zarNeeded,
    zarFunded,
    usdcDrawn: filledUsdc,
    usdZar,
  })

  return { zarFunded, usdcDrawn: filledUsdc, cycleDay }
}
