import type { ActivityItem } from '@/store/activity'
import {
  FUND_MZN_ACCOUNTS,
  indexForFundAccountNumber,
} from '@/lib/notifications/fundMznAccounts'
import { MZN_PER_ZAR, sellMznPerZar, zarToMzn } from '@/lib/mznZar'
import {
  formatDeskMajorMzn,
  formatDeskMinorZar,
  formatDeskRateMtPerZar,
} from '@/lib/desk/deskMoneyFormat'
import { DAILY_LIQUID_ZAR_CAP } from '@/lib/fx/transitDayClock'

export type FundIntroLocale = 'en' | 'pt'

const NBSP = '\u00a0'

export type FundIntroCopyOpts = {
  bankFull?: string
  sellMznPerZar?: number | null
  instantCapZar?: number
  /** True when we can claim this inbound is the fastest among options. */
  claimFastest?: boolean
}

function resolveWireAmounts(
  item: ActivityItem,
  sellMznPerZarProp: number | null
): { zar: number; mzn: number } {
  const liveSell =
    typeof sellMznPerZarProp === 'number' && sellMznPerZarProp > 0
      ? sellMznPerZar(sellMznPerZarProp)
      : sellMznPerZar(MZN_PER_ZAR)
  const zar =
    typeof item.fundTargetZar === 'number' && item.fundTargetZar > 0
      ? item.fundTargetZar
      : typeof item.amount?.value === 'number'
        ? item.amount.value
        : 0
  const mzn =
    typeof item.fundTargetMzn === 'number' && item.fundTargetMzn > 0
      ? item.fundTargetMzn
      : zarToMzn(zar, liveSell)
  return { zar, mzn }
}

function resolveLiveSell(sellMznPerZarProp?: number | null): number {
  return typeof sellMznPerZarProp === 'number' && sellMznPerZarProp > 0
    ? sellMznPerZar(sellMznPerZarProp)
    : sellMznPerZar(MZN_PER_ZAR)
}

/** Instant cap as board 51.1: "R100 000" with non-breaking spaces. */
export function formatFundIntroInstantCap(zar = DAILY_LIQUID_ZAR_CAP): string {
  const n = Math.round(Math.max(0, Number(zar) || 0))
  const grouped = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)
  return `R${grouped}`
}

export function fundIntroTitle(
  locale: FundIntroLocale,
  item?: ActivityItem,
  opts?: FundIntroCopyOpts
): string {
  if (item?.routingAction === 'fund_wire') {
    const { mzn } = resolveWireAmounts(item, opts?.sellMznPerZar ?? null)
    if (mzn > 0) {
      return locale === 'pt'
        ? `Envie ${formatDeskMajorMzn(mzn)}.`
        : `Send ${formatDeskMajorMzn(mzn)}.`
    }
  }
  const bank =
    opts?.bankFull ||
    FUND_MZN_ACCOUNTS[indexForFundAccountNumber(item?.fundAccountNumber)]?.bankFull ||
    FUND_MZN_ACCOUNTS[0].bankFull
  return locale === 'pt' ? `Envie MZN para ${bank}.` : `Send MZN to ${bank}.`
}

export function fundIntroLine(
  locale: FundIntroLocale,
  item?: ActivityItem,
  opts?: FundIntroCopyOpts
): string {
  if (item?.routingAction === 'fund_wire') {
    const { zar } = resolveWireAmounts(item, opts?.sellMznPerZar ?? null)
    if (zar > 0) {
      return locale === 'pt'
        ? `Recebe cerca de ${formatDeskMinorZar(zar)}.`
        : `You get about ${formatDeskMinorZar(zar)}.`
    }
  }

  const rate = formatDeskRateMtPerZar(resolveLiveSell(opts?.sellMznPerZar))
  const cap = formatFundIntroInstantCap(opts?.instantCapZar ?? DAILY_LIQUID_ZAR_CAP)
  const claimFastest =
    typeof opts?.claimFastest === 'boolean'
      ? opts.claimFastest
      : FUND_MZN_ACCOUNTS.length > 1
  const restEn = `${cap} is instant; the rest in parts that all land within 24${NBSP}h.`
  const restPt = `${cap} é instantâneo; o resto em partes que chegam todas em 24${NBSP}h.`

  if (locale === 'pt') {
    return claimFastest
      ? `A via mais rápida hoje, a ${rate}. ${restPt}`
      : `Taxa de hoje ${rate}. ${restPt}`
  }
  return claimFastest
    ? `Fastest way in today, at ${rate}. ${restEn}`
    : `Today's rate ${rate}. ${restEn}`
}

export function fundIntroPrimaryLabel(locale: FundIntroLocale, watching: boolean): string {
  if (locale === 'pt') return watching ? 'A acompanhar a transferência' : 'Já enviei'
  return watching ? 'Watching for your transfer' : "I've sent it"
}

/** Shared by FundMznIntroCard wire amounts. */
export { resolveWireAmounts }
