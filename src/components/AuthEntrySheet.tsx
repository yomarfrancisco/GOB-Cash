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
import { ArrowUp } from 'lucide-react'
import { useAuthStore } from '@/store/auth'
import { useFirebaseAuth } from '@/hooks/useFirebaseAuth'
import { useFirebasePhoneAuth } from '@/hooks/useFirebasePhoneAuth'
import { useNotificationStore } from '@/store/notifications'
import { usePhoneSignals } from '@/hooks/usePhoneSignals'
import { resolveSadcPhone } from '@/lib/phone/resolveSadcPhone'
import { mapTwilioCallableError, twilioSendOtp } from '@/lib/auth/twilioPhoneAuth'
import ActionSheet from './ActionSheet'
import styles from './AuthModal.module.css'

type AuthMode = 'loginEntry' | 'signup'
type LandingPhoneCountry = 'MZ' | 'ZA' | 'US'

/** Tap cycle: Mozambique → South Africa → United States → Mozambique. */
const LANDING_PHONE_CYCLE: LandingPhoneCountry[] = ['MZ', 'ZA', 'US']

const LANDING_PHONE_COUNTRIES: Record<
  LandingPhoneCountry,
  { dial: string; flag: string; placeholder: string; maxDigits: number; label: string }
> = {
  MZ: {
    dial: '+258',
    flag: '/assets/mozambique.png',
    placeholder: '84 123 4567',
    maxDigits: 9,
    label: 'Mozambique',
  },
  ZA: {
    dial: '+27',
    flag: '/assets/south-africa.png',
    placeholder: '82 123 4567',
    maxDigits: 9,
    label: 'South Africa',
  },
  US: {
    dial: '+1',
    flag: '/assets/united_states.png',
    placeholder: '415 555 2671',
    maxDigits: 10,
    label: 'United States',
  },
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
    setPhoneResolutionMetadata
  } = useAuthStore()
  const { signInWithGoogle } = useFirebaseAuth()
  const { sendVerificationCode, normalizePhoneNumber } = useFirebasePhoneAuth()
  const { pushNotification } = useNotificationStore()
  const phoneSignals = usePhoneSignals()
  const [identifier, setIdentifier] = useState('')
  const [authMode, setAuthMode] = useState<AuthMode>('signup')
  const [isPhoneSignupEditing, setIsPhoneSignupEditing] = useState(false)
  const [phoneNumber, setPhoneNumber] = useState('')
  const [phoneCountry, setPhoneCountry] = useState<LandingPhoneCountry>('MZ')
  const [isResolving, setIsResolving] = useState(false)
  const [resolveStatus, setResolveStatus] = useState<string | null>(null)
  const phoneInputRef = useRef<HTMLInputElement>(null)
  
  // Throttle: max 3 OTP attempts per 60 seconds
  const [otpAttempts, setOtpAttempts] = useState<number[]>([])
  const landingPhone = LANDING_PHONE_COUNTRIES[phoneCountry]
  const canSendLandingOtp = phoneNumber.length >= 8 && !isResolving

  const buildLandingE164 = () => {
    let national = phoneNumber.replace(/\D/g, '')
    if (phoneCountry === 'ZA' && national.startsWith('0')) {
      national = national.slice(1)
    }
    // US: if they typed country code + national (11 digits starting with 1), drop the leading 1.
    if (phoneCountry === 'US' && national.length === 11 && national.startsWith('1')) {
      national = national.slice(1)
    }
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
          { iso2: phoneCountry, score: 1, reasons: ['landing_toggle'] },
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

  // Reset mode when sheet opens - default to signup, unless explicitly set to login
  useEffect(() => {
    if (authEntryOpen) {
      const { authView } = useAuthStore.getState()
      // If authView is 'whatsapp-signin', start in login mode; otherwise default to signup
      setAuthMode(authView === 'whatsapp-signin' ? 'loginEntry' : 'signup')
      setIdentifier('')
      setIsPhoneSignupEditing(false)
      setPhoneNumber('')
      setPhoneCountry('MZ')
      setIsResolving(false)
      setResolveStatus(null)
    }
  }, [authEntryOpen])

  /** Display national digits while keeping raw digits in state. */
  const formatNationalDigits = (digits: string) => {
    if (phoneCountry === 'US') {
      if (digits.length <= 3) return digits
      if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`
      return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`
    }
    if (digits.length <= 2) return digits
    if (digits.length <= 5) return `${digits.slice(0, 2)} ${digits.slice(2)}`
    return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`
  }

  const toggleLandingPhoneCountry = () => {
    setPhoneCountry((prev) => {
      const i = LANDING_PHONE_CYCLE.indexOf(prev)
      return LANDING_PHONE_CYCLE[(i + 1) % LANDING_PHONE_CYCLE.length]
    })
    setPhoneNumber('')
    setTimeout(() => phoneInputRef.current?.focus(), 0)
  }

  const nextLandingPhoneCountry =
    LANDING_PHONE_CYCLE[
      (LANDING_PHONE_CYCLE.indexOf(phoneCountry) + 1) % LANDING_PHONE_CYCLE.length
    ]
  const nextLandingPhoneLabel = LANDING_PHONE_COUNTRIES[nextLandingPhoneCountry].label

  const isDisabled = identifier.trim().length === 0

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (isDisabled) return

    setAuthIdentifier(identifier.trim())
    closeAuthEntry()
    // Small delay to allow entry sheet to close before opening password sheet
    setTimeout(() => {
      openAuthPassword()
    }, 220)
  }

  const handleGoogleClick = () => {
    signInWithGoogle()
  }

  const handlePhoneSignUpClick = () => {
    openPhoneSignup()
  }

  const handlePhoneButtonClick = () => {
    setIsPhoneSignupEditing(true)
    // Focus the input after a brief delay to ensure it's rendered
    setTimeout(() => {
      phoneInputRef.current?.focus()
    }, 0)
  }

  const handlePhoneInputBlur = () => {
    // Only revert to button if input is empty
    if (phoneNumber.trim().length === 0) {
      setIsPhoneSignupEditing(false)
    }
  }

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (phoneNumber.trim().length === 0) return

    // Check throttle: max 3 attempts per 60 seconds
    const now = Date.now()
    const recentAttempts = otpAttempts.filter(timestamp => now - timestamp < 60000)
    if (recentAttempts.length >= 3) {
      pushNotification({
        kind: 'payment_failed',
        title: 'Too many attempts',
        body: 'Please try again in a minute',
        actor: { type: 'system' },
      })
      return
    }

    setIsResolving(true)
    setResolveStatus('Trying to verify your number…')

    try {
      // Resolve phone number with signals
      if (!phoneSignals) {
        // Fallback to old normalization if signals not ready
        const normalizedPhone = normalizePhoneNumber(phoneNumber.trim())
        setPhoneSignupPhone(normalizedPhone)
        const confirmationResult = await sendVerificationCode(normalizedPhone)
        setPhoneConfirmationResult(confirmationResult)
        setOtpAttempts([...recentAttempts, now])
        setIsResolving(false)
        setResolveStatus(null)
        closeAuthEntry()
        setTimeout(() => {
          openPhoneSignup()
        }, 220)
        return
      }

      const resolverResult = resolveSadcPhone({
        ...phoneSignals,
        rawInput: phoneNumber.trim(),
        digitsOnly: phoneNumber.trim().replace(/\D/g, ''),
      })

      if (process.env.NODE_ENV !== 'production') {
        console.log('[PHONE_RESOLVE]', {
          raw: phoneNumber.trim(),
          best: resolverResult.best ? `${resolverResult.best.iso2} ${resolverResult.best.countryCode}` : null,
          conf: resolverResult.confidence,
          reasons: resolverResult.best?.reasons || [],
          candidates: resolverResult.candidates.map(c => `${c.iso2}(${c.score.toFixed(2)})`),
        })
      }

      // Determine candidates to try
      const candidatesToTry: typeof resolverResult.candidates = []
      
      if (resolverResult.confidence >= 0.75 && resolverResult.best) {
        // High confidence - try best candidate first
        candidatesToTry.push(resolverResult.best)
      } else {
        // Low confidence or ambiguous - try top N (default 3)
        const topN = Math.min(3, resolverResult.candidates.length)
        candidatesToTry.push(...resolverResult.candidates.slice(0, topN))
      }

      if (candidatesToTry.length === 0) {
        throw new Error('No valid country candidates found')
      }

      // Try candidates sequentially
      let lastError: any = null
      let successCandidate: typeof resolverResult.candidates[0] | null = null

      for (const candidate of candidatesToTry) {
        try {
          // Store phone number
          setPhoneSignupPhone(candidate.e164)
          
          // Send SMS code
          const confirmationResult = await sendVerificationCode(candidate.e164)
          
          // Success! Store confirmation result and metadata
          setPhoneConfirmationResult(confirmationResult)
          successCandidate = candidate
          
          // Store resolution metadata in auth store for later persistence
          setPhoneResolutionMetadata({
            phoneRaw: phoneNumber.trim(),
            phoneE164: candidate.e164,
            phoneCountry: candidate.iso2,
            phoneCountryConfidence: resolverResult.confidence,
            phoneCountryCandidates: resolverResult.candidates.slice(0, 3).map(c => ({
              iso2: c.iso2,
              score: c.score,
              reasons: c.reasons.slice(0, 3), // Cap reason length
            })),
            signupTimezone: phoneSignals.timezone || null,
            signupLocale: phoneSignals.locale || null,
            geoAtSignup: phoneSignals.geo || null,
          })
          
          setOtpAttempts([...recentAttempts, now])
          setIsResolving(false)
          setResolveStatus(null)
          
          // Open OTP sheet
          closeAuthEntry()
          setTimeout(() => {
            openPhoneSignup()
          }, 220)
          return
        } catch (error: any) {
          lastError = error
          
          // If error clearly indicates invalid number, continue to next candidate
          if (
            error?.code === 'auth/invalid-phone-number' ||
            error?.message?.toLowerCase().includes('invalid') ||
            error?.message?.toLowerCase().includes('country')
          ) {
            // Try next candidate
            continue
          } else {
            // Other errors (quota, network, etc.) - don't retry
            throw error
          }
        }
      }

      // All candidates failed
      if (lastError) {
        throw new Error('We couldn\'t verify that number. Please include your country code (e.g. +27…)')
      }
    } catch (error: any) {
      setIsResolving(false)
      setResolveStatus(null)
      
      // Update throttle
      setOtpAttempts([...recentAttempts, now])
      
      pushNotification({
        kind: 'payment_failed',
        title: 'Failed to verify number',
        body: error.message || 'Please include your country code (e.g. +27…)',
        actor: { type: 'system' },
      })
    }
  }

  if (!authEntryOpen) return null

  const TERMS_URL = '/terms'
  const headlineId = 'auth-entry-headline'

  return (
    <ActionSheet
      open={authEntryOpen}
      onClose={dismissAuth}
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
            style={{ objectFit: 'cover', objectPosition: 'center 15%' }}
          />
        </div>
        <div className={clsx(styles.content, styles.authEntryContent)}>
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
                Meticais in.
                <br />
                Rand out.
              </h1>
              <form
                className={styles.landingPhoneField}
                onSubmit={handleLandingPhoneSubmit}
              >
                <button
                  type="button"
                  className={styles.landingPhonePrefix}
                  onClick={toggleLandingPhoneCountry}
                  aria-label={`Country ${landingPhone.label}. Tap to switch to ${nextLandingPhoneLabel}`}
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
                </button>
                <span className={styles.landingPhoneDivider} aria-hidden />
                <input
                  ref={phoneInputRef}
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  name="phoneNational"
                  className={styles.landingPhoneInput}
                  value={formatNationalDigits(phoneNumber)}
                  onChange={(e) => {
                    const digits = e.target.value
                      .replace(/\D/g, '')
                      .slice(0, landingPhone.maxDigits)
                    setPhoneNumber(digits)
                  }}
                  placeholder={landingPhone.placeholder}
                  aria-label={`${landingPhone.label} mobile number`}
                />
                {phoneNumber.length >= 8 && (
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
                <strong className={styles.landingTermsLead}>Dollars that find a way through</strong>
                . PAGA agents gets your payments through where banks and stablecoins stall, and delivers
                within 18 hours.{' '}
                <a href={TERMS_URL} className={styles.landingTermsLink}>
                  Terms apply.
                </a>
              </p>
            </div>
          )}
        </div>
      </div>
    </ActionSheet>
  )
}

