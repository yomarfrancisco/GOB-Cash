'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { useEarnAgentStore } from '@/store/earnAgent'
import { alignPendingSiwsOrigin, completePendingSiws } from '@/lib/vault/earnAgentClient'
import { phantomProviderAvailable, phantomSignSiwsMessage } from '@/lib/vault/phantomSiws'
import { useNotificationStore } from '@/store/notifications'
import { shortenSolanaAddress } from '@/lib/vault/solanaPayUrl'
import styles from './SignPhantomSiwsSheet.module.css'

function siwsDomainFromMessage(message: string): string {
  const line = String(message || '').split('\n')[0] || ''
  const cut = line.indexOf(' wants you to sign in')
  return cut > 0 ? line.slice(0, cut) : ''
}

function actionLabel(action: string | null | undefined): string {
  const a = String(action || '')
  if (a === 'register_agent_wallet') return 'Register agent wallet'
  if (a === 'deposit_instructions') return 'Create deposit intent'
  if (a === 'supply' || a === 'commit_to_cycle') return 'Commit to cycle'
  if (a === 'cancel_offer' || a === 'withdraw_commitment') return 'Cancel offer'
  if (a === 'request_redemption') return 'Request redemption'
  if (a === 'request_withdrawal') return 'Request withdrawal'
  return a || 'Approve agent action'
}

/** In-app Phantom sign for vault agent SIWS challenges. */
export function SignPhantomSiwsSheet() {
  const agent = useEarnAgentStore((s) => s.agent)
  const setAgent = useEarnAgentStore((s) => s.setAgent)
  const pending = agent.pendingSiws
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dismissedKey, setDismissedKey] = useState<string | null>(null)

  const pendingKey = pending
    ? `${pending.expiresAtMs}:${pending.message.slice(0, 48)}`
    : null

  useEffect(() => {
    if (pendingKey && dismissedKey && pendingKey !== dismissedKey) {
      setDismissedKey(null)
    }
  }, [pendingKey, dismissedKey])

  if (!pending || !pendingKey || dismissedKey === pendingKey) return null

  const walletShort = pending.address
    ? shortenSolanaAddress(pending.address)
    : null

  const onSign = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      if (!phantomProviderAvailable()) {
        throw new Error(
          'Phantom not available here. Open https://www.mozpaga.xyz in Chrome/Brave with Phantom, or Phantom’s in-app browser.'
        )
      }
      let message = pending.message
      const pageHost = window.location.host
      if (siwsDomainFromMessage(message) !== pageHost) {
        const aligned = await alignPendingSiwsOrigin(window.location.origin)
        const nextMessage = aligned?.pendingSiws?.message
        if (!nextMessage) {
          throw new Error('Could not align the sign-in message with this page. Try again.')
        }
        if (aligned) setAgent(aligned)
        message = nextMessage
      }
      const signed = await phantomSignSiwsMessage(message)
      if (pending.address && signed.address !== pending.address) {
        throw new Error(
          `Wrong Phantom account. Switch to ${walletShort || 'the agent wallet'} and try again.`
        )
      }
      const res = await completePendingSiws({
        signature: signed.signature,
        address: signed.address,
      })
      if (res.agent) setAgent(res.agent)
      useNotificationStore.getState().pushNotification({
        kind: 'payment_sent',
        title: 'Signed with Phantom',
        body: actionLabel(pending.action),
        skipActivityStore: true,
        actor: { type: 'system', name: 'PAGA' },
      })
      setDismissedKey(pendingKey)
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: string }).message || '')
          : ''
      setError(msg || 'Could not sign. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.scrim} role="presentation">
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="siws-sign-title"
        onClick={(e) => e.stopPropagation()}
      >
        <p className={styles.eyebrow}>Vault agent</p>
        <h2 className={styles.title} id="siws-sign-title">
          Sign with Phantom
        </h2>
        <p className={styles.body}>
          Your agent proposed an action. Approve it here — Phantom will open a sign prompt. No keys
          leave your wallet.
        </p>
        <div className={styles.meta}>
          <div>
            <span className={styles.metaStrong}>{actionLabel(pending.action)}</span>
          </div>
          {walletShort ? <div>Wallet {walletShort}</div> : null}
          {pending.statement ? <div>{pending.statement}</div> : null}
        </div>
        {error ? <p className={styles.error}>{error}</p> : null}
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.secondary}
            disabled={busy}
            onClick={() => setDismissedKey(pendingKey)}
          >
            Later
          </button>
          <button
            type="button"
            className={styles.primary}
            disabled={busy}
            onClick={() => void onSign()}
          >
            <Image
              src="/assets/phantom-icon.png"
              alt=""
              width={18}
              height={18}
              className={styles.phantomIcon}
              unoptimized
            />
            {busy ? 'Waiting…' : 'Sign with Phantom'}
          </button>
        </div>
      </div>
    </div>
  )
}
