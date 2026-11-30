import * as functions from 'firebase-functions'
import * as admin from 'firebase-admin'

function db() {
  return admin.firestore()
}

const EVENTS = new Set([
  'phantom_detected',
  'phantom_linked',
  'deposit_completed',
  'pag_earned',
  'checklist_hidden',
])

type EarnEvent = typeof EVENTS extends Set<infer T> ? T : never

const HISTORY_CAP = 40

function asMs(v: unknown): number | null {
  if (v == null) return null
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

function positionRef(uid: string) {
  return db().collection('users').doc(uid).collection('vault').doc('position')
}

function normalizeHistory(raw: unknown): Array<{ atMs: number; event: string; detail?: string }> {
  if (!Array.isArray(raw)) return []
  const out: Array<{ atMs: number; event: string; detail?: string }> = []
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue
    const r = row as Record<string, unknown>
    const event = String(r.event || '')
    const atMs = Number(r.atMs) || 0
    if (!event || !atMs) continue
    out.push({
      atMs,
      event,
      detail: r.detail == null ? undefined : String(r.detail),
    })
  }
  return out
}

/** Merge onboarding timestamps + capped history onto vault/position. */
export async function applyEarnOnboardingEvent(params: {
  uid: string
  event: EarnEvent
  detail?: string
  atMs?: number
}): Promise<Record<string, unknown>> {
  const atMs = params.atMs && params.atMs > 0 ? params.atMs : Date.now()
  const ref = positionRef(params.uid)

  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const data = (snap.exists ? snap.data() : {}) || {}
    const prev =
      data.earnOnboarding && typeof data.earnOnboarding === 'object'
        ? (data.earnOnboarding as Record<string, unknown>)
        : {}

    const next: Record<string, unknown> = {
      phantomDetectedAtMs: asMs(prev.phantomDetectedAtMs),
      phantomLinkedAtMs: asMs(prev.phantomLinkedAtMs),
      depositCompletedAtMs: asMs(prev.depositCompletedAtMs),
      pagEarnedAtMs: asMs(prev.pagEarnedAtMs),
      checklistHiddenAtMs: asMs(prev.checklistHiddenAtMs),
    }

    if (params.event === 'phantom_detected' && !next.phantomDetectedAtMs) {
      next.phantomDetectedAtMs = atMs
    }
    if (params.event === 'phantom_linked' && !next.phantomLinkedAtMs) {
      next.phantomLinkedAtMs = atMs
    }
    if (params.event === 'deposit_completed' && !next.depositCompletedAtMs) {
      next.depositCompletedAtMs = atMs
    }
    if (params.event === 'pag_earned' && !next.pagEarnedAtMs) {
      next.pagEarnedAtMs = atMs
    }
    if (params.event === 'checklist_hidden' && !next.checklistHiddenAtMs) {
      next.checklistHiddenAtMs = atMs
    }

    const history = normalizeHistory(prev.history)
    const last = history[history.length - 1]
    const shouldAppend = !(last && last.event === params.event && atMs - last.atMs < 1500)
    if (shouldAppend) {
      history.push({
        atMs,
        event: params.event,
        detail: params.detail,
      })
    }
    next.history = history.slice(-HISTORY_CAP)
    next.updatedAtMs = atMs

    tx.set(
      ref,
      {
        earnOnboarding: next,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )

    return next
  })
}

export const vault_recordEarnOnboarding = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    const event = String((data || {}).event || '')
    if (!EVENTS.has(event)) {
      throw new functions.https.HttpsError('invalid-argument', 'Unknown earn onboarding event')
    }
    const detailRaw = (data || {}).detail
    const detail = detailRaw == null ? undefined : String(detailRaw).slice(0, 200)
    const earnOnboarding = await applyEarnOnboardingEvent({
      uid: context.auth.uid,
      event: event as EarnEvent,
      detail,
    })
    return { ok: true, earnOnboarding }
  })
