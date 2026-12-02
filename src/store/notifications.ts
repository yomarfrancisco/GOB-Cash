import { create } from 'zustand'
import { useActivityStore } from './activity'
import { joinActionAndReason } from '@/lib/notifications/formatReason'
import { resolveAvatarForActor } from '@/lib/notifications/identityResolver'

export type NotificationKind =
  | 'payment_sent'
  | 'payment_delivered'
  | 'payment_received'
  | 'proof_of_payment'
  | 'mzn_deposited'
  | 'zar_withdrawn'
  | 'request_sent'
  | 'payment_failed'
  | 'refund'
  | 'ai_trade'
  | 'mode-change'
  | 'transfer'
  | 'sponsorship'

// New identity-based actor type
export type ActorIdentity =
  | { type: 'user'; id?: string; avatar?: string; name?: string }
  | { type: 'ai_manager'; id?: string; avatar?: string; name?: string }
  | { type: 'co_op'; id?: string; avatar?: string; name?: string }
  | { type: 'member'; id?: string; avatar?: string; name?: string; handle?: string }
  | { type: 'system'; id?: string; avatar?: string; name?: string }

// Legacy actor type for backward compatibility
type LegacyActor = { type: 'ai' | 'user'; avatarUrl?: string }

// Migration helper to convert legacy actors to new identity format
export const migrateLegacyActor = (
  actor?: ActorIdentity | LegacyActor
): ActorIdentity | undefined => {
  if (!actor) return undefined

  // Already new style
  if (
    actor.type === 'user' ||
    actor.type === 'ai_manager' ||
    actor.type === 'co_op' ||
    actor.type === 'member' ||
    actor.type === 'system'
  ) {
    return actor as ActorIdentity
  }

  // Legacy style
  const legacy = actor as LegacyActor
  if (legacy.type === 'ai') {
    return {
      type: 'ai_manager',
      avatar: legacy.avatarUrl ?? '/assets/benjamin_grey_square.png',
      name: 'Routing Manager',
    }
  }

  // legacy.type === 'user'
  return {
    type: 'user',
    avatar: legacy.avatarUrl,
    name: 'You',
  }
}

export type NotificationItem = {
  id: string // uuid
  kind: NotificationKind
  title: string // e.g., "Payment sent", "Payment received", "Payment failed", "AI adjustment completed"
  body?: string // detail line (non-bold) - kept for backward compatibility
  action?: string // e.g., "Shifted R250 to stable assets."
  reason?: string // e.g., "Fragility increased in crypto markets; preserving purchasing power."
  amount?: {
    // optional: for later Transactions page
    currency: 'MZN' | 'ZAR' | 'USDT' | 'USDC'
    value: number // positive for inflow, negative for outflow
  }
  direction?: 'up' | 'down' // inflow/outflow (for Transactions derivation)
  actor?: ActorIdentity | LegacyActor // Supports both new and legacy formats
  map?: {
    lat: number
    lng: number
    markerId?: string
  }
  timestamp: number // ms since epoch
  routeOnTap?: string // e.g., '/transactions' or deep link
  hasKycLink?: boolean
  autoDismissMs?: number
  /** When set, open the Phantom desk in this chrome mode on tap. */
  deskMode?: 'desk' | 'earn'
  /** Dark top toast (e.g. vault agent-mode switch) — same shape as default toasts. */
  tone?: 'default' | 'dark'
}

type NotificationState = {
  notifications: NotificationItem[]
  pushNotification: (
    item: Omit<NotificationItem, 'id' | 'timestamp'> & {
      id?: string
      /** Dropdown-only notices whose canonical copy already lives in Firestore. */
      skipActivityStore?: boolean
    }
  ) => void
  dismissNotification: (id: string) => void
  clearNotifications: () => void
}

export const useNotificationStore = create<NotificationState>((set) => ({
  notifications: [],
  pushNotification: (item) => {
    const { skipActivityStore = false, ...notificationInput } = item
    // Migrate legacy actor to new identity format
    const migratedActor = migrateLegacyActor(notificationInput.actor)
    const avatarUrl = resolveAvatarForActor(migratedActor)
    const actorWithAvatar = migratedActor
      ? { ...migratedActor, avatar: migratedActor.avatar || avatarUrl }
      : migratedActor

    const notification: NotificationItem = {
      ...notificationInput,
      actor: actorWithAvatar,
      id: notificationInput.id || crypto.randomUUID(),
      timestamp: Date.now(),
    }
    set((state) => ({
      notifications: [...state.notifications, notification].slice(-10), // Keep max 10 in queue
    }))

    // Firestore routing events are already subscribed into the activity feed.
    // Persisting their dropdown copy here creates a thin duplicate that survives
    // after Planned events are purged.
    if (skipActivityStore) return

    // Also add standalone notifications to activity store.
    const activityStore = useActivityStore.getState()
    // Get detail text using the same formatter as notifications
    const detail = getNotificationDetail(notification)
    const activityActor = actorWithAvatar
      ? {
          type: actorWithAvatar.type === 'ai_manager' ? ('ai' as const) : ('user' as const),
          avatarUrl,
        }
      : { type: 'user' as const, avatarUrl }
    
    try {
      activityStore.add({
        id: notification.id,
        kind: notification.kind,
        actor: activityActor,
        title: notification.title,
        body: detail || undefined,
        amount: notification.amount
          ? {
              currency: notification.amount.currency,
              value: Math.abs(notification.amount.value),
              sign: notification.amount.value >= 0 ? 'credit' : 'debit',
            }
          : undefined,
        createdAt: notification.timestamp,
        routeOnTap: notification.routeOnTap,
        ...(notification.hasKycLink ? { hasKycLink: true } : {}),
      })
    } catch (error) {
      console.warn('[Notification] Activity persist failed; drop-down still shown.', error)
    }
  },
  dismissNotification: (id) => {
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    }))
  },
  clearNotifications: () => {
    set({ notifications: [] })
  },
}))

/**
 * Get notification detail text from action, reason, or body
 * Prefers explicit body; else joins action + reason with proper punctuation
 */
export function getNotificationDetail(n: NotificationItem): string {
  // Prefer explicit body
  if (n.body) return n.body

  // Join action + reason with proper punctuation (no ". —" sequences)
  if (n.action && n.reason) {
    return joinActionAndReason(n.action, n.reason)
  }

  // Fallback to whichever is available
  return n.action || n.reason || ''
}

