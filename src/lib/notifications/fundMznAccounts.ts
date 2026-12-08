/**
 * Day-1 funding accounts for the desk fund tile.
 * Tap the tile (outside copy controls) to cycle.
 */

export type FundMznAccount = {
  id: 'MOZA' | 'FNB' | 'BIM' | 'STANDARD'
  bankShort: string
  bankFull: string
  /** Part 49.2 brand-tile file stem under /assets/banks/bank-{key}.png */
  tileKey: 'moza' | 'fnb' | 'bim' | 'standard' | 'generic'
  recipient: string
  nib: string
  refCode: string
}

export function fundAccountBrandTileSrc(account: Pick<FundMznAccount, 'tileKey'>): string {
  const key = account.tileKey || 'generic'
  return `/assets/banks/bank-${key}.png`
}

export const FUND_MZN_ACCOUNTS: FundMznAccount[] = [
  {
    id: 'MOZA',
    bankShort: 'MOZA',
    bankFull: 'Moza Banco',
    tileKey: 'moza',
    recipient: 'WOLF DIGITAL, LDA.',
    nib: '000800006256068410128',
    refCode: 'MOZA',
  },
  {
    id: 'FNB',
    bankShort: 'FNB',
    bankFull: 'FNB Mozambique',
    tileKey: 'fnb',
    recipient: 'BRICS AI, EI',
    nib: '001400004829002310141',
    refCode: 'FNB',
  },
  {
    id: 'BIM',
    bankShort: 'BIM',
    bankFull: 'Millennium BIM',
    tileKey: 'bim',
    recipient: 'YGOR OMAR FRANCISCO',
    nib: '000100000125482294457',
    refCode: 'BIM',
  },
  {
    id: 'STANDARD',
    bankShort: 'Standard',
    bankFull: 'Standard Bank',
    tileKey: 'standard',
    recipient: 'GESTAO DA IND NAC DE VIDROS LDA',
    nib: '000301170437590101592',
    refCode: 'STD',
  },
]

export function buildFundPaymentReference(refCode: string, now = new Date()): string {
  const code =
    String(refCode || 'MOZA')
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
  const idx = FUND_MZN_ACCOUNTS.findIndex((a) => {
    const nib = a.nib.replace(/\s/g, '')
    return nib === digits || nib.endsWith(digits) || digits.endsWith(nib.slice(-13))
  })
  return idx >= 0 ? idx : 0
}
