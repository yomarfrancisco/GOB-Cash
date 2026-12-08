import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebaseAdmin'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  try {
    const id = String(req.nextUrl.searchParams.get('id') || '')
      .replace(/[^\w-]+/g, '')
      .slice(0, 64)
    if (!id) {
      return NextResponse.json({ ok: false, error: 'id required' }, { status: 400 })
    }

    const snap = await getAdminDb().collection('publicPayoutProofs').doc(id).get()
    if (!snap.exists) {
      return NextResponse.json({ ok: false, error: 'not found' }, { status: 404 })
    }

    const data = snap.data() || {}
    // Never expose userId or full account numbers publicly.
    return NextResponse.json({
      ok: true,
      id,
      documentNo: data.documentNo || id,
      statusLabel: data.statusLabel || 'Paid',
      payoutAmountLabel: data.payoutAmountLabel || null,
      payoutAmountZar: data.payoutAmountZar || null,
      beneficiaryName: data.beneficiaryName || null,
      payoutBankName: data.payoutBankName || null,
      payoutAccountLast4: data.payoutAccountLast4 || null,
      paidAtLabel: data.paidAtLabel || null,
      paymentReference: data.paymentReference || null,
      payinId: data.payinId || null,
      partNo: data.partNo || 1,
      partTotal: data.partTotal || 1,
      issuedAtMs: data.issuedAtMs || null,
    })
  } catch (error) {
    console.error('[public/payout-proof]', error)
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : 'lookup failed' },
      { status: 500 }
    )
  }
}
