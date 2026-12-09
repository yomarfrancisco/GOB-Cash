'use client'

import { getFirebaseApp } from '@/lib/firebase'
import { getFunctions, httpsCallable } from 'firebase/functions'

function functionsUsCentral() {
  return getFunctions(getFirebaseApp(), 'us-central1')
}

export async function createDeskAgentPairing(): Promise<{
  ok: boolean
  code: string | null
  prompt: string
  expiresAtMs: number | null
  upgraded?: boolean
  httpUrl?: string
  mcpUrl?: string
}> {
  const fn = httpsCallable(functionsUsCentral(), 'desk_createAgentPairing')
  const res = await fn({})
  return res.data as {
    ok: boolean
    code: string | null
    prompt: string
    expiresAtMs: number | null
    upgraded?: boolean
    httpUrl?: string
    mcpUrl?: string
  }
}

export async function revokeDeskAgent(): Promise<void> {
  const fn = httpsCallable(functionsUsCentral(), 'desk_revokeAgent')
  await fn({})
}

export async function setDeskAgentStatus(status: 'active' | 'paused'): Promise<void> {
  const fn = httpsCallable(functionsUsCentral(), 'desk_setAgentStatus')
  await fn({ status })
}
