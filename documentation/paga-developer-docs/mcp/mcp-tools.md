# MCP tools

Source of truth: `src/lib/paga/unifiedMcpCatalog.ts`. Below is the catalog with scope and example shape.

## pair — scope: none

Exchange a one-time code for an API key.

**Input:** `{ "code": "ABCD-EFGH", "name": "Cursor" }`

**Example:**

```bash
curl -sS -X POST https://www.mozpaga.xyz/api/paga/pair \
  -H 'content-type: application/json' \
  -d '{"code":"ABCD-EFGH","name":"Cursor"}'
```

**Output (shape):** `api_key`, `scopes`, mandate summaries, MCP/REST URLs.

***

## get\_rates — corridor.read

Live MZN/ZAR **sell** rate, 15:00 SAST cut-off, 09:00 delivery hints, pay-in helpers.

**Input:** `{ }` (auth via Bearer) or `{ "api_key": "…" }`

***

## get\_payments — corridor.read

Operator ref, wallet vs instant liquidity, residual queue, schedule, recent activity.

***

## get\_linked\_banks — corridor.read

Verified payout banks (**masked**). Read-only.

***

## get\_mandate — corridor.read

Scopes + desk/vault mandates. Confirms payouts disabled.

***

## register\_agent\_wallet — corridor.read (unlock)

SIWS register Solana agent wallet. Successful approval path upgrades pairing toward `vault.allocate`.

**Input:** `{ "address", "message", "signature" }`

***

## get\_capacity — vault.allocate

Cycle capacity / utilisation.

## get\_position — vault.allocate

Agent vault position.

## get\_terms — vault.allocate

Facility terms (clock, return rule, risk).

## get\_risk\_disclosure — vault.allocate

Supplier risk disclosure.

## get\_withdrawal\_status — vault.allocate

Pending + recent withdrawals.

## get\_withdrawal — vault.allocate

**Input:** `{ "id": "…" }`

## get\_cycle\_history — vault.allocate

**Input:** `{ "limit": 20 }`

## get\_cycle\_risk — vault.allocate

Delivery / cycle risk summary.

## get\_opportunity — vault.allocate

Live opportunity feed.

## deposit\_instructions — vault.allocate

Treasury + Solana Pay URL.

**Input:** `{ "amountUsdc": 100 }`

## commit\_to\_cycle — vault.allocate

Commit idle residual (SIWS may apply).

**Input:** `{ "amountUsdc": 100, "idempotencyKey": "…" }`

## request\_withdrawal — vault.allocate

Withdraw idle/offered USDC to the **agent wallet only** (SIWS).

**Input:** `{ "amountUsdc": 50, "idempotencyKey": "…" }`

## cancel\_offer — vault.allocate

Cancel open offer/commitment.

**Input:** `{ "amountUsdc": 50, "idempotencyKey": "…" }`

***

## Not in unified MCP catalog

Legacy vault-only analytics may still appear on vault REST: `get_data_catalog`, `get_float_series`, `get_market_risk`. Prefer OpenAPI for those.

## Explicitly unavailable

* `split_payout` / any customer payout execution
* `claim_rewards` (gated)
