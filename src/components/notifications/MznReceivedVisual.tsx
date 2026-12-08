'use client'

import { useEffect, useRef, useState } from 'react'
import type { ActivityItem } from '@/store/activity'
import { MZN_PER_ZAR, mznToZar, sellMznPerZar } from '@/lib/mznZar'
import {
  formatDeskMajorMzn,
  formatDeskMajorZar,
  formatDeskRateMtPerZar,
  parseDeskMoneyToken,
} from '@/lib/desk/deskMoneyFormat'
import { CountryFlag, FLAG_MZ } from '@/components/notifications/DeskCorridorFlags'
import styles from './MznReceivedVisual.module.css'

const MOZA_TILE = '/assets/banks/bank-moza.png'

const ANIM_MS = 2400

function parseMajor(raw: string | undefined | null): number | null {
  return parseDeskMoneyToken(raw)
}

export function isMznReceivedNotice(item: ActivityItem): boolean {
  if (typeof item.id === 'string' && item.id.startsWith('mzn-recv-day-')) return true
  if (item.routingAction !== 'bank_notice') return false
  const title = String(item.title || item.dropdownTitle || '')
  return /^MZN received$/i.test(title) || /^Mt .+ received\.?$/i.test(title)
}

export function mznReceivedDisplayTitle(item: ActivityItem): string {
  const totalMzn = resolveTotalMzn(item)
  if (totalMzn > 0) return `${formatDeskMajorMzn(totalMzn)} received.`
  const t = String(item.title || '').trim()
  return t || 'MZN received'
}

export function mznReceivedDisplaySentence(
  item: ActivityItem,
  sellMznPerZarMid?: number | null
): string {
  void item
  const liveSell =
    typeof sellMznPerZarMid === 'number' && sellMznPerZarMid > 0
      ? sellMznPerZar(sellMznPerZarMid)
      : sellMznPerZar(MZN_PER_ZAR)
  return `In Mozambique, at ${formatDeskRateMtPerZar(liveSell)}. Converting to rand now.`
}

/** Board 52.1 — country flag in the message; bank tile lives on the card. */
export function MznReceivedSentence({
  sellMznPerZar: sellMid = null,
}: {
  sellMznPerZar?: number | null
}) {
  const liveSell =
    typeof sellMid === 'number' && sellMid > 0 ? sellMznPerZar(sellMid) : sellMznPerZar(MZN_PER_ZAR)
  const rate = formatDeskRateMtPerZar(liveSell)
  return (
    <p className={styles.sentence}>
      In <CountryFlag src={FLAG_MZ} label="Mozambique" size={16} /> <strong>Mozambique</strong>, at{' '}
      <strong>{rate}</strong>. Converting to rand now.
    </p>
  )
}

function resolveTotalMzn(item: ActivityItem): number {
  if (typeof item.amount?.value === 'number' && item.amount.value > 0) {
    return Math.abs(item.amount.value)
  }
  const totalRow = item.deskLedgerRows?.find((row) => /^Total today$/i.test(row.label))
  const fromTotal = parseMajor(totalRow?.value)
  if (fromTotal && fromTotal > 0) return fromTotal
  const sum = (item.deskLedgerRows || []).reduce((acc, row) => {
    if (/^Total today$/i.test(row.label)) return acc
    const n = parseMajor(row.value)
    return acc + (n && n > 0 ? n : 0)
  }, 0)
  return sum > 0 ? Math.round(sum * 100) / 100 : 0
}

/**
 * Daily Moza credit: ID-1 MZN card that counts up to today's received total
 * (replaces the transfer ledger table). Same casing as “What lands on your card”.
 */
export function MznReceivedVisual({
  item,
  sellMznPerZar: sellMid = null,
}: {
  item: ActivityItem
  sellMznPerZar?: number | null
}) {
  const totalMzn = resolveTotalMzn(item)
  const liveSell =
    typeof sellMid === 'number' && sellMid > 0 ? sellMznPerZar(sellMid) : sellMznPerZar(MZN_PER_ZAR)
  const totalZar = mznToZar(totalMzn, liveSell)

  const rootRef = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState(false)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    const node = rootRef.current
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true)
          obs.disconnect()
        }
      },
      { threshold: 0.35 }
    )
    obs.observe(node)
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    if (!inView || !(totalMzn > 0)) {
      setProgress(totalMzn > 0 ? 0 : 1)
      return
    }
    let frame = 0
    const started = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / ANIM_MS)
      const eased = 1 - Math.pow(1 - t, 3)
      setProgress(eased)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [inView, totalMzn, item.id])

  const shownMzn = totalMzn * progress
  const shownZar = totalZar * progress
  const fillPct = Math.max(0, Math.min(100, progress * 100))

  return (
    <div className={styles.root} ref={rootRef} aria-label="MZN received today">
      <section className={styles.watch} aria-label="What landed">
        <div className={styles.watchHeader}>
          <h3 className={styles.watchTitle}>What landed</h3>
          <div className={styles.watchBank}>
            <img
              className={styles.watchBankTile}
              src={MOZA_TILE}
              alt=""
              width={20}
              height={20}
              draggable={false}
            />
            <span className={styles.watchBankName}>Moza Banco</span>
          </div>
        </div>
        <div className={styles.miniCard} aria-hidden>
          <div className={styles.lane}>MZN</div>
          <div className={styles.amt}>{formatDeskMajorMzn(shownMzn)}</div>
          <div className={styles.approx}>≈ {formatDeskMajorZar(shownZar)}</div>
          <span className={styles.ratePill}>{formatDeskRateMtPerZar(liveSell)}</span>
          <span
            className={styles.liqTrack}
            title="Received today"
            role="img"
            aria-label={`Received ${Math.round(fillPct)} percent of today’s total`}
          >
            <span className={styles.liqFill} style={{ width: `${fillPct}%` }} />
          </span>
        </div>
        <p className={styles.explain}>
          <span className={styles.explainIcon} aria-hidden>
            <span className={styles.explainIconBar} />
          </span>
          <span>
            Today’s Moza credits count up on your <strong>MZN card</strong>. Converting to rand
            next.
          </span>
        </p>
      </section>
    </div>
  )
}
