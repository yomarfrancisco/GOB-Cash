/**
 * Versioned pricing / risk knobs.
 * Spec: docs/vault-model-data-spec.md §D
 */
import * as admin from 'firebase-admin'

function db() {
  return admin.firestore()
}

export type RiskConfig = {
  version: number
  targetUsePct: number
  rateFloorPct: number
  rateAtTargetPct: number
  rateCeilingPct: number
  forwardPremiumCap: number
  firstLossBufferUsdc: number
  riskAmberPct: number
  riskRedPct: number
  countrySpreadAmberBpsWeek: number
  usdcPegAlert: number
  payrollDays: number[]
  updatedAtMs: number
}

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  version: 1,
  targetUsePct: 70,
  rateFloorPct: 0.55,
  rateAtTargetPct: 1.5,
  rateCeilingPct: 3.0,
  forwardPremiumCap: 0.88,
  firstLossBufferUsdc: 250_000,
  riskAmberPct: 5,
  riskRedPct: 15,
  countrySpreadAmberBpsWeek: 200,
  usdcPegAlert: 0.995,
  payrollDays: [25], // plus month-end handled in calendar code
  updatedAtMs: 0,
}

export async function ensureRiskConfig(): Promise<RiskConfig> {
  const ref = db().collection('riskConfig').doc('current')
  const snap = await ref.get()
  if (snap.exists) {
    const d = snap.data() || {}
    return {
      ...DEFAULT_RISK_CONFIG,
      ...d,
      version: Number(d.version) || DEFAULT_RISK_CONFIG.version,
      updatedAtMs: Number(d.updatedAtMs) || 0,
    } as RiskConfig
  }
  const seed: RiskConfig = { ...DEFAULT_RISK_CONFIG, updatedAtMs: Date.now() }
  await ref.set({
    ...seed,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  })
  await db()
    .collection('riskConfig')
    .doc('versions')
    .collection('v')
    .doc(String(seed.version))
    .set({
      ...seed,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    })
  return seed
}
