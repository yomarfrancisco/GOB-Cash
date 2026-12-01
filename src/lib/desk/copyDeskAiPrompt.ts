'use client'

import { useNotificationStore } from '@/store/notifications'
import { useRoutingAiStore } from '@/store/routingAi'
import { createDeskAgentPairing } from '@/lib/desk/routingAgentClient'
import { DESK_ROUTING_AI_ENABLED } from '@/config/featureFlags'

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

/** Copy desk pairing prompt and flip UI to waiting. */
export async function copyDeskAiPrompt(opts?: { forceFresh?: boolean }): Promise<boolean> {
  const store = useRoutingAiStore.getState()
  const { lastPrompt, pairingExpiresAtMs, aiState } = store
  let prompt = lastPrompt
  const needFresh =
    Boolean(opts?.forceFresh) ||
    (DESK_ROUTING_AI_ENABLED &&
      (aiState !== 'waiting' ||
        !prompt ||
        (pairingExpiresAtMs != null && pairingExpiresAtMs - Date.now() < 30_000)))

  try {
    if (needFresh && DESK_ROUTING_AI_ENABLED) {
      const res = await createDeskAgentPairing()
      prompt = res.prompt
      store.setLastPrompt(res.prompt)
      store.setPairingExpiresAtMs(Number(res.expiresAtMs) || Date.now() + 15 * 60 * 1000)
    } else if (!prompt) {
      if (!DESK_ROUTING_AI_ENABLED) {
        prompt =
          'Desk routing AI is temporarily disabled. Set NEXT_PUBLIC_DESK_ROUTING_AI=1 to enable.'
      } else {
        // Mock / ?ai=waiting without a live code — still copy a placeholder.
        prompt =
          'Connect to PAGA as my routing desk AI. (Mock waiting — enable live pairing for a real code.)'
        store.setPairingExpiresAtMs(Date.now() + 15 * 60 * 1000)
      }
    }

    const ok = await copyText(prompt || '')
    if (!ok) return false

    useNotificationStore.getState().pushNotification({
      kind: 'payment_sent',
      title: 'Prompt copied',
      body: 'Paste the prompt into Claude, Cursor, ChatGPT or OpenClaw.',
      skipActivityStore: true,
      actor: { type: 'system', name: 'PAGA' },
    })
    store.setAiState('waiting')
    store.setAiSheet('waiting')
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
