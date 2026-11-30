/**
 * Phase E — desk routing AI mandate helpers (pure).
 */

export type DeskLinkedBank = {
  id?: string
  country?: string
  bankName?: string
  accountHolderName?: string
  accountNumber?: string
  swiftBic?: string
  isDefault?: boolean
}

export type SplitLegInput = {
  amountZar: number
  /** Match caller's linkedBanks by id, or by last-4 / full account number. */
  linkedBankId?: string
  accountNumber?: string
}

export type ResolvedSplitLeg = {
  amountZar: number
  bank: DeskLinkedBank
  linkedBankId: string
}

export function normalizeAccountDigits(raw: string): string {
  return String(raw || '').replace(/\D/g, '')
}

export function linkedBankKey(bank: DeskLinkedBank, index: number): string {
  if (bank.id && String(bank.id).trim()) return String(bank.id).trim()
  const digits = normalizeAccountDigits(String(bank.accountNumber || ''))
  if (digits) return `acct_${digits.slice(-8)}`
  return `idx_${index}`
}

export function findLinkedBank(
  banks: DeskLinkedBank[],
  tip: { linkedBankId?: string; accountNumber?: string }
): DeskLinkedBank | null {
  if (!banks.length) return null
  const id = tip.linkedBankId ? String(tip.linkedBankId).trim() : ''
  if (id) {
    const byId = banks.find((b, i) => linkedBankKey(b, i) === id)
    if (byId) return byId
  }
  const want = normalizeAccountDigits(String(tip.accountNumber || ''))
  if (want) {
    const byAcct = banks.find((b) => {
      const digits = normalizeAccountDigits(String(b.accountNumber || ''))
      return digits === want || (want.length >= 4 && digits.endsWith(want))
    })
    if (byAcct) return byAcct
  }
  return null
}

export function resolveSplitLegs(
  banks: DeskLinkedBank[],
  legs: SplitLegInput[]
): { ok: true; legs: ResolvedSplitLeg[] } | { ok: false; error: string } {
  if (!Array.isArray(legs) || !legs.length) {
    return { ok: false, error: 'At least one payout leg is required' }
  }
  if (!banks.length) {
    return {
      ok: false,
      error: 'No verified bank accounts on file. Add one in the app first.',
    }
  }
  const resolved: ResolvedSplitLeg[] = []
  let total = 0
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i]!
    const amountZar = Math.round((Number(leg.amountZar) || 0) * 100) / 100
    if (!(amountZar > 0)) {
      return { ok: false, error: `Leg ${i + 1}: amountZar must be positive` }
    }
    const bank = findLinkedBank(banks, leg)
    if (!bank) {
      return {
        ok: false,
        error: `Leg ${i + 1}: destination is not a verified account on this desk`,
      }
    }
    if (!bank.accountNumber || !bank.accountHolderName) {
      return {
        ok: false,
        error: `Leg ${i + 1}: verified account is incomplete`,
      }
    }
    const idx = banks.indexOf(bank)
    resolved.push({
      amountZar,
      bank,
      linkedBankId: linkedBankKey(bank, idx >= 0 ? idx : i),
    })
    total += amountZar
  }
  if (!(total > 0)) {
    return { ok: false, error: 'Split total must be positive' }
  }
  return { ok: true, legs: resolved }
}
