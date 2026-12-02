'use client'

import { getFunctions, httpsCallable } from 'firebase/functions'
import { getFirebaseApp } from '@/lib/firebase'
import { useNotificationStore } from '@/store/notifications'

export const VAULT_WITHDRAW_REQUEST_EVENT = 'gob:vault-withdraw-request'

/**
 * @deprecated Prefer requestVaultUsdcWithdrawal(). Kept so old listeners can
 * be removed without crashing if a stale event fires.
 */
export function requestVaultWithdrawFlow() {
  void requestVaultUsdcWithdrawal()
}

/** Part 27 Stage 2 — withdraw idle/offered USDC to the deposit wallet. */
export async function requestVaultUsdcWithdrawal(amountUsdc?: number): Promise<boolean> {
  try {
    const fn = httpsCallable(getFunctions(getFirebaseApp(), 'us-central1'), 'vault_requestUsdcWithdrawal')
    const res = await fn(amountUsdc != null ? { amountUsdc } : {})
    const data = res.data as {
      amountUsdc?: number
      expectedByLabel?: string
      status?: string
    }
    const amt =
      typeof data.amountUsdc === 'number'
        ? data.amountUsdc.toLocaleString('en-US', {
            maximumFractionDigits: 2,
          })
        : '…'
    const when = data.expectedByLabel || '24 hours'
    useNotificationStore.getState().pushNotification({
      kind: 'payment_sent',
      title:
        data.status === 'processing'
          ? `Withdrawing $${amt}`
          : `Withdrawal of $${amt} arrives by ${when}`,
      body:
        data.status === 'processing'
          ? 'Treasury can pay now — you’ll see Paid when the Solana transfer lands.'
          : 'USDC returns only to the wallet that deposited.',
      skipActivityStore: true,
      actor: { type: 'system', name: 'PAGA' },
    })
    return true
  } catch (err: unknown) {
    const message =
      err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: string }).message || '')
        : ''
    useNotificationStore.getState().pushNotification({
      kind: 'payment_failed',
      title: 'Couldn’t withdraw',
      body: message.replace(/^Firebase:\s*/i, '').replace(/\s*\(.*\)\s*$/, '') || 'Try again',
      skipActivityStore: true,
      actor: { type: 'system', name: 'PAGA' },
    })
    return false
  }
}
