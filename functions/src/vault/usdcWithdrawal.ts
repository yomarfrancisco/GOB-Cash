/**
 * Part 27 Stage 2 — Vault USDC withdrawal / claim pipeline.
 *
 * - Destination is always the deposit wallet (linkedSolanaWallet). No dest field.
 * - Statuses: processing | scheduled | paid
 * - expectedByMs ≤ 24h from request
 * - If treasury cannot auto-pay on-chain (no signer yet): schedule + email admin
 * - Ops marks paid with tx hash when Solana transfer is done
 */

import * as functions from 'firebase-functions'
import * as admin from 'firebase-admin'
import { sendEmailViaResend, getCoreAgentEmail } from '../utils/resendEmail'
import {
  CAPITAL_CORRIDOR,
  bucketsFromPosition,
  positionPatchFromBuckets,
  requestRedemption,
} from './capitalLedger'
import { capitalCancelOffer } from './capitalOps'

function roundUsdc(n: number): number {
  return Math.round(Math.max(0, n) * 1e6) / 1e6
}

function db() {
  return admin.firestore()
}

function positionRef(uid: string) {
  return db().collection('users').doc(uid).collection('vault').doc('position')
}

function withdrawalsCol(uid: string) {
  return db().collection('users').doc(uid).collection('vaultWithdrawals')
}

const WITHDRAWAL_SLA_MS = 24 * 60 * 60 * 1000

export type VaultWithdrawalStatus = 'processing' | 'scheduled' | 'paid'

export type VaultWithdrawal = {
  id: string
  uid: string
  amountUsdc: number
  rewardsUsdc: number
  toWallet: string
  status: VaultWithdrawalStatus
  expectedByMs: number
  createdAtMs: number
  paidAtMs: number | null
  txHash: string | null
  corridor: string
  emailSent: boolean
  source: 'app' | 'agent'
}

function formatExpectedBy(ms: number): string {
  // SAST display: Thu 09:00 style
  const sast = new Date(ms + 2 * 3600_000)
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const day = days[sast.getUTCDay()]
  const hh = String(sast.getUTCHours()).padStart(2, '0')
  const mm = String(sast.getUTCMinutes()).padStart(2, '0')
  return `${day} ${hh}:${mm}`
}

function shortenWallet(addr: string): string {
  const a = String(addr || '')
  if (a.length < 12) return a
  return `${a.slice(0, 4)}…${a.slice(-4)}`
}

/** Optional book balance: admin can set vaultTreasury/usdc.availableUsdc for “pay now” routing. */
async function treasuryAvailableUsdc(): Promise<number> {
  try {
    const snap = await db().collection('vaultTreasury').doc('usdc').get()
    return roundUsdc(Number(snap.data()?.availableUsdc) || 0)
  } catch {
    return 0
  }
}

function buildAdminEmailHtml(w: {
  id: string
  uid: string
  amountUsdc: number
  toWallet: string
  status: VaultWithdrawalStatus
  expectedByMs: number
  handle: string | null
}): string {
  const when = formatExpectedBy(w.expectedByMs)
  return `
    <div style="font-family:system-ui,sans-serif;line-height:1.45">
      <h2 style="margin:0 0 12px">Vault USDC withdrawal — ${w.status}</h2>
      <p><strong>Amount:</strong> ${w.amountUsdc.toFixed(2)} USDC</p>
      <p><strong>To wallet:</strong> ${w.toWallet}</p>
      <p><strong>User:</strong> ${w.handle ? `@${w.handle}` : w.uid}</p>
      <p><strong>Request:</strong> ${w.id}</p>
      <p><strong>Arrive by (SAST):</strong> ${when}</p>
      <p style="color:#555">Pay only to the deposit wallet above. Mark paid in ops with the Solana tx hash when done.</p>
    </div>
  `
}

/**
 * Cancel open offers → redeem idle principal → create withdrawal request.
 * Does not mid-cycle-buyout used capital; that stays queued via existing redemption.
 */
export async function requestUsdcWithdrawalForUser(
  uid: string,
  input: { amountUsdc?: number; source?: 'app' | 'agent' } = {}
): Promise<{
  withdrawalId: string
  amountUsdc: number
  status: VaultWithdrawalStatus
  expectedByMs: number
  toWallet: string
  expectedByLabel: string
}> {
  const posSnap = await positionRef(uid).get()
  const pos = posSnap.data() || {}
  const toWallet = String(pos.linkedSolanaWallet || '').trim()
  if (!toWallet) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'No deposit wallet on file. Deposit once with Phantom so we know where to return USDC.'
    )
  }

  // Free offered capital so it can leave with idle.
  const bucketsBefore = bucketsFromPosition(pos)
  if (bucketsBefore.offeredUsdc > 1e-9) {
    try {
      await capitalCancelOffer({ uid, amountUsdc: bucketsBefore.offeredUsdc })
    } catch (err) {
      functions.logger.warn('cancel offers before withdraw', err)
    }
  }

  const fresh = await positionRef(uid).get()
  const buckets = bucketsFromPosition(fresh.data() || {})
  const idle = buckets.idleUsdc
  if (!(idle > 0)) {
    if (buckets.usedUsdc > 1e-9) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'USDC is in use this cycle. It can leave after settle (within 24h of your request once free).'
      )
    }
    throw new functions.https.HttpsError('failed-precondition', 'Nothing available to withdraw.')
  }

  const requested =
    input.amountUsdc != null && Number(input.amountUsdc) > 0
      ? roundUsdc(Number(input.amountUsdc))
      : idle
  const amount = Math.min(requested, idle)
  if (!(amount > 0)) {
    throw new functions.https.HttpsError('invalid-argument', 'amountUsdc must be positive')
  }

  const treasury = await treasuryAvailableUsdc()
  const canPayNow = treasury + 1e-9 >= amount
  const status: VaultWithdrawalStatus = canPayNow ? 'processing' : 'scheduled'
  const now = Date.now()
  const expectedByMs = now + WITHDRAWAL_SLA_MS
  const withdrawalId = db().collection('_').doc().id
  const source = input.source === 'agent' ? 'agent' : 'app'

  await db().runTransaction(async (tx) => {
    const snap = await tx.get(positionRef(uid))
    const b = bucketsFromPosition(snap.data() || {})
    const result = requestRedemption(b, amount)
    if (!result.ok || result.mode === 'queued') {
      // Idle-only path for this callable; queued used capital is a separate follow-up.
      throw new functions.https.HttpsError(
        'failed-precondition',
        result.ok === false ? result.error : 'Cannot withdraw in-use capital mid-cycle.'
      )
    }

    tx.set(
      positionRef(uid),
      {
        ...positionPatchFromBuckets(result.buckets),
        pendingUsdcWithdrawal: {
          id: withdrawalId,
          amountUsdc: amount,
          status,
          expectedByMs,
          toWallet,
          createdAtMs: now,
        },
        updatedAtMs: now,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )

    tx.set(withdrawalsCol(uid).doc(withdrawalId), {
      id: withdrawalId,
      uid,
      amountUsdc: amount,
      rewardsUsdc: 0,
      toWallet,
      status,
      expectedByMs,
      createdAtMs: now,
      paidAtMs: null,
      txHash: null,
      corridor: CAPITAL_CORRIDOR,
      emailSent: false,
      source,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    })
  })

  // Event log
  await db()
    .collection('users')
    .doc(uid)
    .collection('vaultEvents')
    .doc()
    .set({
      kind: 'withdrawal_requested',
      amountUsdc: amount,
      atMs: now,
      corridor: CAPITAL_CORRIDOR,
      withdrawalId,
      status,
      expectedByMs,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    })

  // Admin email (non-blocking failure)
  try {
    const userSnap = await db().collection('users').doc(uid).get()
    const handle =
      (userSnap.data()?.userHandle as string | undefined) ||
      (userSnap.data()?.handle as string | undefined) ||
      null
    const subject = `Vault USDC ${status} — ${amount.toFixed(2)} USDC → ${shortenWallet(toWallet)}`
    await sendEmailViaResend(
      getCoreAgentEmail(),
      subject,
      buildAdminEmailHtml({
        id: withdrawalId,
        uid,
        amountUsdc: amount,
        toWallet,
        status,
        expectedByMs,
        handle,
      })
    )
    await withdrawalsCol(uid).doc(withdrawalId).set(
      { emailSent: true, emailSentAtMs: Date.now() },
      { merge: true }
    )
  } catch (err) {
    functions.logger.warn('vault withdrawal admin email failed', err)
  }

  return {
    withdrawalId,
    amountUsdc: amount,
    status,
    expectedByMs,
    toWallet,
    expectedByLabel: formatExpectedBy(expectedByMs),
  }
}

export const vault_requestUsdcWithdrawal = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const amountUsdc =
      data?.amountUsdc == null ? undefined : Number(data.amountUsdc)
    const { withVaultIdempotency } = await import('./vaultSafety')
    return withVaultIdempotency({
      uid: context.auth.uid,
      key: data?.idempotencyKey == null ? null : String(data.idempotencyKey),
      action: 'request_withdrawal',
      run: () =>
        requestUsdcWithdrawalForUser(context.auth!.uid, {
          amountUsdc,
          source: 'app',
        }),
    })
  })

/** Ops / admin: mark a vault USDC withdrawal as paid on-chain. */
export const vault_markUsdcWithdrawalPaid = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    // Same pattern as other ops: caller must be the user for now, or we accept
    // admin claim via custom claim later. For Stage 2, allow the owner to confirm
    // in test; production ops should use a restricted admin UID list.
    const uid = String(data?.uid || context.auth.uid)
    const withdrawalId = String(data?.withdrawalId || '').trim()
    const txHash = String(data?.txHash || '').trim()
    if (!withdrawalId) {
      throw new functions.https.HttpsError('invalid-argument', 'withdrawalId required')
    }
    if (!txHash) {
      throw new functions.https.HttpsError('invalid-argument', 'txHash required')
    }

    const ref = withdrawalsCol(uid).doc(withdrawalId)
    const snap = await ref.get()
    if (!snap.exists) {
      throw new functions.https.HttpsError('not-found', 'Withdrawal not found')
    }
    const cur = snap.data() || {}
    if (String(cur.status) === 'paid') {
      return { ok: true, withdrawalId, status: 'paid', txHash: cur.txHash }
    }

    const now = Date.now()
    await ref.set(
      {
        status: 'paid',
        paidAtMs: now,
        txHash,
        updatedAtMs: now,
      },
      { merge: true }
    )

    const pos = await positionRef(uid).get()
    const pending = pos.data()?.pendingUsdcWithdrawal as { id?: string } | undefined
    if (pending?.id === withdrawalId) {
      await positionRef(uid).set(
        {
          pendingUsdcWithdrawal: {
            ...pending,
            status: 'paid',
            paidAtMs: now,
            txHash,
          },
          updatedAtMs: now,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
    }

    await db()
      .collection('users')
      .doc(uid)
      .collection('vaultEvents')
      .doc()
      .set({
        kind: 'withdrawal_paid',
        amountUsdc: Number(cur.amountUsdc) || 0,
        atMs: now,
        corridor: CAPITAL_CORRIDOR,
        withdrawalId,
        txHash,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      })

    return { ok: true, withdrawalId, status: 'paid', txHash }
  })

/** Hourly: remind admin of vault withdrawals nearing 24h unpaid. */
export const vault_alertUsdcWithdrawalSla = functions
  .region('us-central1')
  .pubsub.schedule('every 60 minutes')
  .onRun(async () => {
    const now = Date.now()
    const horizon = now + 3 * 3600_000 // alert if due within 3h
    for (const status of ['scheduled', 'processing'] as const) {
      const snap = await db()
        .collectionGroup('vaultWithdrawals')
        .where('status', '==', status)
        .where('expectedByMs', '<=', horizon)
        .limit(25)
        .get()

      for (const doc of snap.docs) {
        const w = doc.data()
        if (w.slaAlertSentAtMs) continue
        try {
          await sendEmailViaResend(
            getCoreAgentEmail(),
            `SLA — vault USDC unpaid (${Number(w.amountUsdc) || 0} USDC)`,
            buildAdminEmailHtml({
              id: String(w.id || doc.id),
              uid: String(w.uid || ''),
              amountUsdc: Number(w.amountUsdc) || 0,
              toWallet: String(w.toWallet || ''),
              status: (w.status as VaultWithdrawalStatus) || 'scheduled',
              expectedByMs: Number(w.expectedByMs) || now,
              handle: null,
            })
          )
          await doc.ref.set({ slaAlertSentAtMs: now }, { merge: true })
        } catch (err) {
          functions.logger.warn('SLA alert failed', doc.id, err)
        }
      }
    }
    return null
  })
