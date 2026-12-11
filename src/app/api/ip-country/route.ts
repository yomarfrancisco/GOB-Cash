/**
 * Country from the request IP (Vercel / Cloudflare / similar).
 * Used to default the signup phone flag.
 */

import { NextRequest, NextResponse } from 'next/server'
import { isLandingPhoneCountry } from '@/lib/phone/landingPhoneCountries'

function headerCountry(request: NextRequest): string | null {
  const raw =
    request.headers.get('x-vercel-ip-country') ||
    request.headers.get('cf-ipcountry') ||
    request.headers.get('cloudfront-viewer-country') ||
    request.geo?.country ||
    null
  if (!raw) return null
  const iso2 = raw.trim().toUpperCase()
  if (!iso2 || iso2 === 'XX' || iso2 === 'T1') return null
  return iso2
}

export async function GET(request: NextRequest) {
  try {
    const iso2 = headerCountry(request)
    const country = iso2 && isLandingPhoneCountry(iso2) ? iso2 : null
    return NextResponse.json(
      { country },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch {
    return NextResponse.json({ country: null })
  }
}
