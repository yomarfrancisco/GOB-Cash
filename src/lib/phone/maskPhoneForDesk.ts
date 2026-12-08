/**
 * Desk display: "+258 84 ••• 4417" — country + national head, mask, last four.
 * Returns null when the string is not a usable E.164 phone.
 */
export function maskPhoneForDesk(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  const e164 = trimmed.startsWith('+')
    ? trimmed.replace(/[^\d+]/g, '')
    : `+${trimmed.replace(/\D/g, '')}`
  const m = e164.match(/^\+(\d{1,3})(\d{6,14})$/)
  if (!m) return null
  const cc = m[1]
  const national = m[2]
  const head = national.slice(0, 2)
  const tail = national.slice(-4)
  return `+${cc} ${head} \u2022\u2022\u2022 ${tail}`
}
