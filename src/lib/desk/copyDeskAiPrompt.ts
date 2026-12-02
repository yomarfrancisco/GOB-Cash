'use client'

import { useNotificationStore } from '@/store/notifications'
import { useRoutingAiStore } from '@/store/routingAi'
import { createDeskAgentPairing } from '@/lib/desk/routingAgentClient'
import { DESK_ROUTING_AI_ENABLED } from '@/config/featureFlags'

const FRESH_MS = 30_000

/** Dedupe offer-sheet prefetch vs a fast Copy tap. */
let prefetchInflight: Promise<void> | null = null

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

/**
 * Warm a pairing code while the offer sheet is open so Copy can run
 * inside the tap gesture (iOS clipboard) without awaiting the network.
 */
export async function prefetchDeskAiPairing(): Promise<void> {
  if (!DESK_ROUTING_AI_ENABLED) return
  if (!needsNewPairing()) return
  if (prefetchInflight) return prefetchInflight
  prefetchInflight = (async () => {
    try {
      const store = useRoutingAiStore.getState()
      const res = await createDeskAgentPairing()
      store.setLastPrompt(res.prompt)
      store.setPairingExpiresAtMs(Number(res.expiresAtMs) || Date.now() + 15 * 60 * 1000)
    } catch {
      // Tap path will retry / surface the error.
    } finally {
      prefetchInflight = null
    }
  })()
  return prefetchInflight
}

/**
 * Create/reuse desk pairing prompt and copy it.
 * Set `advanceSheet: false` to keep the offer sheet up so UI can show “Copied” first.
 */
export async function copyDeskAiPrompt(opts?: {
  forceFresh?: boolean
  advanceSheet?: boolean
}): Promise<boolean> {
  const store = useRoutingAiStore.getState()
  const advanceSheet = opts?.advanceSheet !== false
  let prompt = store.lastPrompt

  try {
    // Finish any in-flight offer prefetch before deciding to mint again.
    if (prefetchInflight) await prefetchInflight
    prompt = useRoutingAiStore.getState().lastPrompt

    if (needsNewPairing(opts) && DESK_ROUTING_AI_ENABLED) {
      const res = await createDeskAgentPairing()
      prompt = res.prompt
      store.setLastPrompt(res.prompt)
      store.setPairingExpiresAtMs(Number(res.expiresAtMs) || Date.now() + 15 * 60 * 1000)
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

    const ok = await copyText(prompt || '')
    if (!ok) {
      // Pairing may already exist — keep prompt so the next tap is clipboard-only.
      useNotificationStore.getState().pushNotification({
        kind: 'payment_sent',
        title: 'Couldn’t copy yet',
        body: 'Tap Copy prompt again — the code is ready.',
        skipActivityStore: true,
        actor: { type: 'system', name: 'PAGA' },
      })
      return false
    }

    useNotificationStore.getState().pushNotification({
      kind: 'payment_sent',
      title: 'Prompt copied',
      body: 'Paste the prompt into Claude, Cursor, ChatGPT or OpenClaw.',
      skipActivityStore: true,
      actor: { type: 'system', name: 'PAGA' },
    })
    store.setAiState('waiting')
    if (advanceSheet) {
      store.setAiSheet('waiting')
    }
    return true
  } catch (err: unknown) {
    useNotificationStore.getState().pushNotification({
      kind: 'payment_sent',
      title: 'Could not start pairing',
      body: err instanceof Error ? err.message : 'Try again',
      skipActivityStore: true,
      actor: { type: 'system', name: 'PAGA' },
    })
    return false
  }
}
