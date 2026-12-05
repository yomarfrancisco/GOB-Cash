/**
 * Free external market inputs for Country / peg stress.
 * Spec: docs/vault-model-data-spec.md §B.11, §B.15a–d
 */
import * as functions from 'firebase-functions'
import * as admin from 'firebase-admin'
import { ensureRiskConfig } from './riskConfig'

function db() {
  return admin.firestore()
}

const EUROBOND_ISIN = 'XS2051203862'
const EUROBOND_URL = `https://api.africaneurobonds.com/bonds/${EUROBOND_ISIN}`
const USDC_STABLE_URL = 'https://stablecoins.llama.fi/stablecoins?includePrices=true'
/** 3y UST — matches MZ eurobond WAL ≈ 3y */
const FRED_DGS3_CSV = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS3'

type EurobondLive = {
  ask_yield?: number
  bid_yield?: number
  ask_price?: number
  bid_price?: number
  price_date?: string
  price_time?: string
  price_source?: string
  wal_years?: number
  stale?: boolean
}

function parseFredLastYield(csv: string): { date: string; yieldPct: number } | null {
  const lines = csv.trim().split(/\r?\n/).filter(Boolean)
  for (let i = lines.length - 1; i >= 1; i--) {
    const [date, raw] = lines[i].split(',')
    const y = Number(raw)
    if (date && Number.isFinite(y) && y > 0) {
      return { date: date.trim(), yieldPct: y }
    }
  }
  return null
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: {
      'user-agent': 'PAGA-vault-market-data/1.0 (+https://www.mozpaga.xyz)',
      accept: 'application/json',
    },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`)
  return res.json()
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      'user-agent': 'PAGA-vault-market-data/1.0 (+https://www.mozpaga.xyz)',
      accept: 'text/csv,*/*',
    },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`)
  return res.text()
}

export async function collectEurobondAndUst(): Promise<Record<string, unknown>> {
  const [bondJson, fredCsv] = await Promise.all([
    fetchJson(EUROBOND_URL),
    fetchText(FRED_DGS3_CSV),
  ])
  const bond = bondJson as { live?: EurobondLive; instrument?: { isin?: string; name?: string } }
  const live = bond.live || {}
  const askYieldPct =
    typeof live.ask_yield === 'number' ? Math.round(live.ask_yield * 10000) / 100 : null
  const bidYieldPct =
    typeof live.bid_yield === 'number' ? Math.round(live.bid_yield * 10000) / 100 : null
  const ust = parseFredLastYield(fredCsv)
  const ustYieldPct = ust?.yieldPct ?? null
  const spreadBps =
    askYieldPct != null && ustYieldPct != null
      ? Math.round((askYieldPct - ustYieldPct) * 100)
      : null

  const row = {
    atMs: Date.now(),
    isin: EUROBOND_ISIN,
    name: bond.instrument?.name || 'Mozambique 9% 2031 USD',
    askYieldPct,
    bidYieldPct,
    askPrice: live.ask_price ?? null,
    bidPrice: live.bid_price ?? null,
    priceDate: live.price_date ?? null,
    priceTime: live.price_time ?? null,
    priceSource: live.price_source ?? null,
    walYears: live.wal_years ?? null,
    stale: Boolean(live.stale),
    ustYieldPct,
    ustDate: ust?.date ?? null,
    ustSeries: 'DGS3',
    spreadBps,
    source: 'african_eurobonds+fred_dgs3',
    indicative: true,
    rawLive: live,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }

  const dayId = String(live.price_date || new Date().toISOString().slice(0, 10))
  await Promise.all([
    db().collection('marketRisk').doc('eurobond_mz').set(row, { merge: true }),
    db()
      .collection('marketRisk')
      .doc('eurobond_mz')
      .collection('closes')
      .doc(dayId)
      .set(row, { merge: true }),
    db()
      .collection('marketRisk')
      .doc('latest')
      .set(
        {
          atMs: row.atMs,
          eurobond: {
            isin: row.isin,
            askYieldPct,
            spreadBps,
            priceSource: row.priceSource,
            priceDate: row.priceDate,
          },
          ustYieldPct,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      ),
  ])
  return row
}

export async function collectUsdcPeg(): Promise<Record<string, unknown>> {
  const json = (await fetchJson(USDC_STABLE_URL)) as {
    peggedAssets?: Array<{ symbol?: string; name?: string; price?: number | null }>
  }
  const usdc = (json.peggedAssets || []).find(
    (a) => String(a.symbol || '').toUpperCase() === 'USDC'
  )
  const price = usdc?.price == null ? null : Number(usdc.price)
  const risk = await ensureRiskConfig()
  const alertBelow = Number(risk.usdcPegAlert) || 0.995
  const stressed = price != null && price < alertBelow

  const row = {
    atMs: Date.now(),
    symbol: 'USDC',
    price,
    alertBelow,
    stressed,
    source: 'defillama_stablecoins',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }
  await Promise.all([
    db().collection('marketRisk').doc('usdc_peg').set(row, { merge: true }),
    db()
      .collection('marketRisk')
      .doc('latest')
      .set(
        {
          atMs: row.atMs,
          usdcPeg: { price, stressed, alertBelow },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      ),
  ])
  return row
}

export async function collectMarketDataBundle(): Promise<Record<string, unknown>> {
  await ensureRiskConfig()
  const [eurobond, usdcPeg] = await Promise.allSettled([
    collectEurobondAndUst(),
    collectUsdcPeg(),
  ])
  return {
    ok: true,
    atMs: Date.now(),
    eurobond: eurobond.status === 'fulfilled' ? eurobond.value : { error: String(eurobond.reason) },
    usdcPeg: usdcPeg.status === 'fulfilled' ? usdcPeg.value : { error: String(usdcPeg.reason) },
  }
}

/** Hourly: peg + refresh eurobond/UST when reachable. */
export const vault_collectMarketData = functions
  .region('us-central1')
  .pubsub.schedule('every 1 hours')
  .onRun(async () => {
    const result = await collectMarketDataBundle()
    functions.logger.info('[marketData] collected', {
      eurobondOk: !(result.eurobond as { error?: string })?.error,
      pegOk: !(result.usdcPeg as { error?: string })?.error,
    })
    return null
  })
