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
  | 'DISCOVERY'
  | 'INVESTEC'
  | 'TYME'

const BANK = {
  fnb: '/assets/banks/bank-fnb.png',
  moza: '/assets/banks/bank-moza.png',
  bim: '/assets/banks/bank-bim.png',
  standard: '/assets/banks/bank-standard.png',
  bci: '/assets/banks/bank-bci.png',
  absa: '/assets/banks/bank-absa.png',
  nedbank: '/assets/banks/bank-nedbank.png',
  vista: '/assets/banks/bank-vista.png',
  discovery: '/assets/banks/bank-discovery.png',
  investec: '/assets/banks/bank-investec.png',
  tyme: '/assets/banks/bank-tyme.png',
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

function tile(
  id: BankTileId,
  label: string,
  acronym: string,
  src: string
): BankTile {
  return { id, label, acronym, src }
}

/** Match bank-feed titles to Part 49.2 brand tiles. */
export function bankTileForTitle(title: string | undefined | null): BankTile | null {
  if (!title) return null
  const m = title.match(
    /^(?:Bank\s*[·.•]\s*)?(FNB(?:\s+MZ)?|Capitec|Moza|BIM|SBM|Standard(?:\s+Bank)?|Nedbank|BCI|ABSA|Vista(?:\s+Bank)?|Discovery(?:\s+Bank)?|Investec|Tyme(?:Bank)?|POS)\b/i
  )
  if (!m) return null
  const raw = m[1].trim()
  if (/^capitec$/i.test(raw)) {
    return tile('CAP', 'Capitec', 'CAP', BANK.generic)
  }
  if (/^moza$/i.test(raw)) {
    return tile('MOZA', 'Moza', 'MOZA', BANK.moza)
  }
  if (/^bim$/i.test(raw)) {
    return tile('BIM', 'BIM', 'BIM', BANK.bim)
  }
  if (/^(sbm|standard(?:\s+bank)?)$/i.test(raw)) {
    return tile('SBM', 'Standard', 'SBM', BANK.standard)
  }
  if (/^nedbank$/i.test(raw)) {
    return tile('NEDBANK', 'Nedbank', 'NED', BANK.nedbank)
  }
  if (/^bci$/i.test(raw)) {
    return tile('BCI', 'BCI', 'BCI', BANK.bci)
  }
  if (/^absa$/i.test(raw)) {
    return tile('ABSA', 'Absa', 'ABSA', BANK.absa)
  }
  if (/^vista(?:\s+bank)?$/i.test(raw)) {
    return tile('VISTA', 'Vista', 'VISTA', BANK.vista)
  }
  if (/^discovery(?:\s+bank)?$/i.test(raw)) {
    return tile('DISCOVERY', 'Discovery', 'DIS', BANK.discovery)
  }
  if (/^investec$/i.test(raw)) {
    return tile('INVESTEC', 'Investec', 'INV', BANK.investec)
  }
  if (/^tyme(?:bank)?$/i.test(raw)) {
    return tile('TYME', 'TymeBank', 'TYME', BANK.tyme)
  }
  if (/^pos$/i.test(raw)) {
    return tile('POS', 'POS', 'POS', BANK.generic)
  }
  return tile(
    'FNB',
    /^FNB\s+MZ$/i.test(raw) ? 'FNB MZ' : 'FNB',
    'FNB',
    BANK.fnb
  )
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
  if (/^millennium/i.test(name)) {
    return tile('BIM', 'BIM', 'BIM', BANK.bim)
  }
  if (/^fnb/i.test(name)) {
    return tile('FNB', 'FNB', 'FNB', BANK.fnb)
  }
  if (/^discovery/i.test(name)) {
    return tile('DISCOVERY', 'Discovery', 'DIS', BANK.discovery)
  }
  if (/^investec/i.test(name)) {
    return tile('INVESTEC', 'Investec', 'INV', BANK.investec)
  }
  if (/^tyme/i.test(name)) {
    return tile('TYME', 'TymeBank', 'TYME', BANK.tyme)
  }
  return tile('POS', name, name.slice(0, 3).toUpperCase(), BANK.generic)
}
