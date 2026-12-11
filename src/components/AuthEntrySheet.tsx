/**
 * AuthEntrySheet - Sign-in method selection sheet
 *
 * First screen in auth flow - shows Google option and username/phone input.
 * Uses same background image and styling as password auth sheet.
 */

'use client'

import { useState, useEffect, useRef } from 'react'
import Image from 'next/image'
import clsx from 'clsx'
import { ArrowUp, BookOpen, Check, ChevronDown, Github, Mail } from 'lucide-react'
import { useAuthStore } from '@/store/auth'
import { useFirebaseAuth } from '@/hooks/useFirebaseAuth'
import { useNotificationStore } from '@/store/notifications'
import { usePhoneSignals } from '@/hooks/usePhoneSignals'
import { mapTwilioCallableError, twilioSendOtp } from '@/lib/auth/twilioPhoneAuth'
import {
  LANDING_PHONE_CORRIDOR,
  LANDING_PHONE_COUNTRIES,
  LANDING_PHONE_ORDER,
  type LandingPhoneCountry,
  formatLandingNationalDigits,
  isLandingPhoneCountry,
  normalizeLandingNational,
  parseLandingPhonePaste,
  resolveDefaultLandingPhoneCountry,
  storeLandingPhoneCountry,
} from '@/lib/phone/landingPhoneCountries'
import ActionSheet from './ActionSheet'
import styles from './AuthModal.module.css'

type AuthMode = 'loginEntry' | 'signup'

const DOCS_URL = 'https://zenodo.org/records/24773733'
const DEVELOPER_DOCS_URL = 'https://docs.mozpaga.xyz'

const TEAR_FOOTER_LINKS = [
  {
    href: 'https://wa.me/27823306256',
    label: 'WhatsApp PAGA',
    icon: 'whatsapp' as const,
  },
  {
    href: 'https://t.me/ygorOF',
    label: 'Telegram PAGA',
    icon: 'telegram' as const,
  },
  {
    href: 'https://github.com/yomarfrancisco/mozpaga',
    label: 'PAGA on GitHub',
    icon: 'github' as const,
  },
  {
    href: 'mailto:info@mozpaga.xyz',
    label: 'Email PAGA',
    icon: 'email' as const,
  },
  {
    href: DEVELOPER_DOCS_URL,
    label: 'Developer docs',
    icon: 'docs' as const,
  },
] as const

function WhatsAppLineIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3.2c-4.8 0-8.7 3.9-8.7 8.7 0 1.5.4 3 1.1 4.3L3 21l4.9-1.3c1.3.7 2.7 1.1 4.1 1.1 4.8 0 8.7-3.9 8.7-8.7S16.8 3.2 12 3.2Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M9.2 8.8c.2-.4.4-.4.7-.4h.6c.2 0 .4 0 .5.4l.7 1.7c.1.2 0 .5-.2.6l-.5.5c-.1.1-.1.3 0 .5.4.7 1.1 1.4 1.9 1.9.2.1.4.1.5 0l.5-.5c.2-.2.4-.3.6-.2l1.7.7c.3.1.4.3.4.5v.6c0 .3 0 .5-.4.7-.4.2-1.1.4-1.8.2-1.8-.4-3.5-1.5-4.8-2.9-1.3-1.3-2.3-3-2.6-4.8-.1-.7.1-1.4.3-1.8Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function TelegramLineIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M20.5 4.4 3.9 10.8c-1.1.4-1.1 1.1-.2 1.4l4.2 1.3 1.6 5c.2.6.1.8.8.8.5 0 .7-.2 1-.5l2.4-2.3 4.5 3.3c.8.5 1.4.2 1.6-.8L21.8 5.7c.3-1.2-.5-1.7-1.3-1.3Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="m9.9 13.4 7.6-6.8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  )
}

export default function AuthEntrySheet() {
  const {
    authEntryOpen,
    closeAuthEntry,
    dismissAuth,
    openAuthPassword,
    openPhoneSignup,
    setAuthIdentifier,
    setPhoneSignupPhone,
    setPhoneConfirmationResult,
    setPhoneResolutionMetadata,
  } = useAuthStore()
  const { signInWithGoogle } = useFirebaseAuth()
  const { pushNotification } = useNotificationStore()
  const phoneSignals = usePhoneSignals()
  const [identifier, setIdentifier] = useState('')
  const [authMode, setAuthMode] = useState<AuthMode>('signup')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [phoneCountry, setPhoneCountry] = useState<LandingPhoneCountry>('MZ')
  const [countrySheetOpen, setCountrySheetOpen] = useState(false)
  const [countryQuery, setCountryQuery] = useState('')
  const [countryTouched, setCountryTouched] = useState(false)
  const [isResolving, setIsResolving] = useState(false)
  const phoneInputRef = useRef<HTMLInputElement>(null)

  // Throttle: max 3 OTP attempts per 60 seconds
  const [otpAttempts, setOtpAttempts] = useState<number[]>([])
  const landingPhone = LANDING_PHONE_COUNTRIES[phoneCountry]
  const canSendLandingOtp =
    phoneNumber.length >= landingPhone.minDigits && !isResolving

  const applyPhoneCountry = (iso2: LandingPhoneCountry, national = '') => {
    setPhoneCountry(iso2)
    setCountryTouched(true)
    storeLandingPhoneCountry(iso2)
    setPhoneNumber(normalizeLandingNational(iso2, national))
  }

  const buildLandingE164 = () => {
    const national = normalizeLandingNational(phoneCountry, phoneNumber)
    return `${landingPhone.dial}${national}`
  }

  const handleLandingPhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSendLandingOtp) return

    const now = Date.now()
    const recentAttempts = otpAttempts.filter((timestamp) => now - timestamp < 60000)
    if (recentAttempts.length >= 3) {
      pushNotification({
        kind: 'payment_failed',
        title: 'Too many attempts',
        body: 'Please try again in a minute',
        actor: { type: 'system' },
      })
      return
    }

    const e164 = buildLandingE164()
    setIsResolving(true)
    setPhoneSignupPhone(e164)
    setPhoneConfirmationResult(null)
    if (phoneSignals) {
      setPhoneResolutionMetadata({
        phoneRaw: `${landingPhone.dial} ${phoneNumber}`,
        phoneE164: e164,
        phoneCountry: phoneCountry,
        phoneCountryConfidence: 1,
        phoneCountryCandidates: [
          { iso2: phoneCountry, score: 1, reasons: ['landing_country_picker'] },
        ],
        signupTimezone: phoneSignals.timezone || null,
        signupLocale: phoneSignals.locale || null,
        geoAtSignup: phoneSignals.geo || null,
      })
    }

    // Leave signup copy unchanged — go straight to OTP sheet while SMS sends.
    closeAuthEntry()
    setTimeout(() => {
      openPhoneSignup()
    }, 220)

    try {
      await twilioSendOtp(e164)
      setOtpAttempts([...recentAttempts, now])
      setIsResolving(false)
    } catch (error: any) {
      setIsResolving(false)
      setOtpAttempts([...recentAttempts, now])
      // Return to signup if SMS failed after we already opened OTP.
      const { closePhoneSignup, clearPhoneAuth, openAuthEntrySignup } =
        useAuthStore.getState()
      closePhoneSignup()
      clearPhoneAuth()
      setTimeout(() => {
        openAuthEntrySignup()
      }, 220)
      pushNotification({
        kind: 'payment_failed',
        title: 'Failed to send SMS',
        body: mapTwilioCallableError(error),
        actor: { type: 'system' },
      })
    }
  }

  // Reset mode when sheet opens — keep remembered / region country.
  useEffect(() => {
    if (authEntryOpen) {
      const { authView } = useAuthStore.getState()
      setAuthMode(authView === 'whatsapp-signin' ? 'loginEntry' : 'signup')
      setIdentifier('')
      setPhoneNumber('')
      setCountryTouched(false)
      setPhoneCountry(resolveDefaultLandingPhoneCountry(phoneSignals?.ipCountry))
      setCountrySheetOpen(false)
      setCountryQuery('')
      setIsResolving(false)
    }
    // ipCountry is applied by the effect below if it arrives after open.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only reset when the sheet opens
  }, [authEntryOpen])

  // IP country often arrives after first paint — apply it unless they already chose or typed.
  useEffect(() => {
    if (!authEntryOpen || countryTouched || phoneNumber) return
    const iso2 = phoneSignals?.ipCountry
    if (!iso2 || !isLandingPhoneCountry(iso2)) return
    if (iso2.toUpperCase() === phoneCountry) return
    setPhoneCountry(iso2.toUpperCase())
  }, [authEntryOpen, countryTouched, phoneNumber, phoneSignals?.ipCountry, phoneCountry])

  const openCountrySheet = () => {
    setCountrySheetOpen(true)
  }

  const closeCountrySheet = () => {
    setCountrySheetOpen(false)
    setCountryQuery('')
  }

  const handleSelectCountry = (iso2: LandingPhoneCountry) => {
    applyPhoneCountry(iso2, '')
    setCountrySheetOpen(false)
    setTimeout(() => phoneInputRef.current?.focus(), 0)
  }

  const handlePhoneDigitsChange = (raw: string) => {
    const pasted = parseLandingPhonePaste(raw)
    if (pasted && (raw.includes('+') || raw.replace(/\D/g, '').length > landingPhone.maxDigits)) {
      applyPhoneCountry(pasted.iso2, pasted.national)
      return
    }
    setPhoneNumber(normalizeLandingNational(phoneCountry, raw))
  }

  const handlePhonePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text')
    const pasted = parseLandingPhonePaste(text)
    if (!pasted) return
    e.preventDefault()
    applyPhoneCountry(pasted.iso2, pasted.national)
  }

  const handleSheetClose = () => {
    if (countrySheetOpen) {
      closeCountrySheet()
      return
    }
    dismissAuth()
  }

  const isDisabled = identifier.trim().length === 0

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (isDisabled) return

    setAuthIdentifier(identifier.trim())
    closeAuthEntry()
    setTimeout(() => {
      openAuthPassword()
    }, 220)
  }

  const handleGoogleClick = () => {
    signInWithGoogle()
  }

  if (!authEntryOpen) return null

  const headlineId = 'auth-entry-headline'
  const q = countryQuery.trim().toLowerCase()
  const matchesQuery = (iso2: LandingPhoneCountry) => {
    if (!q) return true
    const meta = LANDING_PHONE_COUNTRIES[iso2]
    return (
      meta.label.toLowerCase().includes(q) ||
      meta.dial.includes(q.replace(/\s/g, '')) ||
      iso2.toLowerCase().includes(q)
    )
  }
  const restCountries = LANDING_PHONE_ORDER.filter(
    (iso2) => !LANDING_PHONE_CORRIDOR.includes(iso2) && matchesQuery(iso2)
  )
  const corridorCountries = LANDING_PHONE_CORRIDOR.filter(matchesQuery)

  const renderCountryRow = (iso2: LandingPhoneCountry) => {
    const meta = LANDING_PHONE_COUNTRIES[iso2]
    const selected = iso2 === phoneCountry
    return (
      <button
        key={iso2}
        type="button"
        className={clsx(styles.countryRow, selected && styles.countryRowSelected)}
        onClick={() => handleSelectCountry(iso2)}
        aria-pressed={selected}
      >
        <Image
          src={meta.flag}
          alt=""
          width={28}
          height={28}
          sizes="28px"
          quality={92}
          className={styles.countryRowFlag}
        />
        <span className={styles.countryRowName}>{meta.label}</span>
        <span className={styles.countryRowDial}>{meta.dial}</span>
        {selected ? (
          <Check className={styles.countryRowCheck} strokeWidth={2.6} aria-hidden />
        ) : (
          <span className={styles.countryRowCheckSpacer} aria-hidden />
        )}
      </button>
    )
  }

  return (
    <ActionSheet
      open={authEntryOpen}
      onClose={handleSheetClose}
      title=""
      size="tall"
      className="handAuthSheet"
      ariaLabelledBy={authMode === 'signup' ? headlineId : undefined}
    >
      <div className={styles.handAuthWrapper}>
        <div className={styles.handAuthRoot}>
          <Image
            src="/assets/sign up_first contact091120264.png"
            alt=""
            fill
            quality={92}
            sizes="100vw"
            style={{ objectFit: 'cover', objectPosition: 'center 50%' }}
          />
        </div>
        <div
          className={clsx(
            styles.content,
            styles.authEntryContent,
            authMode === 'signup' && styles.authEntryContentSignup
          )}
        >
          {authMode === 'loginEntry' ? (
            <form className={clsx(styles.form, styles.authEntryForm)} onSubmit={handleSubmit}>
              <button
                type="button"
                className={styles.authEntrySocialButton}
                onClick={handleGoogleClick}
              >
                <Image
                  src="/assets/Group.svg"
                  alt=""
                  width={20}
                  height={20}
                  sizes="20px"
                  quality={92}
                  className={styles.authEntrySocialIcon}
                />
                <span className={styles.authEntrySocialText}>Sign in with Google</span>
              </button>

              <div className={styles.authEntryDivider}>
                <div className={styles.authEntryDividerLine} />
                <span className={styles.authEntryDividerText}>or</span>
                <div className={styles.authEntryDividerLine} />
              </div>

              <div className={styles.inputShellPill}>
                <input
                  type="text"
                  className={styles.inputPill}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !isDisabled) {
                      e.preventDefault()
                      handleSubmit(e)
                    }
                  }}
                  placeholder="Username or phone number"
                />
                {identifier.trim().length > 0 && (
                  <button
                    type="button"
                    className={styles.submitButton}
                    onClick={(e) => {
                      e.preventDefault()
                      handleSubmit(e)
                    }}
                    aria-label="Submit"
                  >
                    <ArrowUp className={styles.submitButtonIcon} />
                  </button>
                )}
              </div>

              <p className={styles.switchAuthText}>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  className={styles.switchAuthLink}
                  onClick={() => setAuthMode('signup')}
                >
                  Sign up
                </button>
              </p>
            </form>
          ) : (
            <div className={styles.landingSignIn}>
              <h1 id={headlineId} className={styles.landingHeadline}>
                {landingPhone.headlineIn} in.
                <br />
                {landingPhone.headlineOut ?? 'Rand'} out.
              </h1>
              <form
                className={styles.landingPhoneField}
                onSubmit={handleLandingPhoneSubmit}
              >
                <button
                  type="button"
                  className={styles.landingPhonePrefix}
                  onClick={openCountrySheet}
                  aria-label={`Country ${landingPhone.label}. Choose your country`}
                  aria-haspopup="dialog"
                  aria-expanded={countrySheetOpen}
                >
                  <Image
                    src={landingPhone.flag}
                    alt=""
                    width={20}
                    height={20}
                    sizes="20px"
                    quality={92}
                    className={styles.landingPhoneFlag}
                  />
                  <span className={styles.landingPhoneCode}>{landingPhone.dial}</span>
                  <ChevronDown
                    className={styles.landingPhoneChevron}
                    strokeWidth={2.4}
                    aria-hidden
                  />
                </button>
                <span className={styles.landingPhoneDivider} aria-hidden />
                <input
                  ref={phoneInputRef}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  name="phoneNational"
                  className={clsx(
                    styles.landingPhoneInput,
                    phoneCountry === 'US' && styles.landingPhoneInputWide
                  )}
                  value={formatLandingNationalDigits(phoneCountry, phoneNumber)}
                  onChange={(e) => handlePhoneDigitsChange(e.target.value)}
                  onPaste={handlePhonePaste}
                  placeholder={landingPhone.placeholder}
                  aria-label={`${landingPhone.label} mobile number`}
                />
                {phoneNumber.length >= landingPhone.minDigits && (
                  <button
                    type="submit"
                    className={styles.landingPhoneSubmit}
                    aria-label={isResolving ? 'Sending code' : 'Continue'}
                    disabled={!canSendLandingOtp}
                    aria-busy={isResolving}
                  >
                    <ArrowUp className={styles.landingPhoneSubmitIcon} />
                  </button>
                )}
              </form>
              <p className={styles.landingTerms}>
                <strong className={styles.landingTermsLead}>
                  AI that delivers dollars where banks and stablecoins can&apos;t.
                </strong>{' '}
                Each payment lands within 24 hours.
              </p>
            </div>
          )}
        </div>

        {authMode === 'signup' ? (
          <div className={styles.landingTearFooter}>
            <p className={clsx(styles.landingTerms, styles.landingTearFooterCopy)}>
              Licensed Financial Services Provider (FSP 52815).{' '}
              <a
                href={DOCS_URL}
                className={styles.landingTearFooterDocs}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className={styles.landingTearFooterDocsText}>Read the paper</span>
                {'\u00A0'}
                <span className={styles.landingTearFooterDocsArrow} aria-hidden>
                  ↗
                </span>
              </a>
            </p>
            <div className={styles.landingTearFooterIcons}>
              {TEAR_FOOTER_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className={styles.landingTearFooterIcon}
                  target={item.icon === 'email' ? undefined : '_blank'}
                  rel={item.icon === 'email' ? undefined : 'noopener noreferrer'}
                  aria-label={item.label}
                >
                  {item.icon === 'whatsapp' ? (
                    <WhatsAppLineIcon />
                  ) : item.icon === 'telegram' ? (
                    <TelegramLineIcon />
                  ) : item.icon === 'github' ? (
                    <Github size={20} strokeWidth={1.7} aria-hidden />
                  ) : item.icon === 'email' ? (
                    <Mail size={20} strokeWidth={1.7} aria-hidden />
                  ) : (
                    <BookOpen size={20} strokeWidth={1.7} aria-hidden />
                  )}
                </a>
              ))}
            </div>
          </div>
        ) : null}

        {countrySheetOpen ? (
          <div
            className={styles.countrySheetScrim}
            role="presentation"
            onClick={closeCountrySheet}
          >
            <div
              className={styles.countrySheet}
              role="dialog"
              aria-modal="true"
              aria-labelledby="choose-country-title"
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.countrySheetGrab} aria-hidden>
                <span className={styles.countrySheetGrabBar} />
              </div>
              <h2 id="choose-country-title" className={styles.countrySheetTitle}>
                Choose your country
              </h2>
              <input
                type="search"
                value={countryQuery}
                onChange={(e) => setCountryQuery(e.target.value)}
                placeholder="Search countries"
                className={styles.countrySearch}
                aria-label="Search countries"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
              <div className={styles.countryList}>
                {corridorCountries.map(renderCountryRow)}
                {corridorCountries.length > 0 && restCountries.length > 0 ? (
                  <div className={styles.countryListDivider} role="separator" />
                ) : null}
                {restCountries.map(renderCountryRow)}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </ActionSheet>
  )
}
