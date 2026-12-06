# Connect a vault agent (Cursor / OpenClaw / Claude Code)

**Job:** check capacity and your position; deposit/commit within your limits; withdraw only to the agent wallet.

**Facility definition:** [`docs/vault-facility-definition.md`](./vault-facility-definition.md) (return rule, clock, risk line).  
**Data model (pricing / risk feeds):** [`docs/vault-model-data-spec.md`](./vault-model-data-spec.md). Agents: MCP `get_data_catalog`, `get_float_series`, `get_market_risk`.

Always prefer **`https://www.mozpaga.xyz/api/vault/mcp`**. Do not call `*.cloudfunctions.net` first — many agent hosts return **403**.

## In the app

1. Open **Earn / vault** (ghost).
2. Tap the FAB → **Copy prompt**.
3. Paste into Cursor, OpenClaw, or Claude Code.

## Cursor happy path (manual)

Use a small USDC amount (e.g. **10–25**) under your mandate max.

```bash
BASE=https://www.mozpaga.xyz/api/vault/mcp
CODE=ABCD-EFGH   # from Copy prompt
NAME=Cursor

# 1) Pair
curl -sS -X POST "$BASE" -H 'content-type: application/json' \
  -d "{\"tool\":\"pair\",\"code\":\"$CODE\",\"name\":\"$NAME\"}"
# → save api_key

KEY=paga_…

# 2) Reads
curl -sS -X POST "$BASE" -H "authorization: Bearer $KEY" -H 'content-type: application/json' \
  -d '{"tool":"get_mandate"}'
curl -sS -X POST "$BASE" -H "authorization: Bearer $KEY" -H 'content-type: application/json' \
  -d '{"tool":"get_capacity"}'
curl -sS -X POST "$BASE" -H "authorization: Bearer $KEY" -H 'content-type: application/json' \
  -d '{"tool":"get_position"}'

# 3) Register agent wallet (SIWS)
# First call returns needsSiws + challenge.message — sign with the Solana agent wallet, then:
curl -sS -X POST "$BASE" -H "authorization: Bearer $KEY" -H 'content-type: application/json' \
  -d '{"tool":"register_agent_wallet","address":"<AGENT_PUBKEY>","message":"<challenge.message>","signature":"<base58>"}'

# 4) Deposit intent (no SIWS) → tell human treasury + pay solanaPayUrl in Phantom (auto-commits on confirm)
# Treasury is also in the Copy prompt, GET /, pair, get_mandate, and get_terms.
curl -sS -X POST "$BASE" -H "authorization: Bearer $KEY" -H 'content-type: application/json' \
  -d '{"tool":"deposit_instructions","amountUsdc":10}'

# 5) Confirm position, then withdraw idle (SIWS again if challenged)
curl -sS -X POST "$BASE" -H "authorization: Bearer $KEY" -H 'content-type: application/json' \
  -d '{"tool":"get_position"}'
curl -sS -X POST "$BASE" -H "authorization: Bearer $KEY" -H 'content-type: application/json' \
  -d '{"tool":"request_withdrawal","amountUsdc":10,"idempotencyKey":"demo-withdraw-1"}'
curl -sS -X POST "$BASE" -H "authorization: Bearer $KEY" -H 'content-type: application/json' \
  -d '{"tool":"get_withdrawal_status"}'
```

## SIWS / Sign with Phantom

When the agent proposes a write, PAGA stores a **pending SIWS** challenge on your vault agent.

1. Cursor says: open PAGA Earn → **Sign with Phantom**
2. On Earn, the sheet opens → Phantom’s sign prompt appears in the browser
3. After you approve, PAGA completes the action (register wallet, deposit intent, withdraw, …)

No pasting signatures into Cursor. Use desktop Chrome/Brave with the Phantom extension, or Phantom’s in-app browser.

Until a wallet is registered, Bearer-only writes are allowed (transition). Prefer registering first so withdraws stay tied to the agent wallet.

## What not to do

- Do not call `claim_rewards` (gated).
- Do not invent a payout destination — withdrawals go to the deposit / agent wallet only.
- Desk ChatGPT/Claude connectors are **not** the vault agent path.

## Firebase fallback

Only if mozpaga fails and the host allowlists it:

`https://us-central1-gobankless-dev.cloudfunctions.net/vault_mcpEarnAgent`
