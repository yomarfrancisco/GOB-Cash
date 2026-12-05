/**
 * Phase A capital ops — Firestore writers + cycle commit/settle over the pure ledger.
 * One corridor (MZN_ZAR). Desk float is not hooked yet; demand is passed explicitly
 * (admin/callable) so we can prove offer → commit → settle without waiting on reserves.
 */
import * as functions from 'firebase-functions'
import * as admin from 'firebase-admin'
import {
  CAPITAL_CORRIDOR,
  bucketsFromPosition,
  cancelOffer,
  commitOffered,
  fillOffersFifo,
  offerIdle,
  positionPatchFromBuckets,
  providerRewardFromMargin,
  requestRedemption,
  settleCycle,
  type CapitalOffer,
  type CycleFillContext,
} from './capitalLedger'
import {
  DESK_FLOAT_CEILING_ZAR,
  VAULT_PROVIDER_SHARE_PCT,
  providerPoolFromVaultMargin,
  vaultAttributableMarginUsdc,
} from './vaultFloatPolicy'

function db() {
  return admin.firestore()
}

function positionRef(uid: string) {
  return db().collection('users').doc(uid).collection('vault').doc('position')
}

function agentRef(uid: string) {
  return db().collection('users').doc(uid).collection('vault').doc('agent')
}

function offersCol() {
  return db().collection('vaultCapitalOffers')
}

function eventsCol(uid: string) {
  return db().collection('users').doc(uid).collection('vaultEvents')
}

function cycleRef(cycleDay: string) {
  return db().collection('vaultCycles').doc(cycleDay)
}

function roundUsdc(n: number): number {
  return Math.round(Math.max(0, n) * 1e6) / 1e6
}

/** SAST calendar day YYYY-MM-DD for a UTC millis instant. */
export function sastCycleDayKey(atMs: number = Date.now()): string {
  const sast = new Date(atMs + 2 * 3600_000)
  const y = sast.getUTCFullYear()
  const m = String(sast.getUTCMonth() + 1).padStart(2, '0')
  const d = String(sast.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

async function appendEvent(
  uid: string,
  kind: string,
  amountUsdc: number,
  meta: Record<string, unknown> = {}
) {
  const atMs = Date.now()
  await eventsCol(uid).doc().set({
    kind,
    amountUsdc: roundUsdc(amountUsdc),
    atMs,
    corridor: CAPITAL_CORRIDOR,
    ...meta,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  })
}

function asOffer(id: string, data: FirebaseFirestore.DocumentData): CapitalOffer {
  return {
    id,
    uid: String(data.uid || ''),
    amountUsdc: roundUsdc(Number(data.amountUsdc) || 0),
    offeredAtMs: Number(data.offeredAtMs) || 0,
    corridor: String(data.corridor || CAPITAL_CORRIDOR),
    minReturnPct: Number(data.minReturnPct) || 0,
    maxCommitmentHours: Number(data.maxCommitmentHours) || 48,
    status: (String(data.status || 'open') as CapitalOffer['status']) || 'open',
  }
}

/**
 * Part 27 Stage 1 — Deposit = commit.
 * After a Phantom (or agent) on-chain credit lands as idle, immediately enqueue
 * it in the FIFO offer book so it can be filled next cycle without a separate
 * "commit" tap. Uses a permissive allocation cap so human deposits are not
 * blocked by an unset agent mandate.
 */
export async function capitalAutoCommitDeposit(params: {
  uid: string
  amountUsdc: number
  source: 'phantom_deposit' | 'agent_deposit'
}): Promise<{ offerId: string; amountUsdc: number } | null> {
  const amount = roundUsdc(params.amountUsdc)
  if (!(amount > 0)) return null

  let minReturnPct = 0
  let maxCommitmentHours = 48
  try {
    const agentSnap = await agentRef(params.uid).get()
    const m = (agentSnap.data()?.mandate || {}) as Record<string, unknown>
    if (Number(m.minReturnPct) > 0) minReturnPct = Number(m.minReturnPct)
    if (Number(m.maxCommitmentHours) > 0) maxCommitmentHours = Number(m.maxCommitmentHours)
  } catch {
    // Defaults are fine for manual providers.
  }

  try {
    // Stage 6 cycle intake cap (wallet already credited).
    const { assertCycleCap, loadVaultSafety } = await import('./vaultSafety')
    const safety = await loadVaultSafety()
    if (safety.depositsPaused) {
      functions.logger.warn('auto-commit skipped — deposits paused', {
        uid: params.uid,
        amount,
      })
      return null
    }
    await assertCycleCap({ additionalUsdc: amount, cfg: safety })

    await appendEvent(params.uid, 'deposit_confirmed', amount, { source: params.source })
    const result = await capitalOffer({
      uid: params.uid,
      amountUsdc: amount,
      mandate: {
        // Cap at least this deposit — Stage 1 does not gate human deposits on mandate max.
        maxAllocationUsdc: Math.max(amount, 1_000_000),
        corridors: [CAPITAL_CORRIDOR],
        minReturnPct,
        maxCommitmentHours,
      },
    })
    return result
  } catch (err) {
    functions.logger.warn('capitalAutoCommitDeposit failed; idle credit kept', {
      uid: params.uid,
      amount,
      source: params.source,
      err: err instanceof Error ? err.message : String(err),
    })
    return null
  }
}

/** Agent: move idle USDC into an open offer (FIFO queue). */
export async function capitalOffer(params: {
  uid: string
  amountUsdc: number
  mandate: {
    maxAllocationUsdc: number
    corridors: string[]
    minReturnPct: number
    maxCommitmentHours: number
  }
}): Promise<{ offerId: string; amountUsdc: number }> {
  const amount = roundUsdc(params.amountUsdc)
  if (!(amount > 0)) {
    throw new functions.https.HttpsError('invalid-argument', 'amountUsdc must be positive')
  }
  if (amount > params.mandate.maxAllocationUsdc) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      `Offer ${amount} USDC exceeds max allocation ${params.mandate.maxAllocationUsdc} USDC.`
    )
  }
  if (!params.mandate.corridors.includes(CAPITAL_CORRIDOR)) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      `Mandate corridors do not include ${CAPITAL_CORRIDOR}.`
    )
  }

  const offerId = db().collection('_').doc().id
  const now = Date.now()

  await db().runTransaction(async (tx) => {
    const posSnap = await tx.get(positionRef(params.uid))
    const buckets = bucketsFromPosition(posSnap.data() || {})
    // Cap by mandate against idle already offered + this amount (position is source of truth).
    if (buckets.offeredUsdc + amount > params.mandate.maxAllocationUsdc + 1e-9) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        `Open offers plus this amount exceed max allocation ${params.mandate.maxAllocationUsdc} USDC.`
      )
    }

    const result = offerIdle(buckets, amount)
    if (!result.ok) {
      throw new functions.https.HttpsError('failed-precondition', result.error)
    }

    tx.set(
      positionRef(params.uid),
      {
        ...positionPatchFromBuckets(result.buckets),
        notePhase: 'funded',
        updatedAtMs: now,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )
    tx.set(offersCol().doc(offerId), {
      uid: params.uid,
      amountUsdc: amount,
      offeredAtMs: now,
      corridor: CAPITAL_CORRIDOR,
      minReturnPct: params.mandate.minReturnPct,
      maxCommitmentHours: params.mandate.maxCommitmentHours,
      status: 'open',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    })
  })

  await appendEvent(params.uid, 'offer', amount, { offerId })
  await agentRef(params.uid).set(
    {
      lastActionText: `offered ${amount} USDC`,
      lastActionAtMs: now,
      updatedAtMs: now,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  )
  return { offerId, amountUsdc: amount }
}

/** Agent: cancel open offers (FIFO newest-first for partial cancel of amount). */
export async function capitalCancelOffer(params: {
  uid: string
  amountUsdc?: number
}): Promise<{ cancelledUsdc: number; offerIds: string[] }> {
  const openSnap = await offersCol()
    .where('uid', '==', params.uid)
    .where('status', '==', 'open')
    .get()
  const open = openSnap.docs
    .map((d) => asOffer(d.id, d.data()))
    .sort((a, b) => b.offeredAtMs - a.offeredAtMs)

  const want =
    params.amountUsdc == null
      ? open.reduce((s, o) => s + o.amountUsdc, 0)
      : roundUsdc(params.amountUsdc)
  if (!(want > 0)) {
    throw new functions.https.HttpsError('invalid-argument', 'Nothing to cancel')
  }

  let remaining = want
  const plan: Array<{ id: string; amount: number }> = []
  for (const o of open) {
    if (remaining <= 0) break
    const take = roundUsdc(Math.min(o.amountUsdc, remaining))
    plan.push({ id: o.id, amount: take })
    remaining = roundUsdc(remaining - take)
  }
  if (remaining > 1e-9) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      `Only ${roundUsdc(want - remaining)} USDC in open offers`
    )
  }

  const now = Date.now()
  const cancelledIds: string[] = []
  let cancelledUsdc = 0

  await db().runTransaction(async (tx) => {
    const posSnap = await tx.get(positionRef(params.uid))
    let buckets = bucketsFromPosition(posSnap.data() || {})
    for (const step of plan) {
      const offerSnap = await tx.get(offersCol().doc(step.id))
      if (!offerSnap.exists || String(offerSnap.data()?.status) !== 'open') {
        throw new functions.https.HttpsError('aborted', 'Offer changed; retry')
      }
      const offerAmt = roundUsdc(Number(offerSnap.data()?.amountUsdc) || 0)
      const result = cancelOffer(buckets, step.amount)
      if (!result.ok) {
        throw new functions.https.HttpsError('failed-precondition', result.error)
      }
      buckets = result.buckets
      cancelledUsdc = roundUsdc(cancelledUsdc + step.amount)
      cancelledIds.push(step.id)
      if (step.amount + 1e-9 >= offerAmt) {
        tx.set(
          offersCol().doc(step.id),
          {
            status: 'cancelled',
            cancelledAtMs: now,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        )
      } else {
        tx.set(
          offersCol().doc(step.id),
          {
            amountUsdc: roundUsdc(offerAmt - step.amount),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        )
      }
    }
    tx.set(
      positionRef(params.uid),
      {
        ...positionPatchFromBuckets(buckets),
        updatedAtMs: now,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )
  })

  await appendEvent(params.uid, 'cancel_offer', cancelledUsdc, { offerIds: cancelledIds })
  await agentRef(params.uid).set(
    {
      lastActionText: `cancelled offer ${cancelledUsdc} USDC`,
      lastActionAtMs: now,
      updatedAtMs: now,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  )
  return { cancelledUsdc, offerIds: cancelledIds }
}

/** Agent: redeem idle now; queue committed until settle. */
export async function capitalRequestRedemption(params: {
  uid: string
  amountUsdc: number
}): Promise<{ amountUsdc: number; mode: 'idle' | 'queued' }> {
  const amount = roundUsdc(params.amountUsdc)
  const now = Date.now()
  let mode: 'idle' | 'queued' = 'idle'

  await db().runTransaction(async (tx) => {
    const posSnap = await tx.get(positionRef(params.uid))
    const buckets = bucketsFromPosition(posSnap.data() || {})
    if (buckets.offeredUsdc > 1e-9) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'Cancel open offers before redeeming that capital.'
      )
    }
    const result = requestRedemption(buckets, amount)
    if (!result.ok) {
      throw new functions.https.HttpsError('failed-precondition', result.error)
    }
    mode = result.mode || 'idle'
    tx.set(
      positionRef(params.uid),
      {
        ...positionPatchFromBuckets(result.buckets),
        redemptionRequestedAtMs: mode === 'queued' ? now : posSnap.data()?.redemptionRequestedAtMs ?? null,
        updatedAtMs: now,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )
  })

  await appendEvent(params.uid, mode === 'idle' ? 'redemption_idle' : 'redemption_queued', amount)
  await agentRef(params.uid).set(
    {
      lastActionText:
        mode === 'idle'
          ? `redeemed ${amount} USDC (idle)`
          : `queued redemption ${amount} USDC`,
      lastActionAtMs: now,
      updatedAtMs: now,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  )
  return { amountUsdc: amount, mode }
}

/**
 * Commit open offers into the cycle (eligible + FIFO).
 * demandUsdc defaults to "fill everything eligible" when omitted / <= 0.
 */
export async function capitalCommitCycle(params: {
  demandUsdc?: number
  cycleReturnPct?: number
  lockHours?: number
  cycleDay?: string
  nowMs?: number
}): Promise<{
  cycleDay: string
  filledUsdc: number
  fills: Array<{ offerId: string; uid: string; fillUsdc: number }>
}> {
  const now = params.nowMs ?? Date.now()
  const cycleDay = params.cycleDay || sastCycleDayKey(now)
  const cycleReturnPct = params.cycleReturnPct ?? 1
  const lockHours = params.lockHours ?? 24

  const openSnap = await offersCol().where('status', '==', 'open').get()
  const offers = openSnap.docs.map((d) => asOffer(d.id, d.data()))
  const demandUsdc =
    params.demandUsdc != null && params.demandUsdc > 0
      ? roundUsdc(params.demandUsdc)
      : roundUsdc(offers.reduce((s, o) => s + o.amountUsdc, 0))

  const cycle: CycleFillContext = {
    corridor: CAPITAL_CORRIDOR,
    cycleReturnPct,
    lockHours,
    demandUsdc,
  }
  const fills = fillOffersFifo(offers, cycle)
  const byUid = new Map<string, Array<{ offerId: string; fillUsdc: number; offerAmt: number }>>()
  for (const f of fills) {
    const list = byUid.get(f.offer.uid) || []
    list.push({ offerId: f.offer.id, fillUsdc: f.fillUsdc, offerAmt: f.offer.amountUsdc })
    byUid.set(f.offer.uid, list)
  }

  const outFills: Array<{ offerId: string; uid: string; fillUsdc: number }> = []
  let filledUsdc = 0

  for (const [uid, list] of byUid) {
    await db().runTransaction(async (tx) => {
      const posSnap = await tx.get(positionRef(uid))
      let buckets = bucketsFromPosition(posSnap.data() || {})
      for (const step of list) {
        const offerSnap = await tx.get(offersCol().doc(step.offerId))
        if (!offerSnap.exists || String(offerSnap.data()?.status) !== 'open') {
          throw new functions.https.HttpsError('aborted', 'Offer changed; retry commit')
        }
        const result = commitOffered(buckets, step.fillUsdc)
        if (!result.ok) {
          throw new functions.https.HttpsError('failed-precondition', result.error)
        }
        buckets = result.buckets
        filledUsdc = roundUsdc(filledUsdc + step.fillUsdc)
        outFills.push({ offerId: step.offerId, uid, fillUsdc: step.fillUsdc })

        if (step.fillUsdc + 1e-9 >= step.offerAmt) {
          tx.set(
            offersCol().doc(step.offerId),
            {
              status: 'committed',
              cycleDay,
              committedAtMs: now,
              committedUsdc: step.fillUsdc,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          )
        } else {
          // Partial fill: shrink the open offer; write a committed slice doc.
          const residual = roundUsdc(step.offerAmt - step.fillUsdc)
          tx.set(
            offersCol().doc(step.offerId),
            {
              amountUsdc: residual,
              status: 'open',
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          )
          const sliceId = `${step.offerId}_c_${cycleDay}`
          tx.set(offersCol().doc(sliceId), {
            uid,
            amountUsdc: step.fillUsdc,
            offeredAtMs: Number(offerSnap.data()?.offeredAtMs) || now,
            corridor: CAPITAL_CORRIDOR,
            minReturnPct: Number(offerSnap.data()?.minReturnPct) || 0,
            maxCommitmentHours: Number(offerSnap.data()?.maxCommitmentHours) || 48,
            status: 'committed',
            cycleDay,
            committedAtMs: now,
            committedUsdc: step.fillUsdc,
            parentOfferId: step.offerId,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          })
        }
      }
      tx.set(
        positionRef(uid),
        {
          ...positionPatchFromBuckets(buckets),
          notePhase: 'funded',
          capitalCycleDay: cycleDay,
          updatedAtMs: now,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
    })
    for (const step of list) {
      await appendEvent(uid, 'commit', step.fillUsdc, { offerId: step.offerId, cycleDay })
    }
  }

  await cycleRef(cycleDay).set(
    {
      corridor: CAPITAL_CORRIDOR,
      demandUsdc,
      filledUsdc,
      cycleReturnPct,
      lockHours,
      committedAtMs: now,
      status: 'committed',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  )

  return { cycleDay, filledUsdc, fills: outFills }
}

/**
 * Settle a cycle: pay provider rewards from *vault-attributable* margin only,
 * release queued redemptions, return remaining used to idle.
 * Desk / floatless margin stays with PAGA.
 */
export async function capitalSettleCycle(params: {
  cycleDay: string
  /** Realized margin after costs for the cycle (USDC) — desk + vault combined. */
  marginUsdc: number
  /** Cycle return % — caps vault-attributable margin at used × return% until legs tagged. */
  cycleReturnPct?: number
  providerSharePct?: number
  nowMs?: number
}): Promise<{
  cycleDay: string
  totalUsedUsdc: number
  marginTotalUsdc: number
  marginVaultUsdc: number
  marginDeskUsdc: number
  providerPoolUsdc: number
  settledUids: string[]
}> {
  const now = params.nowMs ?? Date.now()
  const cycleDay = params.cycleDay
  const cycleSnap = await cycleRef(cycleDay).get()
  const cycleReturnPct =
    params.cycleReturnPct != null && Number.isFinite(params.cycleReturnPct)
      ? Math.max(0, Number(params.cycleReturnPct))
      : Math.max(0, Number(cycleSnap.data()?.cycleReturnPct) || 0)

  const committedSnap = await offersCol()
    .where('status', '==', 'committed')
    .where('cycleDay', '==', cycleDay)
    .get()

  const byUid = new Map<string, number>()
  for (const docSnap of committedSnap.docs) {
    const uid = String(docSnap.data()?.uid || '')
    const amt = roundUsdc(
      Number(docSnap.data()?.committedUsdc) || Number(docSnap.data()?.amountUsdc) || 0
    )
    if (!uid || !(amt > 0)) continue
    byUid.set(uid, roundUsdc((byUid.get(uid) || 0) + amt))
  }

  let totalUsedUsdc = 0
  for (const amt of byUid.values()) totalUsedUsdc = roundUsdc(totalUsedUsdc + amt)

  const marginTotalUsdc = roundUsdc(Math.max(0, params.marginUsdc))
  const marginVaultUsdc = vaultAttributableMarginUsdc({
    marginTotalUsdc,
    totalVaultUsedUsdc: totalUsedUsdc,
    cycleReturnPct,
  })
  const marginDeskUsdc = roundUsdc(Math.max(0, marginTotalUsdc - marginVaultUsdc))
  const providerSharePct =
    params.providerSharePct != null && Number.isFinite(params.providerSharePct)
      ? Number(params.providerSharePct)
      : VAULT_PROVIDER_SHARE_PCT
  const providerPoolUsdc = providerPoolFromVaultMargin({
    marginVaultUsdc,
    providerSharePct,
  })
  const settledUids: string[] = []

  for (const [uid, usedFromOffers] of byUid) {
    const reward = providerRewardFromMargin({
      marginUsdc: marginVaultUsdc,
      providerSharePct,
      usedUsdc: usedFromOffers,
      totalUsedUsdc: totalUsedUsdc || usedFromOffers,
    })

    await db().runTransaction(async (tx) => {
      const posSnap = await tx.get(positionRef(uid))
      const buckets = bucketsFromPosition(posSnap.data() || {})
      const result = settleCycle(buckets, reward)
      if (!result.ok) {
        throw new functions.https.HttpsError('failed-precondition', 'settle failed')
      }
      tx.set(
        positionRef(uid),
        {
          ...positionPatchFromBuckets(result.buckets),
          notePhase: 'settled',
          settledAtMs: now,
          returnedUsdc: result.returnedToIdleUsdc,
          realizedRewardUsdc: reward,
          redemptionRequestedAtMs: null,
          updatedAtMs: now,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
    })

    for (const docSnap of committedSnap.docs) {
      if (String(docSnap.data()?.uid) !== uid) continue
      await docSnap.ref.set(
        {
          status: 'settled',
          settledAtMs: now,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
    }

    await appendEvent(uid, 'settle', usedFromOffers, {
      cycleDay,
      rewardUsdc: reward,
      marginVaultUsdc,
      marginDeskUsdc,
    })
    if (reward > 0) {
      await appendEvent(uid, 'reward', reward, { cycleDay, marginVaultUsdc })
    }
    settledUids.push(uid)
  }

  await cycleRef(cycleDay).set(
    {
      corridor: CAPITAL_CORRIDOR,
      marginUsdc: marginTotalUsdc,
      marginTotalUsdc,
      marginVaultUsdc,
      marginDeskUsdc,
      deskFloatCeilingZar: DESK_FLOAT_CEILING_ZAR,
      providerSharePct,
      providerShareUsdc: providerPoolUsdc,
      pagaShareUsdc: roundUsdc(marginTotalUsdc - providerPoolUsdc),
      filledUsdc: totalUsedUsdc,
      totalVaultUsedUsdc: totalUsedUsdc,
      settledAtMs: now,
      status: 'settled',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  )

  return {
    cycleDay,
    totalUsedUsdc,
    marginTotalUsdc,
    marginVaultUsdc,
    marginDeskUsdc,
    providerPoolUsdc,
    settledUids,
  }
}

export async function capitalMetricsSnapshot(): Promise<Record<string, unknown>> {
  const offersSnap = await offersCol().limit(500).get()
  let openUsdc = 0
  let committedUsdc = 0
  let settledUsdc = 0
  const agentUids = new Set<string>()
  for (const docSnap of offersSnap.docs) {
    const d = docSnap.data()
    const amt = roundUsdc(Number(d.amountUsdc) || Number(d.committedUsdc) || 0)
    const status = String(d.status || '')
    if (d.uid) agentUids.add(String(d.uid))
    if (status === 'open') openUsdc += amt
    else if (status === 'committed') committedUsdc += amt
    else if (status === 'settled') settledUsdc += amt
  }

  const cyclesSnap = await db()
    .collection('vaultCycles')
    .orderBy('committedAtMs', 'desc')
    .limit(14)
    .get()
  const cycles = cyclesSnap.docs.map((d) => ({ id: d.id, ...d.data() }))

  // Warm live opportunity so metrics aren't null before the first agent call.
  const { getOpportunityFeed } = await import('./capitalOpportunityStore')
  const feed = await getOpportunityFeed(null)
  const rateSnaps = await db()
    .collection('vaultRateSnapshots')
    .orderBy('atMs', 'desc')
    .limit(14)
    .get()

  const { loadLatestFloatSnapshot, loadRecentFloatSnapshots } = await import(
    './vaultFloatSnapshot'
  )
  const { ensureRiskConfig } = await import('./riskConfig')
  const [floatLatest, floatSeries, riskConfig, marketLatest] = await Promise.all([
    loadLatestFloatSnapshot(),
    loadRecentFloatSnapshots(96),
    ensureRiskConfig(),
    db().collection('marketRisk').doc('latest').get(),
  ])

  return {
    atMs: Date.now(),
    corridor: CAPITAL_CORRIDOR,
    openOfferUsdc: roundUsdc(openUsdc),
    committedUsdc: roundUsdc(committedUsdc),
    settledOfferUsdc: roundUsdc(settledUsdc),
    offerUids: agentUids.size,
    connectedAgents: agentUids.size,
    recentCycles: cycles,
    opportunity: feed.opportunity,
    rateSnapshots: rateSnaps.docs.map((d) => ({ id: d.id, ...d.data() })),
    floatLatest,
    floatSeries: floatSeries.map((s) => ({
      atMs: s.atMs,
      vaultInUsePct: s.vaultInUsePct,
      suppliedUsdc: s.suppliedUsdc,
      usedUsdc: s.usedUsdc,
      idleUsdc: s.idleUsdc,
      offeredUsdc: s.offeredUsdc,
    })),
    riskConfig: {
      version: riskConfig.version,
      targetUsePct: riskConfig.targetUsePct,
      rateCeilingPct: riskConfig.rateCeilingPct,
      countrySpreadAmberBpsWeek: riskConfig.countrySpreadAmberBpsWeek,
      usdcPegAlert: riskConfig.usdcPegAlert,
    },
    marketRisk: marketLatest.exists ? marketLatest.data() : null,
    notes: [
      'Metrics OK with zeros means nothing offered/committed yet — use desk commit or agent supply.',
      'Phase D: settle prefers corridor reserve_instant spread → USDC; else filled×return floor.',
      '15:00 desk commit / 09:35 settle (after morning drain). ChatGPT MCP still parked.',
      'floatSeries: 15-min vaultInUsePct for Today chart (docs/vault-model-data-spec.md).',
    ],
  }
}

/** Admin/internal: commit current open offers. */
export const vault_commitCapitalCycle = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    // Phase A: any signed-in caller can run for their corridor test; tighten later.
    const result = await capitalCommitCycle({
      demandUsdc: data?.demandUsdc != null ? Number(data.demandUsdc) : undefined,
      cycleReturnPct: data?.cycleReturnPct != null ? Number(data.cycleReturnPct) : undefined,
      lockHours: data?.lockHours != null ? Number(data.lockHours) : undefined,
      cycleDay: data?.cycleDay ? String(data.cycleDay) : undefined,
    })
    return { ok: true, ...result }
  })

/** Admin/internal: settle a cycle with an explicit margin number. */
export const vault_settleCapitalCycle = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const cycleDay = String(data?.cycleDay || sastCycleDayKey())
    const marginUsdc = Number(data?.marginUsdc)
    if (!Number.isFinite(marginUsdc) || marginUsdc < 0) {
      throw new functions.https.HttpsError('invalid-argument', 'marginUsdc required')
    }
    const result = await capitalSettleCycle({
      cycleDay,
      marginUsdc,
      cycleReturnPct:
        data?.cycleReturnPct != null ? Number(data.cycleReturnPct) : undefined,
      providerSharePct:
        data?.providerSharePct != null ? Number(data.providerSharePct) : undefined,
    })
    return { ok: true, ...result }
  })

export const vault_capitalMetrics = functions
  .region('us-central1')
  .https.onCall(async (_data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const snapshot = await capitalMetricsSnapshot()
    return { ok: true, ...snapshot }
  })
