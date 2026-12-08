'use client'

import { useEffect } from 'react'
import { subscribeToActivityEvents } from '@/lib/activity/activityEvents'
import { DEPOSIT_CREDITED_KIND } from '@/lib/depositProofActivity'
import { useAuthStore } from '@/store/auth'
import { useNotificationStore } from '@/store/notifications'
import { latestLiquidityActivityAt, useActivityUnreadStore } from '@/store/activityUnread'
import {
  tx_sendMyMonthlySettlementStatement,
  tx_sendMyWeeklySettlementStatement,
  admin_ensureConversionRoutingTest,
} from '@/lib/transactions/clientFunctions'
import { AGENT_UID } from '@/types/transactions'
import { getFirebaseAuth } from '@/lib/firebase'
import { DESK_TEAM, deskAgentFor } from '@/lib/desk/threadModel'
import {
  hasRoutingInstructionToasted,
  markRoutingInstructionToasted,
} from '@/lib/notifications/routingToastDedupe'
import type { ActivityItem } from '@/store/activity'

const DROPDOWN_KINDS = new Set([
  'BANK_TRANSFER_CONFIRMED',
  'EXTERNAL_DEPOSIT_CONFIRMED',
  DEPOSIT_CREDITED_KIND,
  'WEEKLY_SETTLEMENT_STATEMENT',
  'MONTHLY_SETTLEMENT_STATEMENT',
  'CONVERSION_ROUTING_INSTRUCTION',
  'EN_ROUTE_BOOKED',
  'EN_ROUTE_CLEARED',
  'VAULT_USDC_RECEIVED',
])
const DEPOSIT_AVATAR = '/assets/avatar - profile (4).png'
const WITHDRAW_AVATAR = '/assets/avatar - profile (2).png'
const SA_LIAISON_AVATAR = DESK_TEAM.leo.avatar
const REWARDS_MANAGER_AVATAR = '/assets/bear_square.jpg'
const toastedWeeklyIds = new Set<string>()
const toastedVaultIds = new Set<string>()

function toastVaultFunded(id: string, title: string, body?: string) {
  if (!id || toastedVaultIds.has(id)) return
  toastedVaultIds.add(id)
  useNotificationStore.getState().pushNotification({
    id,
    kind: 'ai_trade',
    title,
    body,
    skipActivityStore: true,
    actor: {
      type: 'ai_manager',
      avatar: REWARDS_MANAGER_AVATAR,
      name: 'Rewards Manager',
    },
    routeOnTap: '/?desk=1',
    deskMode: 'earn',
  })
}

function toastWeeklyStatement(id: string, title: string, body?: string) {
  if (!id || toastedWeeklyIds.has(id)) return
  toastedWeeklyIds.add(id)
  useNotificationStore.getState().pushNotification({
    id,
    kind: 'proof_of_payment',
    title,
    body,
    actor: {
      type: 'ai_manager',
      avatar: SA_LIAISON_AVATAR,
      name: DESK_TEAM.leo.name,
    },
    routeOnTap: '/?desk=1',
  })
}

function toastRoutingInstruction(
  id: string,
  title: string,
  body?: string,
  item?: Pick<ActivityItem, 'kind' | 'title' | 'routingAction' | 'deskSpeaker' | 'deskStep'>
) {
  if (!id || hasRoutingInstructionToasted(id)) return
  markRoutingInstructionToasted(id)
  const who = DESK_TEAM[deskAgentFor(item || { title, routingAction: undefined })]
  useNotificationStore.getState().pushNotification({
    id,
    kind: 'ai_trade',
    title,
    body,
    // The rich canonical card is the Firestore activityEvent. Keep this as a
    // dropdown only; otherwise a thin ai_trade shadow is persisted to the feed.
    skipActivityStore: true,
    actor: {
      type: 'ai_manager',
      avatar: who.avatar,
      name: who.name,
    },
    routeOnTap: '/?desk=1',
    autoDismissMs: 15000,
  })
}

export default function ActivityEventsListener() {
  const isAuthed = useAuthStore((s) => s.isAuthed)

  useEffect(() => {
    if (!isAuthed) return

    const unsubscribe = subscribeToActivityEvents(
      (items) => {
        useActivityUnreadStore.getState().syncLatest(latestLiquidityActivityAt(items))
      },
      {
        onNew: (items) => {
          const pushNotification = useNotificationStore.getState().pushNotification
          for (const item of items) {
            if (!item.kind || !DROPDOWN_KINDS.has(item.kind)) continue
            if (
              item.kind === 'WEEKLY_SETTLEMENT_STATEMENT' ||
              item.kind === 'MONTHLY_SETTLEMENT_STATEMENT'
            ) {
              toastWeeklyStatement(item.id, item.title, item.body)
              continue
            }
            if (item.kind === 'VAULT_USDC_RECEIVED') {
              toastVaultFunded(
                item.id,
                item.dropdownTitle || item.title,
                item.dropdownBody || item.body
              )
              continue
            }
            if (
              item.kind === 'CONVERSION_ROUTING_INSTRUCTION' ||
              item.kind === 'EN_ROUTE_BOOKED' ||
              item.kind === 'EN_ROUTE_CLEARED'
            ) {
              if (item.routingRevision) continue
              if (item.routingAction === 'advice' || item.routingAction === 'proposal') continue
              // Thin EN_ROUTE book/clear without a desk step stay off the dropdown.
              if (
                (item.kind === 'EN_ROUTE_BOOKED' || item.kind === 'EN_ROUTE_CLEARED') &&
                !(typeof item.deskStep === 'number' && item.deskStep >= 1 && item.deskStep <= 6)
              ) {
                continue
              }
              toastRoutingInstruction(
                item.id,
                item.dropdownTitle || item.title,
                item.dropdownBody || item.body,
                item
              )
              continue
            }
            const isWithdraw = item.kind === 'BANK_TRANSFER_CONFIRMED'
            pushNotification({
              id: item.id,
              kind: isWithdraw ? 'zar_withdrawn' : 'mzn_deposited',
              title: item.title,
              body: item.body,
              actor: {
                type: 'ai_manager',
                avatar: isWithdraw ? WITHDRAW_AVATAR : DEPOSIT_AVATAR,
                name: 'Ama',
              },
              routeOnTap: '/?desk=1',
            })
          }
        },
      }
    )

    const timer = window.setTimeout(() => {
      const uid = getFirebaseAuth().currentUser?.uid
      if (uid === AGENT_UID) {
        void admin_ensureConversionRoutingTest()
          .then((result) => {
            if (!result.started || !result.activityEventId) return
            toastRoutingInstruction(
              result.activityEventId,
              result.dropdownTitle || `Conversion Cycle ${result.cycleNumber}`,
              result.dropdownBody
            )
          })
          .catch((error) => {
            console.warn('[ConversionRouting] Test not started', error)
          })
      }
      void tx_sendMyWeeklySettlementStatement()
        .then((result) => {
          if (!result.posted) return
          toastWeeklyStatement(
            result.periodId,
            'Weekly settlement statement',
            `${result.conversionCount} conversion${result.conversionCount === 1 ? '' : 's'}`
          )
        })
        .catch((error) => {
          console.warn('[WeeklySettlement] Statement not posted', error)
        })
      void tx_sendMyMonthlySettlementStatement()
        .then((result) => {
          if (!result.posted) return
          toastWeeklyStatement(
            result.periodId,
            'Monthly settlement statement',
            `${result.conversionCount} conversion${result.conversionCount === 1 ? '' : 's'}`
          )
        })
        .catch((error) => {
          console.warn('[MonthlySettlement] Statement not posted', error)
        })
    }, 800)

    return () => {
      unsubscribe()
      window.clearTimeout(timer)
    }
  }, [isAuthed])

  return null
}
