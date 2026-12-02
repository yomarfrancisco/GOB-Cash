'use client'

import { useEffect } from 'react'
import { subscribeVaultPosition } from '@/lib/vault/subscribeVaultPosition'
import { subscribeEarnAgent } from '@/lib/vault/subscribeEarnAgent'
import { subscribeVaultSafety } from '@/lib/vault/subscribeVaultSafety'
import { subscribeDeskAgent } from '@/lib/desk/subscribeDeskAgent'

/** Sync Earn vault + desk routing AI agent from Firestore into client stores. */
export default function VaultPositionListener() {
  useEffect(() => {
    const unsubPosition = subscribeVaultPosition()
    const unsubAgent = subscribeEarnAgent()
    const unsubSafety = subscribeVaultSafety()
    const unsubDesk = subscribeDeskAgent()
    return () => {
      unsubPosition()
      unsubAgent()
      unsubSafety()
      unsubDesk()
    }
  }, [])
  return null
}
