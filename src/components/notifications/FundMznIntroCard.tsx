'use client'

import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import type { ActivityItem } from '@/store/activity'
import {
  buildFundPaymentReference,
  FUND_MZN_ACCOUNTS,
  indexForFundAccountNumber,
} from '@/lib/notifications/fundMznAccounts'
import { MZN_PER_ZAR, sellMznPerZar, zarToMzn } from '@/lib/mznZar'
import {
  formatDeskMajorMzn,
  formatDeskMinorZar,
} from '@/lib/desk/deskMoneyFormat'
import styles from './FundMznIntroCard.module.css'

export type FundIntroLocale = 'en' | 'pt'

const COPY = {
  en: {
    accountLabel: 'NIB',
    refPrefix: 'ref:',
    note: 'Always use the reference. The first time, we\u2019ll ask for your South African bank account. After that, payouts are automatic.',
    copied: 'Copied',
    copyAccount: 'Copy NIB',
    copyReference: 'Copy reference',
  },
  pt: {
    accountLabel: 'NIB',
    refPrefix: 'ref:',
    note: 'Use sempre a referência. Na primeira vez pedimos a sua conta bancária sul-africana. Depois disso, os pagamentos são automáticos.',
    copied: 'Copiado',
    copyAccount: 'Copiar NIB',
    copyReference: 'Copiar referência',
  },
} as const

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

function resolveWireAmounts(
  item: ActivityItem,
  sellMznPerZarProp: number | null
): { zar: number; mzn: number } {
  const liveSell =
    typeof sellMznPerZarProp === 'number' && sellMznPerZarProp > 0
      ? sellMznPerZar(sellMznPerZarProp)
      : sellMznPerZar(MZN_PER_ZAR)
  const zar =
    typeof item.fundTargetZar === 'number' && item.fundTargetZar > 0
      ? item.fundTargetZar
      : typeof item.amount?.value === 'number'
        ? item.amount.value
        : 0
  const mzn =
    typeof item.fundTargetMzn === 'number' && item.fundTargetMzn > 0
      ? item.fundTargetMzn
      : zarToMzn(zar, liveSell)
  return { zar, mzn }
}

export function FundMznIntroCard({
  item,
  locale: localeProp = 'en',
  onLocaleChange,
  sellMznPerZar: sellMznPerZarProp = null,
}: {
  item: ActivityItem
  locale?: FundIntroLocale
  onLocaleChange?: (locale: FundIntroLocale) => void
  sellMznPerZar?: number | null
}) {
  const isWire = item.routingAction === 'fund_wire'
  const [locale, setLocale] = useState<FundIntroLocale>(localeProp)
  const [accountIdx, setAccountIdx] = useState(() =>
    indexForFundAccountNumber(item.fundAccountNumber)
  )
  const [copiedKey, setCopiedKey] = useState<'account' | 'reference' | null>(null)

  useEffect(() => {
    setLocale(localeProp)
  }, [localeProp])

  // Locale is controlled from the shell PT chip.
  void onLocaleChange
  void sellMznPerZarProp

  const copy = COPY[locale]
  const selected = FUND_MZN_ACCOUNTS[accountIdx] || FUND_MZN_ACCOUNTS[0]
  const account = selected.nib
  const recipient = selected.recipient
  const bank = selected.bankShort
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

  const cycleAccount = () => {
    setAccountIdx((i) => (i + 1) % FUND_MZN_ACCOUNTS.length)
    setCopiedKey(null)
  }

  const markCopied = (key: 'account' | 'reference') => {
    setCopiedKey(key)
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500)
  }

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
        <h3 className={styles.watchTitle}>{bank}</h3>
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
      </section>

      <p className={styles.note}>{copy.note}</p>
    </div>
  )
}

export function fundIntroPrimaryLabel(locale: FundIntroLocale, watching: boolean): string {
  if (locale === 'pt') return watching ? 'A acompanhar a transferência' : 'Já enviei'
  return watching ? 'Watching for your transfer' : "I've sent it"
}

export function fundIntroTitle(locale: FundIntroLocale, item?: ActivityItem): string {
  if (item?.routingAction === 'fund_wire') {
    const { mzn } = resolveWireAmounts(item, null)
    if (mzn > 0) {
      return locale === 'pt'
        ? `Envie ${formatDeskMajorMzn(mzn)}.`
        : `Send ${formatDeskMajorMzn(mzn)}.`
    }
  }
  return locale === 'pt' ? 'Envie MZN aqui.' : 'Send MZN here.'
}

export function fundIntroLine(locale: FundIntroLocale, item?: ActivityItem): string {
  if (item?.routingAction === 'fund_wire') {
    const { zar } = resolveWireAmounts(item, null)
    if (zar > 0) {
      return locale === 'pt'
        ? `Recebe cerca de ${formatDeskMinorZar(zar)}.`
        : `You get about ${formatDeskMinorZar(zar)}.`
    }
  }
  return locale === 'pt'
    ? 'Os primeiros R100.000 por dia são instantâneos.'
    : 'The first R100,000 a day is instant.'
}
