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
const FONT = 'DMSans'
/** WinAnsi-safe middot used in bank ··last4 lines. */
const DOT = '\u00B7'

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

async function fetchAsBase64(path: string): Promise<string | null> {
  try {
    const url = path.startsWith('http') ? path : `${window.location.origin}${path}`
    const res = await fetch(url)
    if (!res.ok) return null
    const buf = await res.arrayBuffer()
    let binary = ''
    const bytes = new Uint8Array(buf)
    const chunk = 0x8000
    for (let i = 0; i < bytes.length; i += chunk) {
      const slice = bytes.subarray(i, Math.min(i + chunk, bytes.length))
      for (let j = 0; j < slice.length; j++) {
        binary += String.fromCharCode(slice[j]!)
      }
    }
    return btoa(binary)
  } catch {
    return null
  }
}

async function loadBankTile(slug: string): Promise<string | null> {
  const primary = payoutProofBankTileSrc(slug)
  const img = await fetchAsDataUrl(primary)
  if (img) return img
  return (
    (await fetchAsDataUrl(`/assets/banks/bank-${slug}.png`)) ||
    (await fetchAsDataUrl('/assets/banks/bank-generic-512.png')) ||
    (await fetchAsDataUrl('/assets/banks/bank-generic.png'))
  )
}

function isTouchPhone(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  if (/Android|iPhone|iPod|Mobile/i.test(ua)) return true
  // iPadOS desktop UA
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
}

/**
 * Show the PDF. window.open(blob) is blocked after async work on mobile.
 * On phones, blob + download opens the system PDF viewer (Quick Look / Chrome).
 * On desktop, use an in-app iframe overlay.
 */
function openPdfViewer(blob: Blob, filename: string): void {
  const pdfBlob =
    blob.type === 'application/pdf'
      ? blob
      : new Blob([blob], { type: 'application/pdf' })
  const url = URL.createObjectURL(pdfBlob)

  if (isTouchPhone()) {
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.rel = 'noopener'
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    // Keep blob alive while the system viewer loads.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return
  }

  const existing = document.getElementById('paga-pop-pdf-viewer')
  if (existing) existing.remove()

  const root = document.createElement('div')
  root.id = 'paga-pop-pdf-viewer'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Proof of payment')
  Object.assign(root.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483646',
    background: '#0a0a0a',
    display: 'flex',
    flexDirection: 'column',
  } as CSSStyleDeclaration)

  const bar = document.createElement('div')
  Object.assign(bar.style, {
    flex: '0 0 auto',
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '12px 14px',
    background: '#111',
    color: '#f5f5f5',
    fontFamily: 'system-ui, -apple-system, sans-serif',
  } as CSSStyleDeclaration)

  const title = document.createElement('div')
  title.textContent = filename
  Object.assign(title.style, {
    flex: '1',
    minWidth: '0',
    fontSize: '14px',
    fontWeight: '600',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  } as CSSStyleDeclaration)

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.textContent = 'Close'
  Object.assign(closeBtn.style, {
    appearance: 'none',
    border: '0',
    borderRadius: '10px',
    padding: '10px 12px',
    background: '#2a2a2a',
    color: '#fff',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
  } as CSSStyleDeclaration)
  closeBtn.onclick = () => {
    root.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }

  bar.appendChild(title)
  bar.appendChild(closeBtn)

  const frame = document.createElement('iframe')
  frame.title = filename
  frame.src = url
  Object.assign(frame.style, {
    flex: '1',
    width: '100%',
    border: '0',
    background: '#525659',
  } as CSSStyleDeclaration)

  root.appendChild(bar)
  root.appendChild(frame)
  document.body.appendChild(root)
}

async function triggerDownload(blob: Blob, filename: string): Promise<void> {
  openPdfViewer(blob, filename)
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
      (typeof profile.fullName === 'string' && profile.fullName.trim()) || payerName

    const zar = zarSnap.data() || {}
    const details = (zar.firstPayoutDetails || {}) as {
      accountHolderName?: string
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

async function installFonts(doc: jsPDF): Promise<boolean> {
  const [regular, bold] = await Promise.all([
    fetchAsBase64('/fonts/DMSans-Regular.ttf'),
    fetchAsBase64('/fonts/DMSans-Bold.ttf'),
  ])
  if (!regular || !bold) return false
  doc.addFileToVFS('DMSans-Regular.ttf', regular)
  doc.addFont('DMSans-Regular.ttf', FONT, 'normal')
  doc.addFileToVFS('DMSans-Bold.ttf', bold)
  doc.addFont('DMSans-Bold.ttf', FONT, 'bold')
  return true
}

function setFont(doc: jsPDF, weight: 'normal' | 'bold', size: number) {
  doc.setFont(FONT, weight)
  doc.setFontSize(size)
}

function drawPanel(doc: jsPDF, x: number, y: number, w: number, h: number) {
  doc.setFillColor(246, 245, 241)
  doc.roundedRect(x, y, w, h, 4, 4, 'F')
}

/** Small right-pointing arrow (avoids Unicode → which Helvetica/latin subsets mangle). */
function drawArrow(doc: jsPDF, x: number, y: number, color: [number, number, number]) {
  doc.setDrawColor(...color)
  doc.setFillColor(...color)
  doc.setLineWidth(0.45)
  doc.line(x, y, x + 3.2, y)
  doc.triangle(x + 3.2, y, x + 2.1, y - 0.9, x + 2.1, y + 0.9, 'F')
}

function drawKeyValue(doc: jsPDF, y: number, label: string, value: string): number {
  const left = MARGIN
  const right = PAGE_W - MARGIN
  setFont(doc, 'normal', 10)
  doc.setTextColor(94, 94, 102)
  doc.text(label, left, y)
  setFont(doc, 'bold', 10)
  doc.setTextColor(24, 24, 27)
  doc.text(value, right, y, { align: 'right' })
  doc.setDrawColor(226, 222, 211)
  doc.setLineWidth(0.2)
  doc.line(left, y + 3.4, right, y + 3.4)
  return y + 8.5
}

type InlineChunk =
  | { kind: 'text'; text: string; weight?: 'normal' | 'bold'; color?: [number, number, number] }
  | { kind: 'image'; dataUrl: string; size: number }
  | { kind: 'gap'; mm: number }

/** Draw a single line of mixed text + images with proper spacing (no overlap). */
function drawInlineRow(
  doc: jsPDF,
  x: number,
  y: number,
  chunks: InlineChunk[],
  opts?: { maxWidth?: number }
): number {
  const maxWidth = opts?.maxWidth ?? PAGE_W - MARGIN - x
  let cursor = x
  const startX = x
  let lineY = y
  const lineH = 5

  const advance = (w: number) => {
    if (cursor + w > startX + maxWidth && cursor > startX) {
      cursor = startX
      lineY += lineH
    }
    cursor += w
  }

  for (const chunk of chunks) {
    if (chunk.kind === 'gap') {
      advance(chunk.mm)
      continue
    }
    if (chunk.kind === 'image') {
      const size = chunk.size
      if (cursor + size > startX + maxWidth && cursor > startX) {
        cursor = startX
        lineY += lineH
      }
      doc.addImage(chunk.dataUrl, 'PNG', cursor, lineY - size * 0.72, size, size)
      cursor += size + 1.2
      continue
    }
    setFont(doc, chunk.weight || 'normal', 11)
    if (chunk.color) doc.setTextColor(...chunk.color)
    else doc.setTextColor(24, 24, 27)
    const words = chunk.text.split(/(\s+)/)
    for (const word of words) {
      if (!word) continue
      const w = doc.getTextWidth(word)
      if (cursor + w > startX + maxWidth && cursor > startX && !/^\s+$/.test(word)) {
        cursor = startX
        lineY += lineH
      }
      doc.text(word, cursor, lineY)
      cursor += w
    }
  }
  return lineY + 2
}

function bankLast4(fields: PayoutProofFields): string {
  return `${fields.payoutBankName} ${DOT}${DOT}${fields.payoutAccountLast4}`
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

  const [lamp, flagMz, flagZa, payinBank, payoutBank, qrDataUrl] = await Promise.all([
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
  const fontsOk = await installFonts(doc)
  if (!fontsOk) {
    // Fallback still works, but warn — layout assumes DM Sans metrics.
    console.warn('[PoP] DM Sans failed to load; using Helvetica')
    doc.setFont('helvetica', 'normal')
  }

  /*
   * Static hero band — absolute slots so skipped optional details below never
   * collapse into header / Paid / amount. jsPDF baselines sit under glyphs, so
   * the amount needs explicit clearance under the Paid pill for its ascent.
   */
  const HERO = {
    headerTop: MARGIN,
    /** Extra air under the title/corridor line before the Paid pill. */
    headerH: 34,
    pillTop: MARGIN + 34,
    pillH: 7.5,
    /** Baseline for 32pt amount — keep ≥11mm below pill bottom. */
    amountBaseline: MARGIN + 34 + 7.5 + 12,
    amountBandBottom: MARGIN + 34 + 7.5 + 12 + 4,
    sentenceTop: MARGIN + 34 + 7.5 + 12 + 8,
  } as const

  // —— Header (fixed) ——
  {
    const y = HERO.headerTop
    const lampSize = 18
    if (lamp) doc.addImage(lamp, 'PNG', MARGIN, y, lampSize, lampSize)
    const titleLeft = MARGIN + lampSize + 3
    setFont(doc, 'bold', 18)
    doc.setTextColor(24, 24, 27)
    doc.text('Proof of payment', titleLeft, y + 7)

    setFont(doc, 'normal', 9.5)
    doc.setTextColor(94, 94, 102)
    const subY = y + 12.5
    const pagaBit = `PAGA ${DOT} Mozambique `
    doc.text(pagaBit, titleLeft, subY)
    const arrowX = titleLeft + doc.getTextWidth(pagaBit) + 0.6
    drawArrow(doc, arrowX, subY - 1.1, [94, 94, 102])
    doc.text(' South Africa', arrowX + 4.2, subY)

    setFont(doc, 'normal', 9.5)
    doc.setTextColor(94, 94, 102)
    const docLabel = 'Document '
    setFont(doc, 'bold', 9.5)
    const docNoW = doc.getTextWidth(fields.documentNo)
    setFont(doc, 'normal', 9.5)
    const docLabelW = doc.getTextWidth(docLabel)
    doc.text(docLabel, PAGE_W - MARGIN - docNoW - docLabelW, y + 3.2)
    setFont(doc, 'bold', 9.5)
    doc.setTextColor(24, 24, 27)
    doc.text(fields.documentNo, PAGE_W - MARGIN, y + 3.2, { align: 'right' })
    setFont(doc, 'normal', 9.5)
    doc.setTextColor(94, 94, 102)
    doc.text(`Issued ${fields.issuedAtLabel}`, PAGE_W - MARGIN, y + 7.5, {
      align: 'right',
    })
  }

  // —— Paid pill (fixed — always present on a proof) ——
  {
    const y = HERO.pillTop
    setFont(doc, 'bold', 9.5)
    const pillLabel = fields.statusLabel || 'Paid'
    const pillW = Math.max(22, doc.getTextWidth(pillLabel) + 14)
    doc.setFillColor(221, 243, 232)
    doc.roundedRect(MARGIN, y, pillW, HERO.pillH, 3.6, 3.6, 'F')
    doc.setDrawColor(47, 122, 85)
    doc.setLineWidth(0.55)
    doc.line(MARGIN + 3.2, y + 3.8, MARGIN + 4.6, y + 5.2)
    doc.line(MARGIN + 4.6, y + 5.2, MARGIN + 7.2, y + 2.7)
    doc.setTextColor(47, 122, 85)
    doc.text(pillLabel, MARGIN + 9.5, y + 5.1)
  }

  // —— Hero amount (fixed band under pill) ——
  {
    setFont(doc, 'bold', 32)
    doc.setTextColor(24, 24, 27)
    doc.text(fields.payoutAmountLabel, MARGIN, HERO.amountBaseline)
  }

  // —— Hero sentence (starts at reserved slot; may wrap downward) ——
  let y = drawInlineRow(
    doc,
    MARGIN,
    HERO.sentenceTop,
    [
      { kind: 'text', text: 'paid to ', weight: 'normal' },
      { kind: 'text', text: fields.beneficiaryName, weight: 'bold' },
      { kind: 'text', text: ' at ', weight: 'normal' },
      ...(payoutBank
        ? ([{ kind: 'image', dataUrl: payoutBank, size: 4.5 }] as InlineChunk[])
        : []),
      { kind: 'text', text: bankLast4(fields), weight: 'bold' },
      { kind: 'text', text: ' in ', weight: 'normal' },
      ...(flagZa ? ([{ kind: 'image', dataUrl: flagZa, size: 3.6 }] as InlineChunk[]) : []),
      { kind: 'text', text: ' South Africa', weight: 'normal' },
      {
        kind: 'text',
        text: ` on ${fields.paidAtLabel}.`,
        weight: 'normal',
        color: [94, 94, 102],
      },
    ],
    { maxWidth: PAGE_W - MARGIN * 2 }
  )
  // Body may skip optional rows, but never climb above the hero floor.
  y = Math.max(y + 8, HERO.sentenceTop + 14)

  // —— From / To panels ——
  const gap = 4
  const panelW = (PAGE_W - MARGIN * 2 - gap) / 2
  const panelH = 40
  drawPanel(doc, MARGIN, y, panelW, panelH)
  drawPanel(doc, MARGIN + panelW + gap, y, panelW, panelH)

  const drawCorridorPanel = (
    px: number,
    title: string,
    flag: string | null,
    amount: string,
    name: string,
    bankLine: string,
    bankImg: string | null,
    whenLine: string
  ) => {
    let cy = y + 6
    if (flag) doc.addImage(flag, 'PNG', px + 5, cy - 2.8, 3.6, 3.6)
    setFont(doc, 'bold', 8)
    doc.setTextColor(94, 94, 102)
    doc.text(title, px + (flag ? 10 : 5), cy)
    cy += 8
    setFont(doc, 'bold', 15)
    doc.setTextColor(24, 24, 27)
    doc.text(amount, px + 5, cy)
    cy += 6.5
    setFont(doc, 'bold', 9.5)
    doc.text(name, px + 5, cy)
    cy += 5.5
    setFont(doc, 'normal', 9)
    doc.setTextColor(94, 94, 102)
    doc.text('into ', px + 5, cy)
    let bx = px + 5 + doc.getTextWidth('into ')
    if (bankImg) {
      doc.addImage(bankImg, 'PNG', bx, cy - 3.2, 4, 4)
      bx += 5.2
    }
    doc.text(bankLine, bx, cy)
    cy += 5
    doc.text(whenLine, px + 5, cy)
  }

  drawCorridorPanel(
    MARGIN,
    'FROM MOZAMBIQUE',
    flagMz,
    fields.payinAmountLabel,
    fields.payerName,
    fields.payinBankName,
    payinBank,
    `Received ${fields.receivedAtLabel}`
  )
  drawCorridorPanel(
    MARGIN + panelW + gap,
    'TO SOUTH AFRICA',
    flagZa,
    fields.payoutAmountLabel,
    fields.beneficiaryName,
    bankLast4(fields),
    payoutBank,
    `Paid ${fields.paidAtLabel}`
  )
  y += panelH + 10

  // —— Route ——
  setFont(doc, 'bold', 8)
  doc.setTextColor(94, 94, 102)
  doc.text('ROUTE', MARGIN, y)
  let rx = MARGIN + 14
  const routeY = y - 3.2
  const routeBanks: Array<{ img: string | null; label: string }> = [
    { img: payinBank, label: fields.payinBankName },
    { img: payoutBank, label: fields.payoutBankName },
  ]
  for (let i = 0; i < routeBanks.length; i++) {
    const b = routeBanks[i]!
    if (b.img) {
      doc.addImage(b.img, 'PNG', rx, routeY, 5, 5)
      rx += 6.2
    }
    setFont(doc, 'bold', 9.5)
    doc.setTextColor(24, 24, 27)
    doc.text(b.label, rx, y)
    rx += doc.getTextWidth(b.label) + 3
    if (i < routeBanks.length - 1) {
      drawArrow(doc, rx, y - 1.1, [138, 138, 146])
      rx += 5.5
    }
  }
  if (fields.settlementTimeLabel) {
    setFont(doc, 'normal', 9.5)
    doc.setTextColor(94, 94, 102)
    const settled = `Settled in `
    const boldBit = fields.settlementTimeLabel
    setFont(doc, 'bold', 9.5)
    const boldW = doc.getTextWidth(boldBit)
    setFont(doc, 'normal', 9.5)
    const settledW = doc.getTextWidth(settled)
    const start = PAGE_W - MARGIN - settledW - boldW
    doc.text(settled, start, y)
    setFont(doc, 'bold', 9.5)
    doc.setTextColor(24, 24, 27)
    doc.text(boldBit, start + settledW, y)
  }
  y += 10

  // —— Details ——
  setFont(doc, 'bold', 8)
  doc.setTextColor(94, 94, 102)
  doc.text('DETAILS', MARGIN, y)
  y += 7
  if (fields.paymentReference) {
    y = drawKeyValue(doc, y, 'Payment reference', fields.paymentReference)
  }
  if (fields.payinId) {
    y = drawKeyValue(
      doc,
      y,
      'Pay-in ID',
      `# ${fields.payinId} ${DOT} part ${fields.partNo} of ${fields.partTotal}`
    )
  }
  if (fields.fxRateLabel) {
    y = drawKeyValue(doc, y, 'Exchange rate', fields.fxRateLabel)
  }
  y = drawKeyValue(doc, y, 'Fees', fields.feesLine.replace(/\u2014/g, '-'))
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

  if (fields.parts && fields.parts.length > 1) {
    setFont(doc, 'bold', 8)
    doc.setTextColor(94, 94, 102)
    doc.text(`ALL PARTS OF PAY-IN # ${fields.payinId || fields.documentNo}`, MARGIN, y)
    y += 7
    for (const part of fields.parts) {
      y = drawKeyValue(
        doc,
        y,
        `Part ${part.no} ${DOT} ${part.paidAtLabel}`,
        part.amountLabel
      )
    }
    const totalZar = fields.parts.reduce((sum, p) => sum + p.amountZar, 0)
    y = drawKeyValue(doc, y, 'Total', formatDeskMajorZar(totalZar))
    y += 2
  }

  // —— Verify ——
  const verifyH = 22
  const verifyY = Math.min(Math.max(y + 6, PAGE_H - 52), PAGE_H - 52)
  drawPanel(doc, MARGIN, verifyY, PAGE_W - MARGIN * 2, verifyH)
  if (qrDataUrl) doc.addImage(qrDataUrl, 'PNG', MARGIN + 3.5, verifyY + 3, 16, 16)
  setFont(doc, 'bold', 10.5)
  doc.setTextColor(24, 24, 27)
  doc.text('Verify this document', MARGIN + 24, verifyY + 8)
  setFont(doc, 'normal', 9)
  doc.setTextColor(94, 94, 102)
  const verifyLines = doc.splitTextToSize(
    `Scan the code or visit ${fields.verifyUrlDisplay}. The details shown there must match this page.`,
    PAGE_W - MARGIN * 2 - 28
  )
  doc.text(verifyLines, MARGIN + 24, verifyY + 13)

  // —— Footer ——
  setFont(doc, 'normal', 8)
  doc.setTextColor(138, 138, 146)
  doc.text(fields.issuerLegalLine.replace(/\u00B7/g, DOT), MARGIN, PAGE_H - 14)
  const foot = doc.splitTextToSize(
    `This document confirms that PAGA paid the amount above to the account shown. The receiving bank's own records are final. Questions: ${fields.supportContact}.`,
    PAGE_W - MARGIN * 2
  )
  doc.text(foot, MARGIN, PAGE_H - 10)

  const blob = doc.output('blob')
  const filename = `paga-proof-${fields.documentNo.toLowerCase()}.pdf`
  await publishPublicProof(fields)
  await triggerDownload(blob, filename)

  return { omittedBankConfirmation: !fields.bankConfirmationRef }
}
