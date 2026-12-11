/**
 * Landing signup phone countries.
 * Table is generated from round-world flags + ITU dial codes.
 */

import {
  WORLD_PHONE_COUNTRIES,
  WORLD_PHONE_ORDER,
  type WorldPhoneCountry,
} from './worldPhoneCountries.generated'

export type LandingPhoneCountry = string

export type LandingPhoneCountryMeta = WorldPhoneCountry

export const LANDING_PHONE_STORAGE_KEY = 'paga.landingPhoneCountry'

/** Corridor first, then the rest A–Z. */
export const LANDING_PHONE_ORDER: LandingPhoneCountry[] = WORLD_PHONE_ORDER

export const LANDING_PHONE_CORRIDOR: LandingPhoneCountry[] = ['MZ', 'ZA']

export const LANDING_PHONE_COUNTRIES: Record<string, LandingPhoneCountryMeta> =
  WORLD_PHONE_COUNTRIES

const SUPPORTED = new Set<string>(LANDING_PHONE_ORDER)

export function isLandingPhoneCountry(
  value: string | null | undefined
): value is LandingPhoneCountry {
  return Boolean(value && SUPPORTED.has(value.toUpperCase()))
}

/** Dial codes longest-first so +258 wins over +2 and +27 over +2 / +1. */
const DIAL_MATCHERS = LANDING_PHONE_ORDER.map((iso2) => ({
  iso2,
  digits: LANDING_PHONE_COUNTRIES[iso2].dial.replace(/\D/g, ''),
})).sort((a, b) => {
  if (b.digits.length !== a.digits.length) return b.digits.length - a.digits.length
  const rank = (iso2: string) => (iso2 === 'US' ? 0 : iso2 === 'CA' ? 1 : 2)
  return rank(a.iso2) - rank(b.iso2)
})

export function formatLandingNationalDigits(
  iso2: LandingPhoneCountry,
  digits: string
): string {
  const meta = LANDING_PHONE_COUNTRIES[iso2]
  if (!meta) return digits
  if (meta.dial === '+1') {
    if (digits.length <= 3) return digits
    if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
  }
  if (iso2 === 'MU') {
    if (digits.length <= 1) return digits
    if (digits.length <= 4) return `${digits.slice(0, 1)} ${digits.slice(1)}`
    return `${digits.slice(0, 1)} ${digits.slice(1, 4)} ${digits.slice(4)}`
  }
  if (digits.length <= 2) return digits
  if (digits.length <= 5) return `${digits.slice(0, 2)} ${digits.slice(2)}`
  return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`
}

export function normalizeLandingNational(
  iso2: LandingPhoneCountry,
  rawDigits: string
): string {
  const meta = LANDING_PHONE_COUNTRIES[iso2]
  if (!meta) return rawDigits.replace(/\D/g, '')
  let national = rawDigits.replace(/\D/g, '')
  if (meta.stripLeadingZero && national.startsWith('0')) {
    national = national.slice(1)
  }
  if (meta.dial === '+1' && national.length === 11 && national.startsWith('1')) {
    national = national.slice(1)
  }
  return national.slice(0, meta.maxDigits)
}

/**
 * If pasted/typed value includes a supported country code, return that country
 * and the remaining national digits. Otherwise null.
 */
export function parseLandingPhonePaste(
  raw: string
): { iso2: LandingPhoneCountry; national: string } | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  const hasPlus = trimmed.includes('+') || /^\s*\+/.test(trimmed)
  const digits = trimmed.replace(/\D/g, '')
  if (!digits) return null

  for (const { iso2, digits: dialDigits } of DIAL_MATCHERS) {
    if (!digits.startsWith(dialDigits)) continue
    const rest = digits.slice(dialDigits.length)
    const looksInternational =
      hasPlus ||
      dialDigits.length >= 3 ||
      rest.length >= LANDING_PHONE_COUNTRIES[iso2].maxDigits - 1
    if (!looksInternational) continue
    if (rest.length === 0 && !hasPlus) continue
    return {
      iso2,
      national: normalizeLandingNational(iso2, rest),
    }
  }
  return null
}

export function readStoredLandingPhoneCountry(): LandingPhoneCountry | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(LANDING_PHONE_STORAGE_KEY)
    return isLandingPhoneCountry(raw) ? raw!.toUpperCase() : null
  } catch {
    return null
  }
}

export function storeLandingPhoneCountry(iso2: LandingPhoneCountry): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LANDING_PHONE_STORAGE_KEY, iso2)
  } catch {
    // private mode / quota
  }
}

/**
 * Prefer IP country, then last used, then device region / timezone, else Mozambique.
 */
export function resolveDefaultLandingPhoneCountry(
  ipCountry?: string | null
): LandingPhoneCountry {
  if (ipCountry && isLandingPhoneCountry(ipCountry)) {
    return ipCountry.toUpperCase()
  }

  const stored = readStoredLandingPhoneCountry()
  if (stored) return stored

  if (typeof window !== 'undefined') {
    try {
      const lang = navigator.language || navigator.languages?.[0] || ''
      const region =
        (typeof Intl !== 'undefined' && 'Locale' in Intl
          ? new Intl.Locale(lang).region
          : null) ||
        (lang.includes('-') ? lang.split('-')[1] : null) ||
        null
      if (region && isLandingPhoneCountry(region.toUpperCase())) {
        return region.toUpperCase()
      }
    } catch {
      // ignore
    }

    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
      if (tz === 'Africa/Maputo' || tz === 'Indian/Mayotte') return 'MZ'
      if (tz === 'Africa/Johannesburg') return 'ZA'
      if (tz === 'Africa/Maseru') return 'LS'
      if (tz === 'Africa/Blantyre') return 'MW'
      if (tz === 'Indian/Mauritius') return 'MU'
      if (tz === 'Africa/Windhoek') return 'NA'
      if (tz === 'Africa/Lusaka') return 'ZM'
      if (tz === 'Africa/Harare') return 'ZW'
      if (tz.startsWith('America/')) return 'US'
      if (tz.startsWith('Europe/London')) return 'GB'
    } catch {
      // ignore
    }
  }

  return 'MZ'
}
