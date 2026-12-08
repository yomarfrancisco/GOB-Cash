'use client'

import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { onAuthStateChanged } from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import type { ActivityItem } from '@/store/activity'
import {
  buildFundPaymentReference,
  FUND_MZN_ACCOUNTS,
  fundAccountBrandTileSrc,
  indexForFundAccountNumber,
  type FundMznAccount,
} from '@/lib/notifications/fundMznAccounts'
import {
  fundIntroLine,
  fundIntroPrimaryLabel,
  fundIntroTitle,
  formatFundIntroInstantCap,
  resolveWireAmounts,
  type FundIntroCopyOpts,
  type FundIntroLocale,
} from '@/lib/notifications/fundIntroCopy'
import {
  formatDeskMajorMzn,
  formatDeskMinorZar,
} from '@/lib/desk/deskMoneyFormat'
import { maskPhoneForDesk } from '@/lib/phone/maskPhoneForDesk'
import { getFirebaseAuth, getFirestoreDb } from '@/lib/firebase'
import styles from './FundMznIntroCard.module.css'

const SMS_ICON = '/assets/icons/icon-sms-muted.png'

export type { FundIntroLocale, FundIntroCopyOpts }
export {
  fundIntroLine,
  fundIntroPrimaryLabel,
  fundIntroTitle,
  formatFundIntroInstantCap,
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

const COPY = {
  en: {
    accountLabel: 'NIB',
    refPrefix: 'ref:',
    noteLead: 'Always use the reference. We\u2019ll SMS',
    noteTail: 'as soon as it lands.',
    noteNoPhone: 'Always use the reference. We\u2019ll SMS you as soon as it lands.',
    copied: 'Copied',
    copyAccount: 'Copy NIB',
    copyReference: 'Copy reference',
  },
  pt: {
    accountLabel: 'NIB',
    refPrefix: 'ref:',
    noteLead: 'Use sempre a referência. Enviamos SMS para',
    noteTail: 'assim que chegar.',
    noteNoPhone: 'Use sempre a referência. Enviamos SMS assim que chegar.',
    copied: 'Copiado',
    copyAccount: 'Copiar NIB',
    copyReference: 'Copiar referência',
  },
} as const

export function FundMznIntroCard({
  item,
  locale: localeProp = 'en',
  onLocaleChange,
  sellMznPerZar: sellMznPerZarProp = null,
  accountIdx: accountIdxProp,
  onAccountIdxChange,
  hasPayoutAccount = false,
}: {
  item: ActivityItem
  locale?: FundIntroLocale
  onLocaleChange?: (locale: FundIntroLocale) => void
  sellMznPerZar?: number | null
  accountIdx?: number
  onAccountIdxChange?: (idx: number) => void
  hasPayoutAccount?: boolean
}) {
  const isWire = item.routingAction === 'fund_wire'
  const [locale, setLocale] = useState<FundIntroLocale>(localeProp)
  const [internalIdx, setInternalIdx] = useState(() =>
    indexForFundAccountNumber(item.fundAccountNumber)
  )
  const controlled = typeof accountIdxProp === 'number'
  const accountIdx = controlled ? accountIdxProp : internalIdx
  const [copiedKey, setCopiedKey] = useState<'account' | 'reference' | null>(null)
  const [maskedPhone, setMaskedPhone] = useState<string | null>(null)

  useEffect(() => {
    setLocale(localeProp)
  }, [localeProp])

  useEffect(() => {
    let cancelled = false
    const auth = getFirebaseAuth()

    const resolveMasked = async (uid: string | undefined, authPhone: string | null | undefined) => {
      const fromAuth = maskPhoneForDesk(authPhone)
      if (fromAuth) {
        if (!cancelled) setMaskedPhone(fromAuth)
        return
      }
      if (!uid) {
        if (!cancelled) setMaskedPhone(null)
        return
      }
      try {
        const snap = await getDoc(doc(getFirestoreDb(), 'users', uid))
        const data = snap.data() || {}
        const fromDoc =
          maskPhoneForDesk(
            (data.phoneE164 as string | undefined) ||
              (data.phoneNumber as string | undefined) ||
              (data.phone as string | undefined)
          ) || null
        if (!cancelled) setMaskedPhone(fromDoc)
      } catch {
        if (!cancelled) setMaskedPhone(null)
      }
    }

    void resolveMasked(auth.currentUser?.uid, auth.currentUser?.phoneNumber)
    return onAuthStateChanged(auth, (user) => {
      void resolveMasked(user?.uid, user?.phoneNumber)
    })
  }, [])

  // Locale is controlled from the shell PT chip.
  void onLocaleChange
  void sellMznPerZarProp
  void hasPayoutAccount

  const copy = COPY[locale]
  const selected: FundMznAccount = FUND_MZN_ACCOUNTS[accountIdx] || FUND_MZN_ACCOUNTS[0]
  const account = selected.nib
  const recipient = selected.recipient
  const [referencesById] = useState(() => {
    const map: Record<string, string> = {}
    for (const a of FUND_MZN_ACCOUNTS) {
      map[a.id] = buildFundPaymentReference(a.refCode)
    }
    return map
  })
  const existingMozaRef =
    item.paymentReference ||
    item.deskLedgerRows?.find((row) => /^reference$/i.test(row.label))?.value ||
    ''
  const reference =
    selected.id === 'MOZA' && existingMozaRef
      ? existingMozaRef
      : referencesById[selected.id] || buildFundPaymentReference(selected.refCode)

  const { zar: wireZar, mzn: wireMzn } = resolveWireAmounts(item, sellMznPerZarProp)

  const setAccountIdx = (next: number) => {
    if (controlled) onAccountIdxChange?.(next)
    else setInternalIdx(next)
  }

  const cycleAccount = () => {
    setAccountIdx((accountIdx + 1) % FUND_MZN_ACCOUNTS.length)
    setCopiedKey(null)
  }

  const markCopied = (key: 'account' | 'reference') => {
    setCopiedKey(key)
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500)
  }

  const tileSrc = fundAccountBrandTileSrc(selected)

  return (
    <div className={styles.root}>
      {isWire ? (
        <p className={styles.body}>
          {locale === 'pt' ? (
            <>
              Envie <strong>{formatDeskMajorMzn(wireMzn)}</strong> para a conta abaixo para financiar
              cerca de <strong>{formatDeskMinorZar(wireZar)}</strong>.
            </>
          ) : (
            <>
              Send <strong>{formatDeskMajorMzn(wireMzn)}</strong> to the account below to fund about{' '}
              <strong>{formatDeskMinorZar(wireZar)}</strong>.
            </>
          )}
        </p>
      ) : null}

      <section
        className={`${styles.watch} ${styles.fundTile}`}
        aria-label={`${selected.bankFull}. Tap to switch funding account.`}
        onClick={cycleAccount}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            cycleAccount()
          }
        }}
        role="button"
        tabIndex={0}
      >
        <div className={styles.bankLabel}>
          <img
            className={styles.bankTile}
            src={tileSrc}
            alt=""
            width={26}
            height={26}
            draggable={false}
          />
          <span className={styles.bankName}>{selected.bankFull}</span>
        </div>
        <div className={styles.transferPanel}>
          <div className={styles.transferBlock}>
            <div className={styles.transferLabel}>{copy.accountLabel}</div>
            <button
              type="button"
              className={styles.transferValueRow}
              aria-label={copiedKey === 'account' ? copy.copied : copy.copyAccount}
              onClick={(event) => {
                event.stopPropagation()
                void copyText(account).then((ok) => {
                  if (ok) markCopied('account')
                })
              }}
            >
              <span className={styles.transferValue}>{account}</span>
              {copiedKey === 'account' ? (
                <Check className={styles.copyIcon} size={16} strokeWidth={2.4} aria-hidden />
              ) : (
                <Copy className={styles.copyIcon} size={16} strokeWidth={2.25} aria-hidden />
              )}
            </button>
            <div className={styles.transferName}>{recipient}</div>
          </div>

          <button
            type="button"
            className={styles.referenceChip}
            aria-label={copiedKey === 'reference' ? copy.copied : copy.copyReference}
            onClick={(event) => {
              event.stopPropagation()
              void copyText(reference).then((ok) => {
                if (ok) markCopied('reference')
              })
            }}
          >
            <span className={styles.referencePrefix}>{copy.refPrefix}</span>
            <span className={styles.referenceValue}>{reference}</span>
            {copiedKey === 'reference' ? (
              <Check className={styles.copyIconDark} size={16} strokeWidth={2.4} aria-hidden />
            ) : (
              <Copy className={styles.copyIconDark} size={16} strokeWidth={2.25} aria-hidden />
            )}
          </button>
        </div>

        <div className={styles.noteRow}>
          {/* Finished SMS tile — shape/colour baked in; do not restyle. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={styles.smsIcon}
            src={SMS_ICON}
            alt=""
            width={32}
            height={32}
            draggable={false}
          />
          <p className={styles.note}>
            {maskedPhone ? (
              <>
                {copy.noteLead}{' '}
                <strong className={styles.notePhone}>{maskedPhone}</strong>{' '}
                {copy.noteTail}
              </>
            ) : (
              copy.noteNoPhone
            )}
          </p>
        </div>
      </section>
    </div>
  )
}
