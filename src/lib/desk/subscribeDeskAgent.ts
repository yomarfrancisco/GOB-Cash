'use client'

import { doc, onSnapshot } from 'firebase/firestore'
import { getFirebaseAuth, getFirestoreDb } from '@/lib/firebase'
import { inferAiClientKind } from '@/lib/desk/aiClientKind'
import { useRoutingAiStore } from '@/store/routingAi'
import { useEarnAgentStore } from '@/store/earnAgent'
import { useVaultStore } from '@/store/vault'
import { vaultCardAgentWallet } from '@/lib/vault/vaultCardAgentMode'
import { showVaultAgentModeToast } from '@/lib/vault/showVaultAgentModeToast'

/** Map Firestore desk/agent → routing AI UI state (+ vault card agent-mode toast). */
export function subscribeDeskAgent(): () => void {
  const auth = getFirebaseAuth()
  let unsubDoc: (() => void) | null = null
  /** Avoid re-firing the vault toast on every Firestore snapshot while connected. */
  let wasDeskConnected = false
  /** Skip toast on the first snapshot after attach (reload already connected). */
  let deskSnapPrimed = false

  const attach = (uid: string) => {
    unsubDoc?.()
    wasDeskConnected = false
    deskSnapPrimed = false
    unsubDoc = onSnapshot(
      doc(getFirestoreDb(), 'users', uid, 'desk', 'agent'),
      (snap) => {
        const data = snap.data() || {}
        const status = String(data.status || 'none')
        const store = useRoutingAiStore.getState()
        if (status === 'active' || status === 'paused') {
          const name = data.name == null ? null : String(data.name)
          const storedKind =
            data.clientKind === 'claude' ||
            data.clientKind === 'cursor' ||
            data.clientKind === 'chatgpt'
              ? data.clientKind
              : inferAiClientKind(name)
          const entering = deskSnapPrimed && !wasDeskConnected
          wasDeskConnected = true
          deskSnapPrimed = true
          store.setAiState('connected')
          store.setPairingExpiresAtMs(null)
          store.setAgentMeta({
            name,
            status: status as 'active' | 'paused',
            connectedAtMs: data.connectedAtMs == null ? null : Number(data.connectedAtMs) || null,
            keySuffix: data.keySuffix == null ? null : String(data.keySuffix),
            clientKind: storedKind,
          })
          // Part 27: desk connect → dark top toast + vault card agent mode.
          if (entering) {
            const earn = useEarnAgentStore.getState().agent
            const linked = useVaultStore.getState().position.linkedSolanaWallet
            showVaultAgentModeToast({
              clientKind: storedKind,
              name,
              wallet: vaultCardAgentWallet({
                earnAgent: earn,
                linkedSolanaWallet: linked,
              }),
            })
          }
        } else if (status === 'waiting') {
          wasDeskConnected = false
          deskSnapPrimed = true
          store.setAiState('waiting')
          const exp = data.pairingExpiresAtMs == null ? null : Number(data.pairingExpiresAtMs) || null
          store.setPairingExpiresAtMs(exp)
        } else {
          wasDeskConnected = false
          deskSnapPrimed = true
          // revoked / missing / none → show offer again after first paid-out
          store.setAiState('offered')
          store.setPairingExpiresAtMs(null)
          store.setLastPrompt(null)
          store.setAgentMeta({
            name: null,
            status: null,
            connectedAtMs: null,
            keySuffix: null,
            clientKind: 'unknown',
          })
        }
      },
      (err) => {
        console.warn('[subscribeDeskAgent]', err)
      }
    )
  }

  const unsubAuth = auth.onAuthStateChanged((user) => {
    unsubDoc?.()
    unsubDoc = null
    wasDeskConnected = false
    deskSnapPrimed = false
    if (user?.uid) attach(user.uid)
  })

  return () => {
    unsubAuth()
    unsubDoc?.()
  }
}
