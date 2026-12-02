'use client'

import { useNotificationStore } from '@/store/notifications'
import {
  displayAiClientName,
  type AiClientKind,
} from '@/lib/desk/aiClientKind'
import { shortenWalletForToast } from '@/lib/vault/vaultCardAgentMode'

export function agentAvatarForKind(kind: AiClientKind): string {
  if (kind === 'claude') return '/assets/agents/claude.png'
  if (kind === 'cursor') return '/assets/agents/cursor.png'
  if (kind === 'chatgpt') return '/assets/agents/chatgpt.jpg'
  if (kind === 'openclaw') return '/assets/agents/logo-openclaw.png'
  return '/assets/benjamin_grey_square.png'
}

/** Part 27 — same top-toast format as others; dark + connected AI avatar. */
export function showVaultAgentModeToast(params: {
  clientKind?: AiClientKind
  name?: string | null
  wallet?: string | null
}) {
  const kind = params.clientKind || 'unknown'
  const label = displayAiClientName(kind, params.name)
  const short = shortenWalletForToast(params.wallet)
  useNotificationStore.getState().pushNotification({
    kind: 'mode-change',
    title: "Now showing your agent's wallet",
    body: `${label} · ${short}`,
    skipActivityStore: true,
    tone: 'dark',
    autoDismissMs: 3000,
    actor: {
      type: 'ai_manager',
      name: label,
      avatar: agentAvatarForKind(kind),
    },
  })
}
