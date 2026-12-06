# Vault pricing & risk — data specification

**Audience:** engineers, product, and vault MCP agents.  
**Facility definition (product / return / clock / risk):** [`docs/vault-facility-definition.md`](./vault-facility-definition.md) — wins over conflicting copy.  
**Principle:** PAGA’s own logs are the spine. Free public sources fill benchmarks, calendars, FX, peg, network health, and sovereign/bank context. Do **not** show “Sample data” badges in the UI. Until a series has enough history, charts fall back quietly to the demand / AR(1) models in `rateChartSeries.ts`.

**Canonical collections** live in Firestore unless noted. MCP tools that expose them are listed per row.

---

## Status legend

| Status | Meaning |
|---|---|
| **LIVE** | Written by production jobs / already consumed by UI or MCP |
| **PARTIAL** | Some fields exist; not the full plan shape |
| **BUILD** | Specced; implement next |
| **MANUAL** | Human entry or scrape on a slow cadence |
| **CONFIG** | Versioned constants we set |

---

## A. Internal data

| # | Parameter | Store | Cadence | Feeds | Status | Notes |
|---|---|---|---|---|---|---|
| 1 | Payment / capital cycle timestamps & amounts | `vaultCycles/{YYYY-MM-DD}` | Daily commit 15:00 SAST / settle 09:35 SAST | Cycle time, on-time, economics | **LIVE** (vault capital shape) | Not yet the five payment-stage timestamps (quote→prefund→payout→accepted→USDC back). Those remain fragmented across desk / EN_ROUTE. MCP: `get_cycles`, `get_cycle_history`, `get_cycle_risk`. |
| 2 | Vault float snapshots `U(t)` | `vaultFloatSnapshots/{id}` + `vaultFloatSnapshots/latest` | Every 15 min | Today vault-use area, spot use %, demand forecast inputs | **LIVE** (job + metrics wire) | Doc shape below. Charts use live past samples when present; future remains forecast. Cannot backfill. |
| 3 | Queued offers / demand | `vaultCapitalOffers`, `vaultOpportunity/current` | Live | Forecast Û, capacity | **LIVE** / **PARTIAL** | Amount + status solid; absolute `dueAtMs` weak. MCP: `get_capacity`, `get_opportunity`. |
| 4 | Route events | `routeEvidence` → `routeBeliefs` | Event-driven | Route failures, latency, capacity | **PARTIAL** | Auth/decline/zar_available wired; capture/delay/chargeback incomplete. Not yet folded into Cycle risk UI. |
| 5 | Bank exposure (balance × hours) | `bankExposure` (planned) | Hourly or on transfer | Banks driver | **BUILD** | Only aggregate `treasury/zarReserve`, `treasury/mznReserve` today. |
| 6 | Loss / recall / payout errors | `lossEvents` (planned) | Event-driven | Loss model | **BUILD** | `FIRST_LOSS_BUFFER_USDC` constant only. |
| 7 | Cycle economics | `vaultCycles` settle fields + user `vaultEvents` | Daily settle | Reward ≤ margin, supplier share | **LIVE** | `margin*`, `providerShare*`, `filledUsdc`. |

### `vaultFloatSnapshots` document shape

```ts
{
  atMs: number
  cycleDay: string              // SAST YYYY-MM-DD
  corridor: 'MZN_ZAR'
  idleUsdc: number
  offeredUsdc: number
  usedUsdc: number
  suppliedUsdc: number          // idle+offered+used
  openOfferUsdc: number
  demandUsdc: number
  filledUsdc: number
  /** filled/demand — opportunity metric, not U(t) */
  fillUtilizationPct: number
  /** used / supplied × 100 — rate-panel U(t) */
  vaultInUsePct: number
  treasuryUsdcOnChain: number | null
  zarReserve: number
  mznReserve: number
  cycleReturnPct: number
  usdZar: number | null
  source: 'cron' | 'manual'
  updatedAt: Timestamp
}
```

Doc id: `{cycleDay}_{HHmm}` (SAST). Also merge into `vaultFloatSnapshots/latest`.

---

## B. External free sources

| # | Parameter | Source | Cadence | Use | Status | Licence / caveats |
|---|---|---|---|---|---|---|
| 8 | Benchmark USDC yield (Aave) | DefiLlama `yields.llama.fi` / pro-api | Daily | Context only — not our price spine | **BUILD** | Free host `/pools` deprecated; prefer keyed or cache. |
| 9 | Public holidays ZA + MZ + payroll | `data/holidays-za-mz.json` (committed); optional ToolboxDay refresh | Yearly + config | Demand shape, on-time | **LIVE** (static file) | Payroll: 25th + month-end in config. |
| 10 | ZAR/USD + MZN/USD | ExchangeRate-API (existing hourly) + Frankfurter SARB/BM (planned) | Hourly / daily | Display + corridor reference | **LIVE** (ERA) / **BUILD** (official CB) | FX is not supplier risk. |
| 11 | USDC peg | DefiLlama `stablecoins.llama.fi?includePrices=true` | Hourly | Stress if &lt; $0.995 | **LIVE** (collector) | Peg ≠ Circle attestation. |
| 12 | Solana health | `status.solana.com/api/v2/summary.json` + RPC `getHealth` | 15 min | Payment systems | **BUILD** | Statuspage incident history sparse. |
| 13 | Sovereign risk premium | Damodaran `ctryprem.xlsx` + Moody’s press | 2×/year + on action | Country PD baseline | **MANUAL** | No free live agency API. |
| 14 | Bank ratings / financials | Scrape Relatório & Contas / Disciplina de Mercado (Std Bank MZ, Absa MZ, bim, FNB MZ) | Quarterly | Cap bank at sovereign | **MANUAL** | Scraping published PDFs is intended. |
| 15a | MZ USD Eurobond XS2051203862 | [African Eurobonds API](https://api.africaneurobonds.com/bonds/XS2051203862) | Daily close (19:30 UTC) | **Spread** over UST → Country chip | **LIVE** (collector) | Indicative dealer + model; not executable. Systematic product use may need licence (Terms §10). Store raw JSON + `price_source`. Prefer `market` basis; flag `model`. Match UST to **WAL (~3y)**, not calendar 2031. |
| 15b | MZN T-bill auctions (91/182/364) | Banco de Moçambique money-market page + Excel | Per auction → scrape monthly | Secondary Banks driver | **BUILD** | Domestic funding cost, not default signal. |
| 15c | MZN OT coupons / auction rates | BM reports + BVM notices | Quarterly hand/scrape | Context only | **MANUAL** | No free secondary OT YTM curve. |
| 15d | US Treasury yield (matching WAL) | FRED CSV `DGS3` (or Treasury daily curve) | Daily | Eurobond spread denominator | **LIVE** (collector) | Free. |

### Eurobond spread rule (Country chip)

```
spreadBps = (askYieldPct - ustWalYieldPct) * 100
```

- Amber if spread rises **≥ ~200 bp in 7 days** (tunable in `riskConfig`).
- Adjusts Mozambique default probability **between** Damodaran updates.
- Do **not** drive the chip off raw yield alone.

---

## C. Manual / scrape

| Item | Source | Cadence |
|---|---|---|
| BM / SARB convertibility notices | bancomoc.mz / SARB media | On publication |
| Bank / rail outages | Own `routeEvidence` first; bank status pages | As needed |
| Bank cut-offs per leg | Config | Quarterly |
| Damodaran / rating actions | Excel + press releases | 2×/year + events |
| Bank financial PDFs | Bank IR pages | Quarterly |

---

## D. Parameters we set — `riskConfig`

Collection: `riskConfig/current` (+ `riskConfig/versions/{version}` on change).

| Key | Default (illustrative) | Role |
|---|---|---|
| `targetUsePct` | 70 | Utilisation kink U* |
| `rateFloorPct` / `rateAtTargetPct` / `rateCeilingPct` | 0.55 / 1.5 / 3.0 | Curve |
| `forwardPremiumCap` | 0.88 | Max skill weight toward rush |
| `lgl` | (set) | Loss given liquidation |
| `firstLossBufferUsdc` | 250_000 | Buffer |
| `riskAmberPct` / `riskRedPct` | 5 / 15 | Risk level thresholds |
| `countrySpreadAmberBpsWeek` | 200 | Eurobond spread jump |
| `usdcPegAlert` | 0.995 | Peg stress |
| `version` | semver / integer | Every change logged |

---

## E. Estimation thresholds (quiet fallbacks — no UI badge)

| Parameter | Needs before replacing model |
|---|---|
| On-time Cycle tab | ≥ 30 `vaultCycles` |
| Demand curve shape | ≥ 30 days of float snapshots |
| Forecast skill w_max, H | ≥ 60 days forecast vs actual |
| Delivery hazard (five outcomes) | 60–90 days cycles |
| Fitted loss tail | Years — use named stress scenarios |

---

## F. Infrastructure

| Concern | Choice |
|---|---|
| Storage | Firestore (existing) |
| Schedulers | Firebase Pub/Sub (same as vault commit/settle). **Not** GitHub Actions cron for market data. |
| Single read object | `useCycleRisk()` / MCP `get_cycle_risk` — keep UI and agents aligned |
| Float job | `vault_writeFloatSnapshot` — `every 15 minutes` |
| Market job | `vault_collectMarketData` — hourly (peg) + daily close fields |

---

## G. MCP surface (agents)

| Tool | Returns |
|---|---|
| `get_data_catalog` | This spec’s machine summary: row id, status, collection, cadence |
| `get_float_series` | Latest + recent `vaultFloatSnapshots` |
| `get_market_risk` | Eurobond quote, UST, spread, USDC peg, `riskConfig` version |
| `get_capacity` / `get_opportunity` / `get_cycles` / `get_cycle_risk` | Existing |

Reference setup: `docs/vault-agent-cursor-setup.md`. MCP URL: `https://www.mozpaga.xyz/api/vault/mcp`.

---

## H. UI consumers

| UI | Live inputs today | Still model / placeholder |
|---|---|---|
| Earn rate panel — Today chart | Live `vaultInUsePct` + past use samples when snapshots exist; rates from use curve | Future use (forecast); rates if no samples |
| Earn rate panel — 30 days | `vaultRateSnapshots` / cycles when ≥7 plausible days | Else AR(1) calm series; use% derived |
| Earn earn-lines | Balance / min baseline × rates | — |
| Cycle risk / drivers | Cycle hints when enough history | Driver copy / odds still placeholder until calibrated |
| Country chip | When `marketRisk/latest` has spread | Until first successful collect |

---

## I. Non-obtainable for free

- Live Moody’s / S&P / Fitch feeds  
- Counterparty nostro balances (ours only)  
- Historical intraday `U(t)` before snapshots started  
- Calibrated five-outcome odds without our cycle log  
- Continuous Circle reserve streaming API  
- Reliable secondary MZN OT yield curve  

---

*Last updated: 2026-12-05. Update this file when a row’s Status changes.*
