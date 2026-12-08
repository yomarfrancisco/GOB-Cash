/**
 * Operator desk agent — live schedule + shared pay-in accounts (read-only tools).
 * Mirrors product cut-off 15:00 SAST / delivery 09:00 next operating morning.
 */
import { sastParts, sastToUtcMs } from '../routing/routingTime'
import { roundMajor } from '../treasury/reserveBooks'

export const DESK_PAY_CUTOFF = { hour: 15, minute: 0 } as const
export const DESK_DELIVERY_OPEN = { hour: 9, minute: 0 } as const

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export type DeskYmd = { year: number; month: number; day: number }

export const DESK_PAYIN_ACCOUNTS = [
  {
    id: 'MOZA',
    bankShort: 'MOZA',
    bankFull: 'Moza Banco',
    recipient: 'WOLF DIGITAL, LDA.',
    nib: '000800006256068410128',
  },
  {
    id: 'BIM',
    bankShort: 'BIM',
    bankFull: 'Millennium BIM',
    recipient: 'YGOR OMAR FRANCISCO',
    nib: '000100000125482294457',
  },
  {
    id: 'FNB',
    bankShort: 'FNB',
    bankFull: 'FNB Mozambique',
    recipient: 'BRICS AI, EI',
    nib: '001400004829002310141',
  },
  {
    id: 'STANDARD',
    bankShort: 'Standard',
    bankFull: 'Standard Bank',
    recipient: 'GESTAO DA IND NAC DE VIDROS LDA',
    nib: '000301170437590101592',
  },
] as const

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function ymdFromParts(p: { year: number; month: number; day: number }): DeskYmd {
  return { year: p.year, month: p.month, day: p.day }
}

function addCalendarDays(d: DeskYmd, days: number): DeskYmd {
  const utc = Date.UTC(d.year, d.month - 1, d.day) + days * 24 * 3600 * 1000
  const x = new Date(utc)
  return { year: x.getUTCFullYear(), month: x.getUTCMonth() + 1, day: x.getUTCDate() }
}

function weekdayOf(d: DeskYmd): number {
  return new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay()
}

function isRestDay(d: DeskYmd): boolean {
  return weekdayOf(d) === 0
}

function nextOperatingDay(d: DeskYmd): DeskYmd {
  let x = d
  for (let i = 0; i < 8; i++) {
    if (!isRestDay(x)) return x
    x = addCalendarDays(x, 1)
  }
  return x
}

/**
 * Cycle day a pay-in at `nowMs` joins (15:00 cut-off; Sunday rest).
 * Delivery is 09:00 SAST on the next operating morning after that cycle day.
 */
export function deskPayCycleDay(nowMs: number): DeskYmd {
  const p = sastParts(nowMs)
  const today = ymdFromParts(p)
  const afterCutoff =
    p.hour > DESK_PAY_CUTOFF.hour ||
    (p.hour === DESK_PAY_CUTOFF.hour && p.minute >= DESK_PAY_CUTOFF.minute)

  if (isRestDay(today)) return today
  if (afterCutoff) return addCalendarDays(today, 1)
  return today
}

export function formatDeskClockLabel(ms: number): string {
  const p = sastParts(ms)
  return `${WD[p.weekday]} ${pad2(p.hour)}:${pad2(p.minute)} SAST`
}

export type DeskOperatorSchedule = {
  cutoff: string
  cutoffAtMs: number
  cutoffLabel: string
  deliveryAtMs: number
  deliveryLabel: string
  nextLiquidityOpen: string
  payByBanks: string
}

export function computeDeskOperatorSchedule(nowMs: number = Date.now()): DeskOperatorSchedule {
  const cycleDay = deskPayCycleDay(nowMs)
  const cutoffDay = nextOperatingDay(cycleDay)
  const cutoffAtMs = sastToUtcMs(
    cutoffDay.year,
    cutoffDay.month,
    cutoffDay.day,
    DESK_PAY_CUTOFF.hour,
    DESK_PAY_CUTOFF.minute
  )
  const deliveryDay = nextOperatingDay(addCalendarDays(cutoffDay, 1))
  const deliveryAtMs = sastToUtcMs(
    deliveryDay.year,
    deliveryDay.month,
    deliveryDay.day,
    DESK_DELIVERY_OPEN.hour,
    DESK_DELIVERY_OPEN.minute
  )
  return {
    cutoff: '15:00 SAST',
    cutoffAtMs,
    cutoffLabel: formatDeskClockLabel(cutoffAtMs),
    deliveryAtMs,
    deliveryLabel: formatDeskClockLabel(deliveryAtMs),
    nextLiquidityOpen: formatDeskClockLabel(deliveryAtMs),
    payByBanks: 'BIM or Moza (also FNB / Standard — same reference)',
  }
}

export function roundSellRateDisplay(rate: number): number {
  return Math.round((Number(rate) || 0) * 100) / 100
}

/** MZN → ZAR at sell rate (cent round). */
export function convertMznToZar(amountMzn: number, sellRate: number): number {
  const rate = Number(sellRate) || 0
  if (!(rate > 0)) return 0
  return roundMajor((Number(amountMzn) || 0) / rate)
}

/** ZAR → MZN at sell rate (cent round). */
export function convertZarToMzn(amountZar: number, sellRate: number): number {
  const rate = Number(sellRate) || 0
  if (!(rate > 0)) return 0
  return roundMajor((Number(amountZar) || 0) * rate)
}
