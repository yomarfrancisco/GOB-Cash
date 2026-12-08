'use client'

import { useMemo, useState } from 'react'
import { desk_savePayoutAccountAndPay } from '@/lib/transactions/clientFunctions'
import { getPayoutBanks } from '@/config/payoutBanks'
import { bankTileForBankName } from '@/lib/activity/bankTiles'
import { CountryFlag, FLAG_ZA } from '@/components/notifications/DeskCorridorFlags'
import styles from './DeskPayoutAccountForm.module.css'

function formatZarBoard(n: number): string {
  const grouped = String(Math.round(Math.max(0, Number(n) || 0))).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    '\u00a0'
  )
  return `R${grouped}`
}

/** SA company-style names: Pty / Ltd / Lda / Inc / CC / Proprietary / Limited. */
function looksLikeCompanyName(raw: string): boolean {
  const name = raw.trim()
  if (name.length < 3) return false
  return /\b(pty|ltd|limited|lda|inc|incorporated|cc|proprietary)\b/i.test(name)
}

export function DeskPayoutAccountForm({ zarAmount }: { zarAmount: number }) {
  const saBanks = getPayoutBanks('South Africa')
  const [bankName, setBankName] = useState(saBanks[0]?.name || 'Capitec')
  const [accountHolderName, setAccountHolderName] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [autoPayout, setAutoPayout] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [holderError, setHolderError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const bankTile = useMemo(() => bankTileForBankName(bankName), [bankName])

  const onSave = async () => {
    if (saving) return
    setError(null)
    setHolderError(null)
    if (!looksLikeCompanyName(accountHolderName)) {
      setHolderError('Must be in your company’s name.')
      return
    }
    setSaving(true)
    try {
      const result = await desk_savePayoutAccountAndPay({
        bankName,
        accountHolderName,
        accountNumber,
        accountType: 'Business current',
        autoPayout,
      })
      if (!result.ok) {
        setError(
          result.skipped === 'invalid_fields'
            ? 'Check bank, account holder, and account number.'
            : `Could not pay out (${result.skipped || 'retry'}).`
        )
      }
    } catch (err) {
      const firebaseErr = err as { code?: string; message?: string; details?: unknown }
      const raw = String(firebaseErr?.message || '').trim()
      const looksGeneric = !raw || /^internal$/i.test(raw) || /^functions\/internal$/i.test(raw)
      setError(
        looksGeneric
          ? 'Payout failed — try again in a moment.'
          : raw.replace(/^functions\//, '')
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.form}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>
          <CountryFlag src={FLAG_ZA} label="South Africa" size={14} />
          <span>South Africa</span>
        </p>
        <h3 className={styles.title}>Your payout account</h3>

        <div className={styles.fields}>
          <label className={styles.field}>
            <span className={styles.label}>Bank</span>
            <div className={styles.bankField}>
              {bankTile ? (
                <img
                  className={styles.bankTile}
                  src={bankTile.src}
                  alt=""
                  width={24}
                  height={24}
                  draggable={false}
                />
              ) : null}
              <select
                className={styles.bankSelect}
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
              >
                {saBanks.map((bank) => (
                  <option key={bank.name} value={bank.name}>
                    {bank.name}
                  </option>
                ))}
              </select>
            </div>
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Account holder</span>
            <input
              className={[styles.input, holderError ? styles.inputError : ''].filter(Boolean).join(' ')}
              value={accountHolderName}
              onChange={(e) => {
                setAccountHolderName(e.target.value)
                if (holderError) setHolderError(null)
              }}
              placeholder="ECONOMETRICA (PTY) LTD"
              autoComplete="organization"
            />
            {holderError ? <span className={styles.fieldError}>{holderError}</span> : null}
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Account number</span>
            <input
              className={styles.input}
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value.replace(/[^\d\s]/g, ''))}
              inputMode="numeric"
              placeholder="1055902139"
              autoComplete="off"
            />
          </label>

          <div className={styles.autoRow}>
            <div className={styles.autoCopy}>
              <span className={styles.autoTitle}>Pay out automatically</span>
              <span className={styles.autoSub}>As soon as ZAR is liquid</span>
            </div>
            <button
              type="button"
              className={[styles.toggle, autoPayout ? styles.toggleOn : ''].filter(Boolean).join(' ')}
              aria-pressed={autoPayout}
              aria-label="Pay out automatically"
              onClick={() => setAutoPayout((v) => !v)}
            >
              <span className={styles.toggleKnob} />
            </button>
          </div>

          {error ? <p className={styles.error}>{error}</p> : null}
        </div>
      </div>

      <button
        type="button"
        className={styles.saveButton}
        disabled={saving}
        onClick={(event) => {
          event.stopPropagation()
          void onSave()
        }}
      >
        {saving ? 'Saving…' : `Save and pay out ${formatZarBoard(zarAmount)}`}
      </button>
    </div>
  )
}
