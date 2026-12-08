'use client'

import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import type { ActivityItem } from '@/store/activity'
import { getFirebaseAuth, getFirestoreDb } from '@/lib/firebase'
import { doc, getDoc } from 'firebase/firestore'
import { formatDeskMajorZar } from '@/lib/desk/deskMoneyFormat'
import {
  buildPayoutProofFields,
  payoutProofBankTileSrc,
  type PayoutProofFields,
  type PublicPayoutProofRecord,
} from '@/lib/notifications/payoutProofModel'

const PAGE_W = 210
const PAGE_H = 297
const MARGIN = 16

async function fetchAsDataUrl(path: string): Promise<string | null> {
  try {
    const url = path.startsWith('http') ? path : `${window.location.origin}${path}`
    const res = await fetch(url)
    if (!res.ok) return null
    const blob = await res.blob()
    return await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

async function loadBankTile(slug: string): Promise<string | null> {
  const primary = payoutProofBankTileSrc(slug)
  const img = await fetchAsDataUrl(primary)
  if (img) return img
  return fetchAsDataUrl(`/assets/banks/bank-${slug}.png`).then(async (fallback) => {
    if (fallback) return fallback
    return (
      (await fetchAsDataUrl('/assets/banks/bank-generic-512.png')) ||
      (await fetchAsDataUrl('/assets/banks/bank-generic.png'))
    )
  })
}

async function triggerDownload(blob: Blob, filename: string): Promise<void> {
  const file = new File([blob], filename, { type: 'application/pdf' })
  const canShareFile =
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    typeof navigator.share === 'function' &&
    navigator.canShare({ files: [file] })

  if (canShareFile) {
    try {
      await navigator.share({ files: [file], title: filename })
      return
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') return
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000)
}

async function loadExtras(item: ActivityItem): Promise<{
  beneficiaryName: string | null
  payerName: string | null
  payinAmountMzn: number | null
  receivedAtMs: number | null
  fxRate: number | null
  paymentReference: string | null
  bankConfirmationRef: string | null
}> {
  const auth = getFirebaseAuth()
  const user = auth.currentUser
  let beneficiaryName: string | null = null
  let payerName: string | null =
    user?.displayName?.trim() || user?.email?.split('@')[0] || null
  let payinAmountMzn: number | null = null
  let receivedAtMs: number | null =
    typeof item.payoutArrivedAtMs === 'number' ? item.payoutArrivedAtMs : null
  let fxRate: number | null =
    typeof item.routingPlan?.rate === 'number' ? item.routingPlan.rate : null
  let paymentReference: string | null = String(item.paymentReference || '').trim() || null
  let bankConfirmationRef: string | null = null

  if (!user) {
    return {
      beneficiaryName,
      payerName,
      payinAmountMzn,
      receivedAtMs,
      fxRate,
      paymentReference,
      bankConfirmationRef,
    }
  }

  try {
    const db = getFirestoreDb()
    const [userSnap, zarSnap, txSnap] = await Promise.all([
      getDoc(doc(db, 'users', user.uid)),
      getDoc(doc(db, 'users', user.uid, 'wallets', 'cashZAR')),
      item.txId ? getDoc(doc(db, 'transactions', item.txId)) : Promise.resolve(null),
    ])
    const profile = userSnap.data() || {}
    payerName =
      (typeof profile.fullName === 'string' && profile.fullName.trim()) ||
      payerName

    const zar = zarSnap.data() || {}
    const details = (zar.firstPayoutDetails || {}) as {
      accountHolderName?: string
      bankName?: string
    }
    beneficiaryName =
      (typeof details.accountHolderName === 'string' && details.accountHolderName.trim()) ||
      null
    if (typeof zar.firstPayoutMznReceived === 'number' && zar.firstPayoutMznReceived > 0) {
      payinAmountMzn = zar.firstPayoutMznReceived
    }
    if (typeof zar.firstPayoutMznLandedAtMs === 'number' && zar.firstPayoutMznLandedAtMs > 0) {
      receivedAtMs = zar.firstPayoutMznLandedAtMs
    }
    if (typeof zar.firstPayoutSellRate === 'number' && zar.firstPayoutSellRate > 0) {
      fxRate = zar.firstPayoutSellRate
    }

    const tx = txSnap && 'exists' in txSnap && txSnap.exists() ? txSnap.data() || {} : null
    if (tx) {
      const refCandidates = [
        tx.bankConfirmationRef,
        tx.receivingBankRef,
        tx.bankStatementId,
        tx.externalBankRef,
        tx.bankTxnId,
      ]
      for (const c of refCandidates) {
        if (typeof c === 'string' && c.trim()) {
          bankConfirmationRef = c.trim()
          break
        }
      }
      if (
        typeof tx.destinationAccountHolder === 'string' &&
        tx.destinationAccountHolder.trim()
      ) {
        beneficiaryName = tx.destinationAccountHolder.trim()
      }
    }

    // Activity may carry the bank confirmation once ops/ingest starts writing it.
    const fromItem = (item as { bankConfirmationRef?: string }).bankConfirmationRef
    if (!bankConfirmationRef && typeof fromItem === 'string' && fromItem.trim()) {
      bankConfirmationRef = fromItem.trim()
    }
  } catch (error) {
    console.warn('[PoP] extras load failed', error)
  }

  return {
    beneficiaryName,
    payerName,
    payinAmountMzn,
    receivedAtMs,
    fxRate,
    paymentReference,
    bankConfirmationRef,
  }
}

async function publishPublicProof(fields: PayoutProofFields): Promise<void> {
  const user = getFirebaseAuth().currentUser
  if (!user) return
  try {
    const token = await user.getIdToken()
    const record: PublicPayoutProofRecord = {
      id: fields.proofId,
      documentNo: fields.documentNo,
      statusLabel: fields.statusLabel,
      payoutAmountLabel: fields.payoutAmountLabel,
      payoutAmountZar: fields.payoutAmountZar,
      beneficiaryName: fields.beneficiaryName,
      payoutBankName: fields.payoutBankName,
      payoutAccountLast4: fields.payoutAccountLast4,
      paidAtLabel: fields.paidAtLabel,
      paymentReference: fields.paymentReference,
      payinId: fields.payinId,
      partNo: fields.partNo,
      partTotal: fields.partTotal,
      issuedAtMs: Date.now(),
    }
    await fetch('/api/payout-proof/publish', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(record),
    })
  } catch (error) {
    console.warn('[PoP] publish verify record failed', error)
  }
}

function drawPanel(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number
) {
  doc.setFillColor(246, 245, 241)
  doc.roundedRect(x, y, w, h, 4, 4, 'F')
}

function drawKeyValue(
  doc: jsPDF,
  y: number,
  label: string,
  value: string,
  opts?: { mono?: boolean }
): number {
  const left = MARGIN
  const right = PAGE_W - MARGIN
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(94, 94, 102)
  doc.text(label, left, y)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(24, 24, 27)
  doc.text(value, right, y, { align: 'right' })
  void opts
  doc.setDrawColor(226, 222, 211)
  doc.setLineWidth(0.2)
  doc.line(left, y + 3.2, right, y + 3.2)
  return y + 8
}

/**
 * Generate a one-page A4 proof-of-payment PDF for a confirmed desk payout.
 */
export async function downloadPayoutProofPdf(
  item: ActivityItem,
  feed?: ActivityItem[] | null
): Promise<{ omittedBankConfirmation: boolean }> {
  const extras = await loadExtras(item)
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://www.mozpaga.xyz'
  const fields = buildPayoutProofFields(item, feed, { ...extras, origin })

  const [
    lamp,
    flagMz,
    flagZa,
    payinBank,
    payoutBank,
    qrDataUrl,
  ] = await Promise.all([
    fetchAsDataUrl('/assets/icons/paga-proof-lamp.png'),
    fetchAsDataUrl('/assets/icons/flag-mz.png'),
    fetchAsDataUrl('/assets/icons/flag-za.png'),
    loadBankTile(fields.payinBankSlug),
    loadBankTile(fields.payoutBankSlug),
    QRCode.toDataURL(fields.verifyUrl, {
      margin: 1,
      width: 256,
      errorCorrectionLevel: 'M',
      color: { dark: '#18181B', light: '#FFFFFF' },
    }),
  ])

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  let y = MARGIN

  // Header
  if (lamp) doc.addImage(lamp, 'PNG', MARGIN, y, 9, 9)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.setTextColor(24, 24, 27)
  doc.text('Proof of payment', MARGIN + 12, y + 4.2)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(94, 94, 102)
  doc.text('PAGA · Mozambique → South Africa', MARGIN + 12, y + 8.2)
  doc.setFontSize(9)
  doc.text(`Document ${fields.documentNo}`, PAGE_W - MARGIN, y + 3.5, { align: 'right' })
  doc.text(`Issued ${fields.issuedAtLabel}`, PAGE_W - MARGIN, y + 7.5, { align: 'right' })
  y += 16

  // Status pill
  doc.setFillColor(221, 243, 232)
  doc.roundedRect(MARGIN, y, 22, 7, 3.5, 3.5, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(47, 122, 85)
  doc.text(fields.statusLabel, MARGIN + 11, y + 4.6, { align: 'center' })
  y += 12

  // Hero amount
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(28)
  doc.setTextColor(24, 24, 27)
  doc.text(fields.payoutAmountLabel, MARGIN, y)
  y += 8
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.setTextColor(24, 24, 27)
  const hero =
    `paid to ${fields.beneficiaryName} at ${fields.payoutBankName} ··${fields.payoutAccountLast4} in South Africa on ${fields.paidAtLabel}.`
  const heroLines = doc.splitTextToSize(hero, PAGE_W - MARGIN * 2)
  doc.text(heroLines, MARGIN, y)
  if (payoutBank) {
    doc.addImage(payoutBank, 'PNG', MARGIN + 38, y - 4.5, 5, 5)
  }
  y += heroLines.length * 5 + 6

  // From / To panels
  const panelW = (PAGE_W - MARGIN * 2 - 4) / 2
  const panelH = 36
  drawPanel(doc, MARGIN, y, panelW, panelH)
  drawPanel(doc, MARGIN + panelW + 4, y, panelW, panelH)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(94, 94, 102)
  doc.text('FROM MOZAMBIQUE', MARGIN + 5, y + 6)
  doc.text('TO SOUTH AFRICA', MARGIN + panelW + 9, y + 6)
  if (flagMz) doc.addImage(flagMz, 'PNG', MARGIN + 38, y + 2.8, 3.5, 3.5)
  if (flagZa) doc.addImage(flagZa, 'PNG', MARGIN + panelW + 42, y + 2.8, 3.5, 3.5)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(24, 24, 27)
  doc.text(fields.payinAmountLabel, MARGIN + 5, y + 14)
  doc.text(fields.payoutAmountLabel, MARGIN + panelW + 9, y + 14)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.text(fields.payerName, MARGIN + 5, y + 20)
  doc.text(fields.beneficiaryName, MARGIN + panelW + 9, y + 20)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(94, 94, 102)
  doc.text(`into ${fields.payinBankName}`, MARGIN + 5, y + 25)
  doc.text(
    `into ${fields.payoutBankName} ··${fields.payoutAccountLast4}`,
    MARGIN + panelW + 9,
    y + 25
  )
  doc.text(`Received ${fields.receivedAtLabel}`, MARGIN + 5, y + 30)
  doc.text(`Paid ${fields.paidAtLabel}`, MARGIN + panelW + 9, y + 30)
  if (payinBank) doc.addImage(payinBank, 'PNG', MARGIN + 28, y + 21.5, 4, 4)
  if (payoutBank) doc.addImage(payoutBank, 'PNG', MARGIN + panelW + 32, y + 21.5, 4, 4)
  y += panelH + 8

  // Route
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(94, 94, 102)
  doc.text('ROUTE', MARGIN, y)
  if (payinBank) doc.addImage(payinBank, 'PNG', MARGIN + 16, y - 3.5, 5, 5)
  if (payoutBank) doc.addImage(payoutBank, 'PNG', MARGIN + 23, y - 3.5, 5, 5)
  if (fields.settlementTimeLabel) {
    doc.setFont('helvetica', 'normal')
    doc.text(
      `Settled in ${fields.settlementTimeLabel}`,
      PAGE_W - MARGIN,
      y,
      { align: 'right' }
    )
  }
  y += 8

  // Details
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(94, 94, 102)
  doc.text('DETAILS', MARGIN, y)
  y += 6
  if (fields.paymentReference) {
    y = drawKeyValue(doc, y, 'Payment reference', fields.paymentReference)
  }
  if (fields.payinId) {
    y = drawKeyValue(
      doc,
      y,
      'Pay-in ID',
      `# ${fields.payinId} · part ${fields.partNo} of ${fields.partTotal}`
    )
  }
  if (fields.fxRateLabel) {
    y = drawKeyValue(doc, y, 'Exchange rate', fields.fxRateLabel)
  }
  y = drawKeyValue(doc, y, 'Fees', fields.feesLine)
  y = drawKeyValue(doc, y, 'Payout method', fields.payoutMethod)
  if (fields.bankConfirmationRef) {
    y = drawKeyValue(
      doc,
      y,
      `Bank confirmation (${fields.payoutBankName})`,
      fields.bankConfirmationRef
    )
  }
  y += 4

  // Parts (multi only)
  if (fields.parts && fields.parts.length > 1) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(94, 94, 102)
    doc.text(
      `ALL PARTS OF PAY-IN # ${fields.payinId || fields.documentNo}`,
      MARGIN,
      y
    )
    y += 6
    for (const part of fields.parts) {
      y = drawKeyValue(
        doc,
        y,
        `Part ${part.no} · ${part.paidAtLabel}`,
        part.amountLabel
      )
    }
    const totalZar = fields.parts.reduce((sum, p) => sum + p.amountZar, 0)
    y = drawKeyValue(doc, y, 'Total', formatDeskMajorZar(totalZar))
    y += 2
  }

  // Verify panel near footer
  const verifyY = Math.max(y + 4, PAGE_H - 48)
  drawPanel(doc, MARGIN, verifyY, PAGE_W - MARGIN * 2, 22)
  if (qrDataUrl) doc.addImage(qrDataUrl, 'PNG', MARGIN + 3, verifyY + 3, 16, 16)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(24, 24, 27)
  doc.text('Verify this document', MARGIN + 22, verifyY + 8)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(94, 94, 102)
  const verifyLines = doc.splitTextToSize(
    `Scan the code or visit ${fields.verifyUrlDisplay}. The details shown there must match this page.`,
    PAGE_W - MARGIN * 2 - 26
  )
  doc.text(verifyLines, MARGIN + 22, verifyY + 13)

  // Footer
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(138, 138, 146)
  doc.text(fields.issuerLegalLine, MARGIN, PAGE_H - 14)
  const foot = doc.splitTextToSize(
    `This document confirms that PAGA paid the amount above to the account shown. The receiving bank’s own records are final. Questions: ${fields.supportContact}.`,
    PAGE_W - MARGIN * 2
  )
  doc.text(foot, MARGIN, PAGE_H - 10)

  const blob = doc.output('blob')
  const filename = `paga-proof-${fields.documentNo.toLowerCase()}.pdf`
  await publishPublicProof(fields)
  await triggerDownload(blob, filename)

  return { omittedBankConfirmation: !fields.bankConfirmationRef }
}
