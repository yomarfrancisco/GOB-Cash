# Claude directory — PAGA public connector

## URLs (submit these)

| Item | Value |
|---|---|
| MCP server | `https://www.mozpaga.xyz/api/desk/public/mcp` |
| Docs | `https://www.mozpaga.xyz/connectors/paga` |
| Privacy | `https://www.mozpaga.xyz/privacy` |
| Support | `hello@mozpaga.xyz` |
| Auth | OAuth 2.0 (DCR). Issuer `https://www.mozpaga.xyz` |

## What reviewers get

- Read-only tools: `get_rates`, `get_payments`, `get_linked_banks`, `get_mandate`
- Each tool has `title` + `readOnlyHint: true`
- No `split_payout` / money movement on this URL
- Sign-in: Claude → mozpaga `/oauth/authorize` → Allow with PAGA account

## Private path (unchanged)

Copy-prompt pairing uses the unified MCP at `https://www.mozpaga.xyz/api/paga/mcp` with `https://www.mozpaga.xyz/api/paga/pair` (api_key). Legacy `/api/desk/mcp` and `/api/vault/mcp` alias that server. Do **not** submit the private MCP URL to the directory.

## Portal steps (short)

1. Paid Claude → [claude.ai/directory/manage](https://claude.com/docs/connectors/building/submission) → Submit MCP connector  
2. Connection: universal URL = public MCP above  
3. Auth: Always required, OAuth (DCR or Anthropic-held client if you prefer)  
4. Listing: name **PAGA**, one-liner about live rates / payment status, icon, docs + privacy  
5. Use cases: reads data only  
6. Compliance: acknowledge financial policy — this listing does **not** transfer money  
7. Test every tool as a custom connector with OAuth first  

## Smoke before submit

1. Open Claude → add custom connector → public MCP URL  
2. Complete Allow on mozpaga (signed in)  
3. Ask: “What’s the rate?” / “Tem ZAR?” / “What’s my reference?”  
4. Confirm no write tools appear in the tool list  
