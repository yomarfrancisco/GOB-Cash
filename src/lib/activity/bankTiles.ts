/** Brand-tile bank icons (Part 49.2) for the desk feed. */
export type BankTileId =
  | 'FNB'
  | 'MOZA'
  | 'BIM'
  | 'SBM'
  | 'BCI'
  | 'ABSA'
  | 'VISTA'
  | 'CAP'
  | 'POS'
  | 'NEDBANK'

const BANK = {
  fnb: '/assets/banks/bank-fnb.png',
  moza: '/assets/banks/bank-moza.png',
  bim: '/assets/banks/bank-bim.png',
  standard: '/assets/banks/bank-standard.png',
  bci: '/assets/banks/bank-bci.png',
  absa: '/assets/banks/bank-absa.png',
  nedbank: '/assets/banks/bank-nedbank.png',
  generic: '/assets/banks/bank-generic.png',
} as const

/** Kept for grouped-feed compatibility. */
export const BANK_TILES = {
  FNB: BANK.fnb,
  Capitec: BANK.generic,
  Moza: BANK.moza,
  POS: BANK.generic,
} as const

export type BankTile = {
  id: BankTileId
  label: string
  acronym: string
  src: string
}

/** Match bank-feed titles to Part 49.2 brand tiles. */
export function bankTileForTitle(title: string | undefined | null): BankTile | null {
  if (!title) return null
  const m = title.match(
    /^(?:Bank\s*[·.•]\s*)?(FNB(?:\s+MZ)?|Capitec|Moza|BIM|SBM|Standard(?:\s+Bank)?|Nedbank|BCI|ABSA|Vista(?:\s+Bank)?|POS)\b/i
  )
  if (!m) return null
  const raw = m[1].trim()
  if (/^capitec$/i.test(raw)) {
    return { id: 'CAP', label: 'Capitec', acronym: 'CAP', src: BANK.generic }
  }
  if (/^moza$/i.test(raw)) {
    return { id: 'MOZA', label: 'Moza', acronym: 'MOZA', src: BANK.moza }
  }
  if (/^bim$/i.test(raw)) {
    return { id: 'BIM', label: 'BIM', acronym: 'BIM', src: BANK.bim }
  }
  if (/^(sbm|standard(?:\s+bank)?)$/i.test(raw)) {
    return { id: 'SBM', label: 'Standard', acronym: 'SBM', src: BANK.standard }
  }
  if (/^nedbank$/i.test(raw)) {
    return { id: 'NEDBANK', label: 'Nedbank', acronym: 'NED', src: BANK.nedbank }
  }
  if (/^bci$/i.test(raw)) {
    return { id: 'BCI', label: 'BCI', acronym: 'BCI', src: BANK.bci }
  }
  if (/^absa$/i.test(raw)) {
    return { id: 'ABSA', label: 'Absa', acronym: 'ABSA', src: BANK.absa }
  }
  if (/^vista(?:\s+bank)?$/i.test(raw)) {
    return { id: 'VISTA', label: 'Vista', acronym: 'VISTA', src: BANK.generic }
  }
  if (/^pos$/i.test(raw)) {
    return { id: 'POS', label: 'POS', acronym: 'POS', src: BANK.generic }
  }
  return {
    id: 'FNB',
    label: /^FNB\s+MZ$/i.test(raw) ? 'FNB MZ' : 'FNB',
    acronym: 'FNB',
    src: BANK.fnb,
  }
}

export function bankTileForItem(item: { title?: string; routingAction?: string }): BankTile | null {
  return bankTileForTitle(item.title)
}

/** Part 49.2 tile for a bank name (payout form / route stub). */
export function bankTileForBankName(bankName: string | undefined | null): BankTile | null {
  const name = String(bankName || '').trim()
  if (!name) return null
  const fromTitle = bankTileForTitle(`Bank · ${name}`)
  if (fromTitle) return fromTitle
  if (/^discovery/i.test(name)) {
    return { id: 'POS', label: 'Discovery', acronym: 'DIS', src: BANK.generic }
  }
  if (/^investec/i.test(name)) {
    return { id: 'POS', label: 'Investec', acronym: 'INV', src: BANK.generic }
  }
  if (/^tyme/i.test(name)) {
    return { id: 'POS', label: 'TymeBank', acronym: 'TYME', src: BANK.generic }
  }
  return { id: 'POS', label: name, acronym: name.slice(0, 3).toUpperCase(), src: BANK.generic }
}
