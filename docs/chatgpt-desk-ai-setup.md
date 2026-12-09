# Connect an AI to PAGA (unified MCP)

Always use **`www.mozpaga.xyz`**. Do **not** call `*.cloudfunctions.net` first — many workspaces return **403**.

## One MCP, one pairing

| | URL |
|---|---|
| **MCP (prefer)** | `https://www.mozpaga.xyz/api/paga/mcp` |
| **Pair** | `https://www.mozpaga.xyz/api/paga/pair` |
| Desk REST (still works) | `https://www.mozpaga.xyz/api/desk/*` + OpenAPI |
| Vault REST (still works) | `https://www.mozpaga.xyz/api/vault/rest/v1` + OpenAPI |

Legacy `/api/desk/mcp` and `/api/vault/mcp` alias the unified server.

**Scopes:** every pairing gets `corridor.read` (rates, liquidity, payments). `vault.allocate` (USDC tools) appears only when the owner has an approved wallet and an active capital mandate — enforced server-side. Adding capital upgrades the same pairing (no second install). **Payouts stay disabled.**

Copy prompt text still differs by desk (routing vs Phantom focus); the MCP URL and pairing do not.

Hosts: **Cursor, OpenClaw, Claude** (same logos on both desks).

## Claude — public directory (OAuth, read-only corridor)

1. Connect MCP: `https://www.mozpaga.xyz/api/desk/public/mcp`  
2. Auth: **OAuth** — sign in on mozpaga → **Allow**  
3. Tools: `get_rates`, `get_payments`, `get_linked_banks`, `get_mandate` only  

Docs: `https://www.mozpaga.xyz/connectors/paga`

## Private Copy prompt (pairing)

1. Register MCP: `https://www.mozpaga.xyz/api/paga/mcp` (Auth: None for pair; then Bearer)  
2. Desk or Earn → **Copy prompt**  
3. Agent calls **pair** with name `Cursor` / `OpenClaw` / `Claude` → save `api_key`

```bash
curl -sS -X POST https://www.mozpaga.xyz/api/paga/pair \
  -H 'content-type: application/json' \
  -d '{"code":"ABCD-EFGH","name":"Cursor"}'
```

Then `POST https://www.mozpaga.xyz/api/desk/get_rates` with `{"api_key":"…"}` or MCP `tools/call`.

## Notes

- Pairing codes expire in **15 minutes**
- One `api_key` per user pairing; capital role upgrades scopes in place
- Vault agent setup detail: `docs/vault-agent-cursor-setup.md`
