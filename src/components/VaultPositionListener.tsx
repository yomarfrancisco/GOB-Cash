'use client'

import { useEffect } from 'react'
import { subscribeVaultPosition } from '@/lib/vault/subscribeVaultPosition'
import { subscribeEarnAgent } from '@/lib/vault/subscribeEarnAgent'

/** Sync Earn vault position + agent mandate from Firestore into client stores. */
export default function VaultPositionListener() {
  useEffect(() => {
    const unsubPosition = subscribeVaultPosition()
    const unsubAgent = subscribeEarnAgent()
    return () => {
      unsubPosition()
      unsubAgent()
    }
  }, [])
  return null
}
