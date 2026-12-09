# FAQ

Answers map to the questions developers ask first. Details live on the linked pages.

### 1. What can I build with this, in one paragraph?

Agents and services that **watch the MZ→ZA corridor** (rates, liquidity, payment progress) and optionally **allocate USDC under an owner mandate**. You cannot instruct payouts to customer banks. See [Overview](../).

### 2. MCP or REST? Same credentials?

Use **MCP** in agent hosts; **REST** in your own code. **Same pairing / `api_key`**. See [MCP overview](mcp/mcp-overview.md) and [REST overview](rest/rest-overview.md).

### 3. How do I get credentials without a sales call?

Sign up → Copy prompt in the app → `pair` with the code → save `api_key`. [Quickstart](quickstart/quickstart-cursor.md).

### 4. Is there a sandbox or test mode with fake money?

**TODO — not exposed as a public agent sandbox in code.** There is no documented “fake pay-in / fake payout” simulator for third-party developers. Do not invent test rails. See [Errors and ops](errors-test-mode-status.md).

### 5. What can a paired agent do on day one?

**Day one:** `corridor.read` — `get_rates`, `get_payments`, `get_linked_banks`, `get_mandate`, and `register_agent_wallet` (to unlock capital). **Not day one:** vault allocate tools until wallet + active mandate. **Never:** customer payouts. [Pairing and scopes](pairing-and-scopes.md).

### 6. Can an agent ever move a customer's payout?

**No.** Desk mandate forces `canSplitPayouts`, `canHoldRands`, and `canConvertReward` off. `split_payout` stays disabled for agent keys. Payouts are owner/app flows only.

### 7. How do I register an agent wallet and set a mandate?

`register_agent_wallet` with SIWS (Phantom). Owner sets limits in the app (**Set limits** / Approve) or via vault mandate update callables. Fields: `maxAllocationUsdc`, `maxCommitmentHours`, `redeemToWallet`, corridors, `minReturnPct`. [Mandate](concepts/mandate.md), [Vault and capital](vault-and-capital.md).

### 8. Which chain and USDC contract? Wrong asset?

**Solana** mainnet. Mint `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` (native USDC). Send only that mint to the treasury from `deposit_instructions`. **TODO:** exact recovery path for wrong mint/network is not fully documented in public APIs — treat as lost unless support recovers it.

### 9. How is the exchange rate determined? Quote validity?

Sell quote = ExchangeRate-API **mid × 1.05 × 1.12** (= mid × **1.176**). Base cost is mid × 1.05. Live value: `get_rates` or `GET /api/fx/latest` (MZN field is already sell). **No separate sell-quote TTL in the agent API** — re-fetch for every decision. FX HTTP cache is \~120s server-side. [Rates and fees](concepts/rates-and-fees.md).

### 10. Where do fees appear?

**Included in the sell rate** (markup over mid/cost). There is no separate agent fee schedule in the MCP catalog. Desk/operator fee lines may appear in ledger copy — always prefer the quoted Mt/R from `get_rates`.

### 11. Payment lifecycle and notifications?

Track via **`get_payments`** (polling). Statuses and residual queue come from that payload. **No agent outbound webhooks** in the current API. App-side KYC webhook (`/api/webhooks/didit`) is internal. [Payments](payments-and-guarantees.md).

### 12. How is a payment split into parts?

The desk plans **legs** across bank windows / channels. Agents **read** plan and activity; they do not choose or execute splits. See `get_payments` and desk activity. [Parts and windows](concepts/parts-windows-and-routes.md).

### 13. Bank window closes or a part fails?

Desk **reroutes** within operating rules. Customer-facing commitment and refund timing: see [Payments and guarantees](payments-and-guarantees.md). **TODO:** public SLA table for “window closed → refund in X” is not fully spelled out in agent OpenAPI — mark product follow-up.

### 14. Limits and cut-offs?

* Pay-in / conversion cut-off: **15:00 SAST** (from `get_rates` / terms).
* Delivery / return window: **09:00 SAST**.
* Desk float ceiling referenced in terms: **R100,000 / user / day** (desk float).
* Vault caps: read live `get_terms` / `get_capacity` (`maxUsdcPerWallet`, `maxUsdcPerCycle`).
* Mandate: owner-set `maxAllocationUsdc`, `maxCommitmentHours` (server default mandate seed includes 5000 USDC / 48h — live values win).

### 15. Supported banks?

Moz pay-in and SA payout banks are returned live (`get_rates`, `get_linked_banks`). If a beneficiary bank is not linkable in-app, the owner must use a supported SA account. **TODO:** static exhaustive bank list for docs — prefer live tools.

### 16. Proof of payment programmatically?

Public page `https://www.mozpaga.xyz/v/{proofId}`. Data: `GET /api/public/payout-proof?id=`. [Proof](concepts/proof-of-payment.md).

### 17. Vault returns — how calculated, when, in what?

Suppliers earn **40% of vault-attributable margin** on capital **actually used**, not a fixed APY. Accrual unit **PAG** until claim (claim currently **feature-gated**). Variable; read `get_terms` / facility docs. [PAG rewards](concepts/pag-rewards.md).

### 18. Withdrawals?

`request_withdrawal` → **deposit / agent wallet only**, SLA **≤24h**. Mid-cycle in-use capital cannot leave; idle/offered can (cancel offer first). Agents cannot withdraw to arbitrary addresses.

### 19. Rate limits, errors, idempotency?

Writes: send **`Idempotency-Key`**. Exact public rate-limit numbers: **TODO** (not published in OpenAPI). Errors: HTTP + JSON from each route; treat 401 as revoked/invalid key.

### 20. Token scope, lifetime, revoke?

Scopes on the key: `corridor.read` always after pair; `vault.allocate` when wallet + active mandate. **No API key TTL in code** — lives until revoke. Disconnect in app / `desk_revokeAgent` + `vault_revokeAgent` revokes. Disconnect returns header to spark immediately.

### 21. Personal / banking data?

`get_linked_banks` returns **masked** verified banks. Payments payloads include refs and operational fields needed for routing — not raw card data. Protect keys; treat responses as sensitive. [Security](security-and-compliance.md).

### 22. Regulatory boundaries?

PAGA operates as **FSP 52815** (signup). Corridor is MZ↔ZA. **TODO:** published matrix of who may onboard from which countries as an API consumer — not fully encoded in OpenAPI.

### 23. Breaking changes?

**TODO:** no formal agent API versioning policy published beyond path prefixes (`/api/vault/rest/v1`). Announce via changelog; prefer additive fields.

### 24. Help and response time?

`hello@mozpaga.xyz` (connectors), `info@mozpaga.xyz` (product/privacy). **TODO:** committed response-time SLA not in repo.
