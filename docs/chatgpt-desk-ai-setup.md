# Connect an AI to the PAGA desk

Always use **`www.mozpaga.xyz`**. Do **not** call `*.cloudfunctions.net` from Claude/ChatGPT — many workspaces return **403** before the request reaches PAGA.

## Claude — public directory (OAuth, read-only)

1. Connect MCP: `https://www.mozpaga.xyz/api/desk/public/mcp`  
2. Auth: **OAuth** — sign in on mozpaga → **Allow**  
3. Tools: `get_rates`, `get_payments`, `get_linked_banks`, `get_mandate` only  

Docs: `https://www.mozpaga.xyz/connectors/paga` · Submit notes: `docs/claude-directory-connector.md`

## Claude — private Copy prompt (pairing)

1. Claude → **Settings → Connectors** → add custom connector  
   URL: `https://www.mozpaga.xyz/api/desk/mcp`  
   Auth: **None**
2. Desk → **Copy prompt** (fresh code)
3. Paste into Claude; it calls **pair** with name `Claude`
4. It keeps `api_key` for later tools

If the connector isn’t available yet, paste the prompt and tell Claude to **POST**  
`https://www.mozpaga.xyz/api/desk/pair` with `{"code":"….","name":"Claude"}` — not the Firebase URL.

## ChatGPT

Custom MCP is **web-only** (Plugins → **+** → Add custom MCP), not the mobile Plugins store.

- MCP: `https://www.mozpaga.xyz/api/desk/mcp` (Auth: None)  
- Or Actions OpenAPI: `https://www.mozpaga.xyz/api/desk/openapi` (Auth: None)

## Cursor / curl

```bash
curl -sS -X POST https://www.mozpaga.xyz/api/desk/pair \
  -H 'content-type: application/json' \
  -d '{"code":"ABCD-EFGH","name":"Cursor"}'
```

Then `POST https://www.mozpaga.xyz/api/desk/get_rates` with `{"api_key":"…"}`.

## Notes

- Pairing codes expire in **15 minutes**
- `api_key` is per pairing
- Firebase twin (often blocked): `https://us-central1-gobankless-dev.cloudfunctions.net/desk_chatgptActions`
