'use client'

import { getFunctions, httpsCallable } from 'firebase/functions'
import { getFirebaseApp } from '@/lib/firebase'
import type { EarnAgentMandate, EarnAgentState } from './earnAgent'
import { parseEarnAgent } from './earnAgent'

function functionsUsCentral() {
  return getFunctions(getFirebaseApp(), 'us-central1')
}

export async function createAgentPairing(): Promise<{
  code: string | null
  prompt: string
  expiresAtMs: number | null
  wallet: string
  agent: EarnAgentState
  upgraded?: boolean
} | null> {
  try {
    const fn = httpsCallable(functionsUsCentral(), 'vault_createAgentPairing')
    const res = await fn({})
    const data = res.data as {
      code?: string | null
      prompt?: string
      expiresAtMs?: number | null
      wallet?: string
      agent?: unknown
      upgraded?: boolean
    }
    if (!data.prompt) return null
    // Upgrade path: already paired — prompt only, no new code.
    if (data.upgraded) {
      return {
        code: null,
        prompt: String(data.prompt),
        expiresAtMs: null,
        wallet: String(data.wallet || ''),
        agent: parseEarnAgent(data.agent),
        upgraded: true,
      }
    }
    if (!data.code || !data.expiresAtMs) return null
    return {
      code: String(data.code),
      prompt: String(data.prompt),
      expiresAtMs: Number(data.expiresAtMs),
      wallet: String(data.wallet || ''),
      agent: parseEarnAgent(data.agent),
      upgraded: false,
    }
  } catch (err) {
    console.warn('[Vault] createAgentPairing failed', err)
    return null
  }
}

export async function setAgentStatus(status: 'active' | 'paused'): Promise<EarnAgentState | null> {
  try {
    const fn = httpsCallable(functionsUsCentral(), 'vault_setAgentStatus')
    const res = await fn({ status })
    const data = res.data as { agent?: unknown }
    return data.agent ? parseEarnAgent(data.agent) : null
  } catch (err) {
    console.warn('[Vault] setAgentStatus failed', err)
    return null
  }
}

export async function revokeAgent(): Promise<EarnAgentState | null> {
  try {
    const fn = httpsCallable(functionsUsCentral(), 'vault_revokeAgent')
    const res = await fn({})
    const data = res.data as { agent?: unknown }
    return data.agent ? parseEarnAgent(data.agent) : null
  } catch (err) {
    console.warn('[Vault] revokeAgent failed', err)
    return null
  }
}

export async function updateAgentMandate(
  patch: Partial<EarnAgentMandate>
): Promise<EarnAgentState | null> {
  try {
    const fn = httpsCallable(functionsUsCentral(), 'vault_updateAgentMandate')
    const res = await fn(patch)
    const data = res.data as { agent?: unknown }
    return data.agent ? parseEarnAgent(data.agent) : null
  } catch (err) {
    console.warn('[Vault] updateAgentMandate failed', err)
    return null
  }
}

/** Rewrite pending SIWS domain/uri to this page origin before Phantom sign. */
export async function alignPendingSiwsOrigin(origin: string): Promise<EarnAgentState | null> {
  const fn = httpsCallable(functionsUsCentral(), 'vault_alignPendingSiwsOrigin')
  const res = await fn({ origin })
  const data = res.data as { agent?: unknown }
  return data.agent ? parseEarnAgent(data.agent) : null
}

/** Complete a pending agent SIWS challenge after Phantom signMessage in-app. */
export async function completePendingSiws(params: {
  signature: string
  address?: string
}): Promise<{ ok: boolean; agent: EarnAgentState | null; result: Record<string, unknown> }> {
  const fn = httpsCallable(functionsUsCentral(), 'vault_completePendingSiws')
  const res = await fn(params)
  const data = (res.data || {}) as { agent?: unknown; ok?: boolean } & Record<string, unknown>
  return {
    ok: data.ok !== false,
    agent: data.agent ? parseEarnAgent(data.agent) : null,
    result: data,
  }
}
