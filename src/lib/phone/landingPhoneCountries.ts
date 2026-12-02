/**
 * Landing signup phone countries (Part 26 country picker).
 */

export type LandingPhoneCountry =
  | 'MZ'
  | 'ZA'
  | 'LS'
  | 'MW'
  | 'MU'
  | 'NA'
  | 'US'
  | 'ZM'
  | 'ZW'

export type LandingPhoneCountryMeta = {
  iso2: LandingPhoneCountry
  dial: string
  flag: string
  placeholder: string
  maxDigits: number
  label: string
  /** Signup headline currency plural, e.g. "Meticais" → "Meticais in." */
  headlineIn: string
  /** Second line currency plural; defaults to Rand when omitted. */
  headlineOut?: string
  /** Strip a leading trunk 0 from national digits before E.164. */
  stripLeadingZero?: boolean
}

export const LANDING_PHONE_STORAGE_KEY = 'paga.landingPhoneCountry'

/** Corridor first, then the rest A–Z. */
export const LANDING_PHONE_ORDER: LandingPhoneCountry[] = [
  'MZ',
  'ZA',
  'LS',
  'MW',
  'MU',
  'NA',
  'US',
  'ZM',
  'ZW',
]

export const LANDING_PHONE_CORRIDOR: LandingPhoneCountry[] = ['MZ', 'ZA']

export const LANDING_PHONE_COUNTRIES: Record<LandingPhoneCountry, LandingPhoneCountryMeta> =
  {
    MZ: {
      iso2: 'MZ',
      dial: '+258',
      flag: '/assets/mozambique.png',
      placeholder: '84 123 4567',
      maxDigits: 9,
      label: 'Mozambique',
      headlineIn: 'Meticais',
    },
    ZA: {
      iso2: 'ZA',
      dial: '+27',
      flag: '/assets/south-africa.png',
      placeholder: '82 123 4567',
      maxDigits: 9,
      label: 'South Africa',
      // Corridor pitch stays Meticais→Rand; “Rand in. Rand out.” reads broken.
      headlineIn: 'Meticais',
      stripLeadingZero: true,
    },
    LS: {
      iso2: 'LS',
      dial: '+266',
      flag: '/assets/lesotho.png',
      placeholder: '58 123 456',
      maxDigits: 8,
      label: 'Lesotho',
      headlineIn: 'Maloti',
      stripLeadingZero: true,
    },
    MW: {
      iso2: 'MW',
      dial: '+265',
      flag: '/assets/malawi.png',
      placeholder: '99 123 4567',
      maxDigits: 9,
      label: 'Malawi',
      headlineIn: 'Kwacha',
      stripLeadingZero: true,
    },
    MU: {
      iso2: 'MU',
      dial: '+230',
      flag: '/assets/mauritius.png',
      placeholder: '5 123 4567',
      maxDigits: 8,
      label: 'Mauritius',
      headlineIn: 'Rupees',
    },
    NA: {
      iso2: 'NA',
      dial: '+264',
      flag: '/assets/namibia.png',
      placeholder: '81 123 4567',
      maxDigits: 9,
      label: 'Namibia',
      headlineIn: 'Dollars',
      stripLeadingZero: true,
    },
    US: {
      iso2: 'US',
      dial: '+1',
      flag: '/assets/united_states.png',
      placeholder: '(201) 555-0123',
      maxDigits: 10,
      label: 'United States',
      // US pitch flips the corridor: Meticais in, Dollars out.
      headlineIn: 'Meticais',
      headlineOut: 'Dollars',
    },
    ZM: {
      iso2: 'ZM',
      dial: '+260',
      flag: '/assets/zambia.png',
      placeholder: '97 123 4567',
      maxDigits: 9,
      label: 'Zambia',
      headlineIn: 'Kwacha',
      stripLeadingZero: true,
    },
    ZW: {
      iso2: 'ZW',
      dial: '+263',
      flag: '/assets/zimbabwe.png',
      placeholder: '77 123 4567',
      maxDigits: 9,
      label: 'Zimbabwe',
      headlineIn: 'ZiG',
      stripLeadingZero: true,
    },
  }

const SUPPORTED = new Set<string>(LANDING_PHONE_ORDER)

export function isLandingPhoneCountry(value: string | null | undefined): value is LandingPhoneCountry {
  return Boolean(value && SUPPORTED.has(value))
}

/** Dial codes longest-first so +258 wins over +2… and +27 over +2 / +1 ambiguity. */
const DIAL_MATCHERS = LANDING_PHONE_ORDER.map((iso2) => ({
  iso2,
  digits: LANDING_PHONE_COUNTRIES[iso2].dial.replace(/\D/g, ''),
})).sort((a, b) => b.digits.length - a.digits.length)

export function formatLandingNationalDigits(
  iso2: LandingPhoneCountry,
  digits: string
): string {
  if (iso2 === 'US') {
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
  let national = rawDigits.replace(/\D/g, '')
  if (meta.stripLeadingZero && national.startsWith('0')) {
    national = national.slice(1)
  }
  if (iso2 === 'US' && national.length === 11 && national.startsWith('1')) {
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
    // Require + / international cue for short codes (+1) when ambiguous length,
    // or enough remaining digits to look like a full international paste.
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
    return isLandingPhoneCountry(raw) ? raw : null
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

/** Prefer last used; else device region if supported; else Mozambique. */
export function resolveDefaultLandingPhoneCountry(): LandingPhoneCountry {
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
        return region.toUpperCase() as LandingPhoneCountry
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
    } catch {
      // ignore
    }
  }

  return 'MZ'
}
