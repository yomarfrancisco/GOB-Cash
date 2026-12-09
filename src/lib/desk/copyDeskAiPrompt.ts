'use client'

import { useNotificationStore } from '@/store/notifications'
import { useRoutingAiStore } from '@/store/routingAi'
import {
  createDeskAgentPairing,
  revokeDeskAgent,
} from '@/lib/desk/routingAgentClient'
import { DESK_ROUTING_AI_ENABLED } from '@/config/featureFlags'

const FRESH_MS = 30_000

function pairingStillFresh(expiresAtMs: number | null | undefined): boolean {
  return expiresAtMs != null && expiresAtMs - Date.now() >= FRESH_MS
}

/** Clipboard write with textarea fallback (helps after async work / older WebKit). */
async function copyText(value: string): Promise<boolean> {
  if (!value) return false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    // fall through to execCommand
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

function needsNewPairing(opts?: { forceFresh?: boolean }): boolean {
  if (!DESK_ROUTING_AI_ENABLED) return false
  if (opts?.forceFresh) return true
  const { lastPrompt, pairingExpiresAtMs } = useRoutingAiStore.getState()
  if (!lastPrompt) return true
  return !pairingStillFresh(pairingExpiresAtMs)
}

export type CopyDeskAiResult = {
  /** Pairing exists / UI should be waiting. */
  paired: boolean
  /** Clipboard write succeeded. */
  copied: boolean
  /** Already connected — prompt is an upgrade/focus refresh, not a new code. */
  upgraded?: boolean
}

/** Clear a waiting pairing on the server and reset local AI offer state. */
export async function cancelDeskAiWaiting(): Promise<void> {
  try {
    await revokeDeskAgent()
  } catch {
    // Still clear local UI if revoke fails (offline / already none).
  }
  useRoutingAiStore.getState().disconnect()
}

/**
 * Create/reuse desk pairing prompt and copy it.
 * Set `advanceSheet: false` to keep the offer sheet up so UI can show “Copied” first.
 *
 * Important: do not prefetch pairing on sheet open — that writes status=waiting to
 * Firestore and subscribeDeskAgent will keep the UI stuck in waiting.
 */
export async function copyDeskAiPrompt(opts?: {
  forceFresh?: boolean
  advanceSheet?: boolean
}): Promise<CopyDeskAiResult> {
  const store = useRoutingAiStore.getState()
  const advanceSheet = opts?.advanceSheet !== false
  let prompt = store.lastPrompt

  let upgraded = false
  try {
    if (needsNewPairing(opts) && DESK_ROUTING_AI_ENABLED) {
      const res = await createDeskAgentPairing()
      prompt = res.prompt
      upgraded = Boolean(res.upgraded)
      store.setLastPrompt(res.prompt)
      if (res.upgraded) {
        store.setPairingExpiresAtMs(null)
      } else {
        store.setPairingExpiresAtMs(Number(res.expiresAtMs) || Date.now() + 15 * 60 * 1000)
      }
    } else if (!prompt) {
      if (!DESK_ROUTING_AI_ENABLED) {
        prompt =
          'Desk routing AI is temporarily disabled. Set NEXT_PUBLIC_DESK_ROUTING_AI=1 to enable.'
      } else {
        prompt =
          'Connect to PAGA as my routing desk AI. (Mock waiting — enable live pairing for a real code.)'
        store.setPairingExpiresAtMs(Date.now() + 15 * 60 * 1000)
      }
      store.setLastPrompt(prompt)
    }

    const copied = await copyText(prompt || '')

    if (upgraded) {
      if (advanceSheet) store.setAiSheet('agent')
    } else {
      // Pairing is live on the server once created — mirror that in UI even if clipboard failed.
      store.setAiState('waiting')
      if (advanceSheet) store.setAiSheet('waiting')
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
