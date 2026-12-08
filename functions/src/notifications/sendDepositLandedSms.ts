/**
 * SMS the user when an MZN deposit credit lands (Twilio Messaging).
 * Idempotent per creditKey so wallet retries do not double-text.
 */

import * as admin from 'firebase-admin'
import { defineSecret } from 'firebase-functions/params'

const twilioAccountSid = defineSecret('TWILIO_ACCOUNT_SID')
const twilioApiKeySid = defineSecret('TWILIO_API_KEY_SID')
const twilioApiKeySecret = defineSecret('TWILIO_API_KEY_SECRET')
const twilioMessagingFrom = defineSecret('TWILIO_MESSAGING_FROM')

function db() {
  return admin.firestore()
}

function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null
  const phone = raw.replace(/[^\d+]/g, '')
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return null
  return phone
}

async function resolveUserPhone(userId: string): Promise<string | null> {
  try {
    const authUser = await admin.auth().getUser(userId)
    const fromAuth = normalizePhone(authUser.phoneNumber)
    if (fromAuth) return fromAuth
  } catch {
    // fall through
  }
  const snap = await db().collection('users').doc(userId).get()
  const data = snap.data() || {}
  return (
    normalizePhone(data.phoneE164) ||
    normalizePhone(data.phoneNumber) ||
    normalizePhone(data.phone) ||
    null
  )
}

async function sendTwilioSms(to: string, body: string): Promise<string | null> {
  const accountSid = twilioAccountSid.value()
  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`
  const auth = Buffer.from(
    `${twilioApiKeySid.value()}:${twilioApiKeySecret.value()}`
  ).toString('base64')

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      To: to,
      From: twilioMessagingFrom.value(),
      Body: body,
    }).toString(),
  })

  const json = (await res.json().catch(() => ({}))) as {
    message?: string
    code?: number | string
    sid?: string
  }
  if (!res.ok) {
    console.error('[depositLandedSms] Twilio failed', {
      status: res.status,
      code: json.code ?? null,
      message: json.message ?? null,
    })
    throw new Error(json.message || `twilio_sms_failed_${res.status}`)
  }
  return json.sid ?? null
}

export async function maybeSendDepositLandedSms(params: {
  userId: string
  deltaMzn: number
  afterBalanceMzn: number
  creditKey: string
}): Promise<{ sent: boolean; skipped?: string }> {
  const { userId, deltaMzn, afterBalanceMzn, creditKey } = params
  if (!(deltaMzn > 0.005)) return { sent: false, skipped: 'not_a_credit' }

  const claimRef = db()
    .collection('users')
    .doc(userId)
    .collection('smsClaims')
    .doc(`deposit_landed_${creditKey}`)

  const claimed = await db().runTransaction(async (tx) => {
    const snap = await tx.get(claimRef)
    if (snap.exists) return false
    tx.set(claimRef, {
      kind: 'deposit_landed',
      creditKey,
      deltaMzn,
      afterBalanceMzn,
      status: 'pending',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    })
    return true
  })

  if (!claimed) return { sent: false, skipped: 'already_claimed' }

  try {
    const phone = await resolveUserPhone(userId)
    if (!phone) {
      await claimRef.set(
        {
          status: 'skipped_no_phone',
          error: 'no_phone_on_account',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
      return { sent: false, skipped: 'no_phone' }
    }

    const amount =
      Math.abs(deltaMzn) >= 1
        ? Math.round(deltaMzn).toLocaleString('en-US')
        : deltaMzn.toFixed(2)
    const body =
      `PAGA: Your MZN deposit landed (+${amount} Mt). ` +
      `Open the desk to continue — we have your reference.`

    const sid = await sendTwilioSms(phone, body)
    await claimRef.set(
      {
        status: 'sent',
        toSuffix: phone.slice(-4),
        twilioSid: sid,
        sentAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )
    console.log('[depositLandedSms] sent', { userId, sid, toSuffix: phone.slice(-4) })
    return { sent: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await claimRef.set(
      {
        status: 'failed',
        error: message.slice(0, 300),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    )
    console.error('[depositLandedSms] failed', { userId, message })
    return { sent: false, skipped: 'error' }
  }
}

export const depositLandedSmsSecrets = [
  twilioAccountSid,
  twilioApiKeySid,
  twilioApiKeySecret,
  twilioMessagingFrom,
]
