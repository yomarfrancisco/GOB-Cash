/**
 * Day-1 funding accounts shown on the desk fund tile.
 * Tap the stack to cycle. References follow WOLF{BANK}{YYYYMMDD}{seq}.
 */

export type FundMznAccount = {
  id: 'MOZA' | 'FNB' | 'BIM' | 'STANDARD'
  /** Short label on the casing / peek (acronym where helpful). */
  bankShort: string
  bankFull: string
  recipient: string
  /** Primary number shown under NIB (account or NIB digits). */
  nib: string
  /** Prefix used in payment references, e.g. MOZA → WOLFMOZA… */
  refCode: string
}

export const FUND_MZN_ACCOUNTS: FundMznAccount[] = [
  {
    id: 'MOZA',
    bankShort: 'MOZA',
    bankFull: 'Moza Banco',
    recipient: 'WOLF DIGITAL, LDA.',
    nib: '4841111710001',
    refCode: 'MOZA',
  },
  {
    id: 'FNB',
    bankShort: 'FNB',
    bankFull: 'FNB Mozambique',
    recipient: 'BRICS AI, EI',
    nib: '001400004829002310141',
    refCode: 'FNB',
  },
  {
    id: 'BIM',
    bankShort: 'BIM',
    bankFull: 'Millennium BIM',
    recipient: 'YGOR OMAR FRANCISCO',
    nib: '000100000125482294457',
    refCode: 'BIM',
  },
  {
    id: 'STANDARD',
    bankShort: 'Standard',
    bankFull: 'Standard Bank',
    recipient: 'GESTAO DA IND NAC DE VIDROS LDA',
    nib: '000301170437590101592',
    refCode: 'STD',
  },
]

export function buildFundPaymentReference(refCode: string, now = new Date()): string {
  const code = String(refCode || 'MOZA')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'MOZA'
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  const seq = String((Date.now() % 900) + 100)
  return `WOLF${code}${y}${m}${d}${seq}`
}

export function indexForFundAccountNumber(accountNumber?: string | null): number {
  const digits = String(accountNumber || '').replace(/\s/g, '')
  if (!digits) return 0
  const idx = FUND_MZN_ACCOUNTS.findIndex(
    (a) => a.nib.replace(/\s/g, '') === digits || a.nib.replace(/\s/g, '').endsWith(digits) || digits.endsWith(a.nib.replace(/\s/g, '').slice(-13))
  )
  return idx >= 0 ? idx : 0
}
