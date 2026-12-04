'use client'

import { useEffect, useMemo, useState } from 'react'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { getFirebaseApp } from '@/lib/firebase'
import {
  buildCycleRiskModel,
  type CycleRiskModel,
  type RawCycleHint,
} from '@/lib/vault/cycleRisk'

function mapHints(raw: unknown): RawCycleHint[] {
  const obj = (raw || {}) as {
    recentCycles?: RawCycleHint[]
    opportunity?: RawCycleHint
    rateSnapshots?: RawCycleHint[]
  }
  const out: RawCycleHint[] = []
  for (const c of obj.recentCycles || []) out.push(c)
  for (const s of obj.rateSnapshots || []) out.push(s)
  if (obj.opportunity) out.push(obj.opportunity)
  return out
}

/**
 * Desk cycle + delivery-risk model. Refreshes every second for the live bar;
 * metrics fetch once on mount.
 */
export function useCycleRisk(
  nowMs: number,
  opts?: { delayed?: boolean; hoursLate?: number | null }
): CycleRiskModel {
  const [hints, setHints] = useState<RawCycleHint[]>([])
  const delayed = Boolean(opts?.delayed)
  const hoursLate = opts?.hoursLate ?? null

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const fn = httpsCallable(
          getFunctions(getFirebaseApp(), 'us-central1'),
          'vault_capitalMetrics'
        )
        const res = await fn({})
        if (cancelled) return
        setHints(mapHints(res.data))
      } catch {
        // Placeholders cover missing metrics.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return useMemo(
    () =>
      buildCycleRiskModel({
        nowMs,
        cycleHints: hints,
        delayed,
        hoursLate,
      }),
    [nowMs, hints, delayed, hoursLate]
  )
}
