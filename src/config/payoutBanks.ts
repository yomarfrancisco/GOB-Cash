export type PayoutBank = {
  name: string
  swift: string
  logo?: string
}

export const MOZAMBIQUE_PAYOUT_BANKS: PayoutBank[] = [
  { name: 'ABSA', swift: 'ABMZMZMA', logo: '/assets/banks/bank-absa.png' },
  { name: 'BCI', swift: 'CGDIMZMA', logo: '/assets/banks/bank-bci.png' },
  { name: 'FNB Mozambique', swift: 'FIRNMZMX', logo: '/assets/banks/bank-fnb.png' },
  { name: 'Millennium BIM', swift: 'BIMOMZMXXXX', logo: '/assets/banks/bank-bim.png' },
  { name: 'Moza Banco', swift: 'MOZAMZMA', logo: '/assets/banks/bank-moza.png' },
  { name: 'Nedbank', swift: 'UNICMZMX', logo: '/assets/banks/bank-nedbank.png' },
  { name: 'Standard Bank', swift: 'SBICMZMX', logo: '/assets/banks/bank-standard.png' },
  { name: 'Vista Bank', swift: 'VSTBMZMA', logo: '/assets/banks/bank-vista.png' },
]

export const SOUTH_AFRICA_PAYOUT_BANKS: PayoutBank[] = [
  { name: 'Absa', swift: 'ABSAZAJJ', logo: '/assets/banks/bank-absa.png' },
  { name: 'Capitec', swift: 'CABLZAJJ', logo: '/assets/banks/bank-generic.png' },
  { name: 'Discovery Bank', swift: 'DISCZAJJ', logo: '/assets/banks/bank-discovery.png' },
  { name: 'FNB', swift: 'FIRNZAJJ', logo: '/assets/banks/bank-fnb.png' },
  { name: 'Investec', swift: 'IVESZAJJ', logo: '/assets/banks/bank-investec.png' },
  { name: 'Nedbank', swift: 'NEDSZAJJ', logo: '/assets/banks/bank-nedbank.png' },
  { name: 'Standard Bank', swift: 'SBZAZAJJ', logo: '/assets/banks/bank-standard.png' },
  { name: 'TymeBank', swift: 'TYMBZAJJ', logo: '/assets/banks/bank-tyme.png' },
]

export function getPayoutBanks(country: 'Mozambique' | 'South Africa'): PayoutBank[] {
  return country === 'Mozambique' ? MOZAMBIQUE_PAYOUT_BANKS : SOUTH_AFRICA_PAYOUT_BANKS
}

export function findPayoutBank(country: 'Mozambique' | 'South Africa', bankName: string): PayoutBank | undefined {
  return getPayoutBanks(country).find((bank) => bank.name === bankName)
}
