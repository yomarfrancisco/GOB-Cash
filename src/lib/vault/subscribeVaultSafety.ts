'use client'

import { doc, onSnapshot } from 'firebase/firestore'
import { getFirestoreDb } from '@/lib/firebase'
import { useVaultStore } from '@/store/vault'

/** Mirror vaultSafety/config.depositsPaused onto the vault position cache. */
export function subscribeVaultSafety(): () => void {
  return onSnapshot(
    doc(getFirestoreDb(), 'vaultSafety', 'config'),
    (snap) => {
      const paused = snap.exists() && snap.data()?.depositsPaused === true
      useVaultStore.getState().setPosition({ depositsPaused: paused })
    },
    (err) => {
      console.warn('[Vault] safety subscribe failed', err)
    }
  )
}
