'use client'

import { onAuthStateChanged } from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { getFirebaseAuth, getFirestoreDb } from '@/lib/firebase'
import { EMPTY_EARN_AGENT, parseEarnAgent } from '@/lib/vault/earnAgent'
import { useEarnAgentStore } from '@/store/earnAgent'

/** Keep Zustand earn-agent state in sync with Firestore. */
export function subscribeEarnAgent(): () => void {
  const auth = getFirebaseAuth()
  let unsubDoc: (() => void) | null = null

  const attach = (uid: string) => {
    unsubDoc?.()
    unsubDoc = onSnapshot(
      doc(getFirestoreDb(), 'users', uid, 'vault', 'agent'),
      (snap) => {
        if (!snap.exists()) {
          useEarnAgentStore.getState().setAgent({ ...EMPTY_EARN_AGENT })
          return
        }
        const agent = parseEarnAgent(snap.data())
        useEarnAgentStore.getState().setAgent(agent)
        if (agent.status === 'active' || agent.status === 'paused') {
          useEarnAgentStore.getState().setWaiting(null)
        }
        if (agent.status === 'none' || agent.status === 'revoked') {
          useEarnAgentStore.getState().setWaiting(null)
        }
      },
      (err) => {
        console.warn('[Vault] agent subscribe failed', err)
      }
    )
  }

  const unsubAuth = onAuthStateChanged(auth, (user) => {
    unsubDoc?.()
    unsubDoc = null
    if (!user) {
      useEarnAgentStore.getState().reset()
      return
    }
    attach(user.uid)
  })

  return () => {
    unsubAuth()
    unsubDoc?.()
  }
}
