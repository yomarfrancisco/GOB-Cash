'use client'

import { getFunctions, httpsCallable } from 'firebase/functions'
import { getFirebaseApp } from '@/lib/firebase'
import { useVaultStore } from '@/store/vault'
import { parseEarnOnboarding, type EarnOnboardingEvent, type EarnOnboardingState } from './earnOnboarding'

function functionsUsCentral() {
  return getFunctions(getFirebaseApp(), 'us-central1')
}

export async function recordEarnOnboardingEvent(params: {
  event: EarnOnboardingEvent
  detail?: string
}): Promise<EarnOnboardingState | null> {
  try {
    const fn = httpsCallable(functionsUsCentral(), 'vault_recordEarnOnboarding')
    const res = await fn(params)
    const data = res.data as { earnOnboarding?: EarnOnboardingState }
    const next = data.earnOnboarding ? parseEarnOnboarding(data.earnOnboarding) : null
    if (next) {
      useVaultStore.getState().setPosition({ earnOnboarding: next })
    }
    return next
  } catch (err) {
    console.warn('[Vault] recordEarnOnboarding failed', err)
    return null
  }
}
