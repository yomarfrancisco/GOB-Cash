'use client'

import { doc, onSnapshot } from 'firebase/firestore'
import { getFirebaseAuth, getFirestoreDb } from '@/lib/firebase'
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
          store.setAiState('connected')
          store.setAgentMeta({
            name: data.name == null ? null : String(data.name),
            status: status as 'active' | 'paused',
            connectedAtMs: data.connectedAtMs == null ? null : Number(data.connectedAtMs) || null,
            keySuffix: data.keySuffix == null ? null : String(data.keySuffix),
          })
        } else if (status === 'waiting') {
          store.setAiState('waiting')
        } else {
          // revoked / missing / none → show offer again after first paid-out
          store.setAiState('offered')
          store.setAgentMeta({
            name: null,
            status: null,
            connectedAtMs: null,
            keySuffix: null,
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
