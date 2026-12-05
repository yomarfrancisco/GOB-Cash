# Vault model data — live feed report

**Generated:** 2026-12-05 (post build-out).  
**Spec:** [`vault-model-data-spec.md`](./vault-model-data-spec.md)

This report answers: what is live, and what already feeds the Earn UI / MCP.

---

## Feeding the Earn UI today

| Surface | Input | Live? | Behaviour |
|---|---|---|---|
| Today chart — grey vault-use area | `vaultFloatSnapshots` via `vault_capitalMetrics.floatSeries` | **Yes, when snapshots exist** | Past slots use nearest live sample (≤45 min). Future stays on demand forecast. If no samples yet, full mock demand curve. |
| Today chart — rate line | Derived from use via kink + forward premium | **Yes when float samples present** | Same past/future split as use. |
| Today — vault-use % in key | `model.vaultInUsePct` | **Yes when float samples present** | Else mock from demand curve at “now”. |
| 30-day rate line | `vaultRateSnapshots` / cycles | **Partial** | Live if ≥7 plausible daily returns; else calm AR(1) mock. |
| 30-day use area | Derived from returns until daily avg use logged | **Mostly model** | Not yet averaged from float snapshots by day. |
| Earn lines (Today / 30d) | Balance × rates | **Yes** | Min $5 000 baseline when empty. |
| Cycle tab / delivery risk | `vaultCycles` hints | **Partial** | On-time counts improve with history; driver odds still placeholders. |
| Country chip (spread) | `marketRisk/latest` eurobond spread | **Collector live; UI chip not yet bound** | Data lands in Firestore hourly; no Earn Country chip wired in this pass. |

---

## Jobs & collections shipped this build

| Job / artifact | Schedule | Store | UI / MCP |
|---|---|---|---|
| `vault_writeFloatSnapshot` | every 15 min | `vaultFloatSnapshots/*` + `latest` | Rate panel via `vault_capitalMetrics` |
| `vault_collectMarketData` | every 1 hour | `marketRisk/eurobond_mz`, `usdc_peg`, `latest` | MCP `get_market_risk`; UI chip TBD |
| `riskConfig/current` | seed on first metrics/collect | `riskConfig` | Metrics + MCP catalog |
| `data/holidays-za-mz.json` | committed yearly | repo | Ready for demand calendar (not yet applied to chart) |
| MCP `get_data_catalog` | on demand | — | Agents |
| MCP `get_float_series` | on demand | float snapshots | Agents |
| MCP `get_market_risk` | on demand | marketRisk | Agents |

---

## Still not live (spec status BUILD / MANUAL)

- Per-bank exposure hours (`bankExposure`)
- `lossEvents` ledger
- Full route-event → Cycle risk fold
- MZN T-bill monthly scrape (15b)
- MZN OT quarterly hand log (15c)
- Solana status → Payment systems driver
- Damodaran / bank PDF scrapes
- DefiLlama Aave benchmark (optional context)
- Frankfurter official SARB/BM FX alongside ExchangeRate-API
- Country chip UI binding to `spreadBps`
- Applying holiday JSON to demand curve / weekend effects beyond existing weekend mock

---

## Deploy note

Cron jobs only run after Cloud Functions deploy. Until the first successful `vault_writeFloatSnapshot`, the Today chart continues on the quiet demand forecast (no UI badge). After ~1–2 hours of snapshots, past vault-use should track live `vaultInUsePct`.
