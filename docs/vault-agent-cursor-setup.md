# Connect a vault agent (Cursor / OpenClaw / Claude Code)

**Job:** check capacity and your position; deposit/commit within your limits; withdraw only to the agent wallet.

**Facility definition:** [`docs/vault-facility-definition.md`](./vault-facility-definition.md) (return rule, clock, risk line).  
**Data model (pricing / risk feeds):** [`docs/vault-model-data-spec.md`](./vault-model-data-spec.md).

**Same key, same vault, same rules** — two transports:

| Transport | URL |
|---|---|
| **MCP** (prefer) | `https://www.mozpaga.xyz/api/vault/mcp` — JSON-RPC `initialize` / `tools/list` / `tools/call` |
| **REST OpenAPI** | `https://www.mozpaga.xyz/api/vault/rest/v1/openapi.json` |
| **REST base** | `https://www.mozpaga.xyz/api/vault/rest/v1` |

Do not call `*.cloudfunctions.net` first — many agent hosts return **403**.

Legacy `POST { "tool": "…" }` on the MCP URL still works but is **deprecated**.

## In the app

1. Open **Earn / vault** (ghost).
2. Tap the FAB → **Copy prompt**.
3. Paste into Cursor, OpenClaw, or Claude Code. Register the MCP URL if the host supports MCP servers; otherwise follow OpenAPI.

## Connect (once)

Pairing code is in the Copy prompt (15 min).

**MCP**

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"pair","arguments":{"code":"ABCD-EFGH","name":"Cursor"}}}
```

**REST**

```bash
curl -sS -X POST https://www.mozpaga.xyz/api/vault/rest/v1/pair \
  -H 'content-type: application/json' \
  -d '{"code":"ABCD-EFGH","name":"Cursor"}'
```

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
