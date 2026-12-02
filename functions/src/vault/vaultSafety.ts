/**
 * Part 27 Stage 6 — vault safety: caps, circuit breaker, idempotency, KYT stub.
 */
import * as crypto from 'crypto'
import * as functions from 'firebase-functions'
import * as admin from 'firebase-admin'

function db() {
  return admin.firestore()
}

function roundUsdc(n: number): number {
  return Math.round(Math.max(0, n) * 1e6) / 1e6
}

export type VaultSafetyConfig = {
  depositsPaused: boolean
  pauseReason: string | null
  maxUsdcPerWallet: number
  maxUsdcPerCycle: number
  /** Lowercase / exact Solana addresses blocked from depositing or registering. */
  blockedWallets: string[]
  updatedAtMs: number
}

const DEFAULT_SAFETY: VaultSafetyConfig = {
  depositsPaused: false,
  pauseReason: null,
  maxUsdcPerWallet: 50_000,
  maxUsdcPerCycle: 250_000,
  blockedWallets: [],
  updatedAtMs: 0,
}

function safetyRef() {
  return db().collection('vaultSafety').doc('config')
}

export async function loadVaultSafety(): Promise<VaultSafetyConfig> {
  try {
    const snap = await safetyRef().get()
    if (!snap.exists) return { ...DEFAULT_SAFETY }
    const d = snap.data() || {}
    const blocked = Array.isArray(d.blockedWallets)
      ? d.blockedWallets.map((w) => String(w).trim()).filter(Boolean)
      : []
    return {
      depositsPaused: d.depositsPaused === true,
      pauseReason: d.pauseReason == null ? null : String(d.pauseReason),
      maxUsdcPerWallet: Math.max(
        0,
        Number(d.maxUsdcPerWallet) || DEFAULT_SAFETY.maxUsdcPerWallet
      ),
      maxUsdcPerCycle: Math.max(
        0,
        Number(d.maxUsdcPerCycle) || DEFAULT_SAFETY.maxUsdcPerCycle
      ),
      blockedWallets: blocked,
      updatedAtMs: Number(d.updatedAtMs) || 0,
    }
  } catch {
    return { ...DEFAULT_SAFETY }
  }
}

export async function saveVaultSafety(
  patch: Partial<VaultSafetyConfig>
): Promise<VaultSafetyConfig> {
  const prev = await loadVaultSafety()
  const next: VaultSafetyConfig = {
    depositsPaused:
      patch.depositsPaused == null ? prev.depositsPaused : Boolean(patch.depositsPaused),
    pauseReason:
      patch.pauseReason === undefined
        ? prev.pauseReason
        : patch.pauseReason == null
          ? null
          : String(patch.pauseReason),
    maxUsdcPerWallet:
      patch.maxUsdcPerWallet == null
        ? prev.maxUsdcPerWallet
        : Math.max(0, Number(patch.maxUsdcPerWallet) || prev.maxUsdcPerWallet),
    maxUsdcPerCycle:
      patch.maxUsdcPerCycle == null
        ? prev.maxUsdcPerCycle
        : Math.max(0, Number(patch.maxUsdcPerCycle) || prev.maxUsdcPerCycle),
    blockedWallets:
      patch.blockedWallets == null
        ? prev.blockedWallets
        : patch.blockedWallets.map((w) => String(w).trim()).filter(Boolean),
    updatedAtMs: Date.now(),
  }
  await safetyRef().set(
    {
      ...next,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  )
  return next
}

/** Circuit breaker — blocks new deposit intents and credits. */
export async function assertDepositsOpen(): Promise<VaultSafetyConfig> {
  const cfg = await loadVaultSafety()
  if (cfg.depositsPaused) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      cfg.pauseReason || 'Deposits paused while banks catch up.'
    )
  }
  return cfg
}

/**
 * KYT / sanctions stub: denylist + trivial heuristics.
 * Replace with a real vendor screen later; keep the same gate shape.
 */
export async function screenDepositWallet(
  address: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const addr = String(address || '').trim()
  if (!addr) return { ok: false, reason: 'Empty wallet address' }
  const cfg = await loadVaultSafety()
  const blocked = new Set(cfg.blockedWallets.map((w) => w.toLowerCase()))
  if (blocked.has(addr.toLowerCase())) {
    return { ok: false, reason: 'Wallet failed sanctions / KYT screen' }
  }
  // Soft heuristic: reject obviously invalid short strings (bs58 length check elsewhere).
  if (addr.length < 32 || addr.length > 48) {
    return { ok: false, reason: 'Wallet address failed format screen' }
  }
  return { ok: true }
}

export async function assertWalletCleared(address: string): Promise<void> {
  const screen = await screenDepositWallet(address)
  if (!screen.ok) {
    throw new functions.https.HttpsError('failed-precondition', screen.reason)
  }
}

/** Cap: position.suppliedUsdc + incoming ≤ maxUsdcPerWallet. */
export async function assertWalletCap(params: {
  uid: string
  additionalUsdc: number
  cfg?: VaultSafetyConfig
}): Promise<void> {
  const cfg = params.cfg || (await loadVaultSafety())
  const pos = await db()
    .collection('users')
    .doc(params.uid)
    .collection('vault')
    .doc('position')
    .get()
  const supplied = roundUsdc(Number(pos.data()?.suppliedUsdc) || 0)
  const next = roundUsdc(supplied + params.additionalUsdc)
  if (next > cfg.maxUsdcPerWallet + 1e-9) {
    throw new functions.https.HttpsError(
      'resource-exhausted',
      `Wallet cap ${cfg.maxUsdcPerWallet} USDC would be exceeded (have ${supplied}, adding ${params.additionalUsdc}).`
    )
  }
}

function sastCycleDayKey(atMs: number = Date.now()): string {
  const sast = new Date(atMs + 2 * 3600_000)
  const y = sast.getUTCFullYear()
  const m = String(sast.getUTCMonth() + 1).padStart(2, '0')
  const d = String(sast.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Cap: today's filled + open offers + incoming ≤ maxUsdcPerCycle. */
export async function assertCycleCap(params: {
  additionalUsdc: number
  cfg?: VaultSafetyConfig
}): Promise<void> {
  const cfg = params.cfg || (await loadVaultSafety())
  const cycleDay = sastCycleDayKey()
  const [cycleSnap, openSnap] = await Promise.all([
    db().collection('vaultCycles').doc(cycleDay).get(),
    db().collection('vaultCapitalOffers').where('status', '==', 'open').get(),
  ])
  const filled = roundUsdc(Number(cycleSnap.data()?.filledUsdc) || 0)
  let open = 0
  for (const doc of openSnap.docs) {
    open += Math.max(0, Number(doc.data()?.amountUsdc) || 0)
  }
  open = roundUsdc(open)
  const next = roundUsdc(filled + open + params.additionalUsdc)
  if (next > cfg.maxUsdcPerCycle + 1e-9) {
    throw new functions.https.HttpsError(
      'resource-exhausted',
      `Cycle cap ${cfg.maxUsdcPerCycle} USDC would be exceeded (filled ${filled}, open ${open}).`
    )
  }
}

export async function assertDepositAllowed(params: {
  uid: string
  amountUsdc: number
  senderWallet?: string | null
}): Promise<VaultSafetyConfig> {
  const cfg = await assertDepositsOpen()
  if (params.senderWallet) {
    await assertWalletCleared(params.senderWallet)
  }
  if (params.amountUsdc > 0) {
    await assertWalletCap({ uid: params.uid, additionalUsdc: params.amountUsdc, cfg })
    await assertCycleCap({ additionalUsdc: params.amountUsdc, cfg })
  }
  return cfg
}

function idempotencyRef(uid: string, key: string) {
  const hash = crypto.createHash('sha256').update(`${uid}:${key}`).digest('hex').slice(0, 40)
  return db().collection('users').doc(uid).collection('vaultIdempotency').doc(hash)
}

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000

/**
 * Run once per idempotency key. Replays the stored JSON result within 24h.
 */
export async function withVaultIdempotency<T extends Record<string, unknown>>(params: {
  uid: string
  key: string | null | undefined
  action: string
  run: () => Promise<T>
}): Promise<T & { idempotentReplay?: boolean }> {
  const raw = params.key == null ? '' : String(params.key).trim()
  if (!raw) {
    return params.run()
  }
  if (raw.length > 128) {
    throw new functions.https.HttpsError('invalid-argument', 'idempotencyKey too long')
  }
  const ref = idempotencyRef(params.uid, `${params.action}:${raw}`)
  const existing = await ref.get()
  if (existing.exists) {
    const data = existing.data() || {}
    const createdAtMs = Number(data.createdAtMs) || 0
    if (Date.now() - createdAtMs < IDEMPOTENCY_TTL_MS && data.result) {
      return {
        ...(data.result as T),
        idempotentReplay: true,
      }
    }
  }

  const result = await params.run()
  await ref.set({
    key: raw,
    action: params.action,
    result,
    createdAtMs: Date.now(),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  })
  return result
}

/** Ops: update breaker / caps / denylist. */
export const vault_setSafetyConfig = functions
  .region('us-central1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    // Stage 6: any signed-in ops user can toggle; tighten to admin claim later.
    const patch: Partial<VaultSafetyConfig> = {}
    if (data?.depositsPaused != null) patch.depositsPaused = Boolean(data.depositsPaused)
    if (data?.pauseReason !== undefined) {
      patch.pauseReason =
        data.pauseReason == null ? null : String(data.pauseReason).slice(0, 200)
    }
    if (data?.maxUsdcPerWallet != null) patch.maxUsdcPerWallet = Number(data.maxUsdcPerWallet)
    if (data?.maxUsdcPerCycle != null) patch.maxUsdcPerCycle = Number(data.maxUsdcPerCycle)
    if (Array.isArray(data?.blockedWallets)) {
      patch.blockedWallets = data.blockedWallets.map((w: unknown) => String(w))
    }
    const next = await saveVaultSafety(patch)
    return { ok: true, safety: next }
  })

export const vault_getSafetyConfig = functions
  .region('us-central1')
  .https.onCall(async (_data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in required')
    }
    return { ok: true, safety: await loadVaultSafety() }
  })
