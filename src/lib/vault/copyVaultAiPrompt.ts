'use client'

import { useNotificationStore } from '@/store/notifications'
import { useEarnAgentStore } from '@/store/earnAgent'
import { useRoutingAiStore } from '@/store/routingAi'
import { createAgentPairing, revokeAgent } from '@/lib/vault/earnAgentClient'

const FRESH_MS = 30_000

function pairingStillFresh(expiresAtMs: number | null | undefined): boolean {
  return expiresAtMs != null && expiresAtMs - Date.now() >= FRESH_MS
}

async function copyText(value: string): Promise<boolean> {
  if (!value) return false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    // fall through
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = value
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '0'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    ta.setSelectionRange(0, ta.value.length)
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export type CopyVaultAiResult = {
  paired: boolean
  copied: boolean
  upgraded?: boolean
}

/** Clear vault waiting pairing and local waiting prompt. */
export async function cancelVaultAiWaiting(): Promise<void> {
  try {
    await revokeAgent()
  } catch {
    // Still clear local UI if revoke fails.
  }
  useEarnAgentStore.getState().setWaiting(null)
}

/**
 * Create/reuse vault agent pairing prompt and copy it.
 * Set `advanceSheet: false` to keep the offer sheet up for a “Copied” beat.
 */
export async function copyVaultAiPrompt(opts?: {
  forceFresh?: boolean
  advanceSheet?: boolean
}): Promise<CopyVaultAiResult> {
  const earn = useEarnAgentStore.getState()
  const sheet = useRoutingAiStore.getState()
  const advanceSheet = opts?.advanceSheet !== false
  let prompt = earn.waitingPrompt
  let upgraded = false

  try {
    const needsFresh =
      opts?.forceFresh ||
      !prompt ||
      !pairingStillFresh(earn.agent.pairingExpiresAtMs)

    if (needsFresh) {
      const res = await createAgentPairing()
      if (!res) {
        useNotificationStore.getState().pushNotification({
          kind: 'payment_sent',
          title: 'Could not start pairing',
          body: 'Try again in a moment.',
          skipActivityStore: true,
          actor: { type: 'system', name: 'PAGA' },
        })
        return { paired: false, copied: false }
      }
      prompt = res.prompt
      upgraded = Boolean(res.upgraded)
      if (res.upgraded) {
        if (res.agent) earn.setAgent(res.agent)
      } else if (res.code) {
        earn.setWaiting({ prompt: res.prompt, code: res.code })
        if (res.agent) earn.setAgent(res.agent)
      }
    }

    const copied = await copyText(prompt || '')

    if (advanceSheet) {
      sheet.setAiSheet(upgraded ? 'agent' : 'waiting')
    }

    if (copied) {
      useNotificationStore.getState().pushNotification({
        kind: 'payment_sent',
        title: 'Prompt copied',
        body: 'Paste into Cursor, OpenClaw or Claude.',
        skipActivityStore: true,
        actor: { type: 'system', name: 'PAGA' },
      })
    } else {
      useNotificationStore.getState().pushNotification({
        kind: 'payment_sent',
        title: 'Couldn’t copy yet',
        body: 'Tap Copy again — the code is ready.',
        skipActivityStore: true,
        actor: { type: 'system', name: 'PAGA' },
      })
    }

    return { paired: true, copied, upgraded }
  } catch (err: unknown) {
    useNotificationStore.getState().pushNotification({
      kind: 'payment_sent',
      title: 'Could not start pairing',
      body: err instanceof Error ? err.message : 'Try again',
      skipActivityStore: true,
      actor: { type: 'system', name: 'PAGA' },
    })
    return { paired: false, copied: false }
  }
}
