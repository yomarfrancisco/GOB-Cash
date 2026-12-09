# Connect a vault agent (Cursor / OpenClaw / Claude Code)

**Job:** check capacity and your position; deposit/commit within your limits; withdraw only to the agent wallet.

**Facility definition:** [`docs/vault-facility-definition.md`](./vault-facility-definition.md) (return rule, clock, risk line).  
**Data model (pricing / risk feeds):** [`docs/vault-model-data-spec.md`](./vault-model-data-spec.md).

**One PAGA MCP for routing + vault** — capital tools appear when scoped.

| Transport | URL |
|---|---|
| **MCP** (prefer) | `https://www.mozpaga.xyz/api/paga/mcp` |
| **Pair** | `https://www.mozpaga.xyz/api/paga/pair` |
| **REST OpenAPI** (unchanged) | `https://www.mozpaga.xyz/api/vault/rest/v1/openapi.json` |
| **REST base** (unchanged) | `https://www.mozpaga.xyz/api/vault/rest/v1` |

`/api/vault/mcp` aliases the unified server. Do not call `*.cloudfunctions.net` first.

Corridor reads (`get_rates`, `get_payments`, …) are always on the pairing. USDC allocation tools require `vault.allocate` (approved wallet + active mandate), enforced server-side. If you already paired from the routing desk, Copy prompt on Earn **upgrades** that pairing — no second install.

## In the app

1. Open **Earn / vault** (ghost) or Routing (lamp).
2. Tap the FAB → **Copy prompt** (wording matches the desk; MCP URL is the same).
3. Paste into **Cursor, OpenClaw, or Claude**. Register `https://www.mozpaga.xyz/api/paga/mcp` if the host supports MCP; otherwise follow OpenAPI / REST.

## Connect (once)

Pairing code is in the Copy prompt (15 min) unless you are upgrading an existing pair.

**MCP**

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"pair","arguments":{"code":"ABCD-EFGH","name":"Cursor"}}}
```

**REST**

```bash
curl -sS -X POST https://www.mozpaga.xyz/api/paga/pair \
  -H 'content-type: application/json' \
  -d '{"code":"ABCD-EFGH","name":"Cursor"}'
```

Vault REST pair still works: `POST /api/vault/rest/v1/pair`.

Save `api_key`. All later calls: `Authorization: Bearer <api_key>`.

## Writes

Send **`Idempotency-Key`** on every POST write (header preferred; `idempotencyKey` in JSON also accepted).

Withdrawals: `POST /rest/v1/withdrawals` then `GET /rest/v1/withdrawals/{id}` (or MCP `get_withdrawal` with `{id}`).

## SIWS / Sign with Phantom

When a write returns `needsSiws`:

1. Open PAGA Earn → **Sign with Phantom**
2. Do not invent or paste signatures into chat

## What not to do

- Do not call `claim_rewards` (gated).
- Do not invent a payout destination — withdrawals go to the deposit / agent wallet only.
- Desk ChatGPT/Claude connectors are **not** the vault agent path.

## Firebase fallback

Only if mozpaga fails and the host allowlists it:

`https://us-central1-gobankless-dev.cloudfunctions.net/vault_mcpEarnAgent`
