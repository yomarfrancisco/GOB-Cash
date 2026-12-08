import { NextRequest, NextResponse } from 'next/server'
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin'
import type { PublicPayoutProofRecord } from '@/lib/notifications/payoutProofModel'

export const runtime = 'nodejs'

function bad(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status })
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const match = authHeader.match(/^Bearer\s+(.+)$/i)
    if (!match) return bad(401, 'Login required')

    const decoded = await getAdminAuth().verifyIdToken(match[1])
    const uid = decoded.uid
    if (!uid) return bad(401, 'Login required')

    const body = (await req.json()) as Partial<PublicPayoutProofRecord>
    const id = String(body.id || '')
      .replace(/[^\w-]+/g, '')
      .slice(0, 64)
    if (!id) return bad(400, 'id required')

    const payoutAmountZar = Number(body.payoutAmountZar || 0)
    if (!(payoutAmountZar > 0)) return bad(400, 'amount required')

    const record: PublicPayoutProofRecord & { userId: string; updatedAtMs: number } = {
      id,
      documentNo: String(body.documentNo || id).slice(0, 40),
      statusLabel: String(body.statusLabel || 'Paid').slice(0, 24),
      payoutAmountLabel: String(body.payoutAmountLabel || '').slice(0, 40),
      payoutAmountZar,
      beneficiaryName: String(body.beneficiaryName || 'Account holder').slice(0, 120),
      payoutBankName: String(body.payoutBankName || 'Bank').slice(0, 64),
      payoutAccountLast4: (() => {
        const digits = String(body.payoutAccountLast4 || '').replace(/\D/g, '').slice(-4)
        return digits || '0000'
      })(),
      paidAtLabel: String(body.paidAtLabel || '').slice(0, 64),
      paymentReference: body.paymentReference
        ? String(body.paymentReference).slice(0, 80)
        : null,
      payinId: body.payinId ? String(body.payinId).slice(0, 16) : null,
      partNo: Math.max(1, Number(body.partNo || 1)),
      partTotal: Math.max(1, Number(body.partTotal || 1)),
      issuedAtMs: Number(body.issuedAtMs || Date.now()),
      userId: uid,
      updatedAtMs: Date.now(),
    }

    await getAdminDb().collection('publicPayoutProofs').doc(id).set(record, { merge: true })
    return NextResponse.json({ ok: true, id })
  } catch (error) {
    console.error('[payout-proof/publish]', error)
    return bad(500, error instanceof Error ? error.message : 'publish failed')
  }
}
