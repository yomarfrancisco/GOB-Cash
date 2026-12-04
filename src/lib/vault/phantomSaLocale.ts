'use client'

import { useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { getFirebaseAuth } from '@/lib/firebase'
import { useAuthStore } from '@/store/auth'

/** E.164 / raw phone → South Africa (+27). */
export function isSouthAfricanPhone(phone: string | null | undefined): boolean {
  const digits = String(phone || '').replace(/[^\d+]/g, '')
  if (digits.startsWith('+27')) return true
  if (digits.startsWith('27') && digits.length >= 11) return true
  return false
}

/**
 * Phantom home + desk: SA-registered users see ZAR majors (USDC minors).
 * Default (non-SA) stays $ majors with ZAR minors.
 */
export function usePhantomSaLocale(): boolean {
  const meta = useAuthStore((s) => s.phoneResolutionMetadata)
  const [fromAuthPhone, setFromAuthPhone] = useState(false)

  useEffect(() => {
    const auth = getFirebaseAuth()
    const apply = (phone: string | null | undefined) => {
      setFromAuthPhone(isSouthAfricanPhone(phone))
    }
    apply(auth.currentUser?.phoneNumber)
    return onAuthStateChanged(auth, (user) => apply(user?.phoneNumber))
  }, [])

  if (meta?.phoneCountry === 'ZA') return true
  if (isSouthAfricanPhone(meta?.phoneE164)) return true
  return fromAuthPhone
}
