'use client'

import { doc, onSnapshot } from 'firebase/firestore'
import { getFirebaseAuth, getFirestoreDb } from '@/lib/firebase'
import { inferAiClientKind } from '@/lib/desk/aiClientKind'
import { useRoutingAiStore } from '@/store/routingAi'

/** Map Firestore desk/agent → routing AI UI state. */
export function subscribeDeskAgent(): () => void {
  const auth = getFirebaseAuth()
  let unsubDoc: (() => void) | null = null

  const attach = (uid: string) => {
    unsubDoc?.()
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
            data.clientKind === 'chatgpt' ||
            data.clientKind === 'openclaw'
              ? data.clientKind
              : inferAiClientKind(name)
          store.setAiState('connected')
          store.setPairingExpiresAtMs(null)
          store.setAgentMeta({
            name,
            status: status as 'active' | 'paused',
            connectedAtMs: data.connectedAtMs == null ? null : Number(data.connectedAtMs) || null,
            keySuffix: data.keySuffix == null ? null : String(data.keySuffix),
            clientKind: storedKind,
          })
        } else if (status === 'waiting') {
          store.setAiState('waiting')
          const exp = data.pairingExpiresAtMs == null ? null : Number(data.pairingExpiresAtMs) || null
          store.setPairingExpiresAtMs(exp)
        } else {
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
    if (user?.uid) attach(user.uid)
  })

  return () => {
    unsubAuth()
    unsubDoc?.()
  }
}
