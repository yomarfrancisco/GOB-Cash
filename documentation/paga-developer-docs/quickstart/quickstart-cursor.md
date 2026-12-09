# Quickstart: Cursor

Time: a few minutes. Always use **`www.mozpaga.xyz`** — do not call `*.cloudfunctions.net` first.

## 1. Create a pairing

1. Sign in at [mozpaga.xyz](https://www.mozpaga.xyz/).
2. Open **Routing** or **Phantom**.
3. Tap the header **spark** → **Connect Cursor** → **Copy prompt**.
4. Paste the prompt into Cursor.

The prompt includes the MCP URL and a one-time code (expires in **15 minutes**).

## 2. Register MCP (if Cursor asks)

* MCP URL: `https://www.mozpaga.xyz/api/paga/mcp`
* Auth: none for `pair`; then **Bearer** `api_key`

## 3. Pair

Cursor should call the `pair` tool (or you can curl):

```bash
curl -sS -X POST https://www.mozpaga.xyz/api/paga/pair \
  -H 'content-type: application/json' \
  -d '{"code":"YOUR-CODE","name":"Cursor"}'
```

Save `api_key` from the response. Scopes include `corridor.read`. `vault.allocate` appears only after wallet + mandate unlock.

## 4. First calls

```bash
# Rates (REST twin of get_rates)
curl -sS -X POST https://www.mozpaga.xyz/api/desk/get_rates \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $PAGA_API_KEY" \
  -d '{}'
```

Or MCP `tools/call` → `get_rates`.

## Hosts tested

Cursor, OpenClaw, Claude Code (same prompt/MCP). Claude also has a **public OAuth** read-only connector: `https://www.mozpaga.xyz/api/desk/public/mcp` — corridor reads only.

## Next

* Unlock capital: [Vault and capital](../vault-and-capital.md)
* Full tool list: [MCP tools](../mcp/mcp-tools.md)
