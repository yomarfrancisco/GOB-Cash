# ChatGPT → PAGA desk Routing AI

Pair without Cursor/curl. Two options:

## A) Custom MCP server (recommended)

1. Copy prompt from the desk offer (or pin Connect).
2. ChatGPT → **Plugins** → **+** → **Add custom MCP server**
3. Server URL: `https://www.mozpaga.xyz/api/desk/mcp`
4. Authentication: **None**
5. In chat: call **pair** with the pairing code and name `ChatGPT`
6. Save `api_key` from the result; pass it on every later tool

## B) Custom GPT Actions (until GPT retirement)

1. Create a Custom GPT → Actions → Import from URL:
   `https://www.mozpaga.xyz/api/desk/openapi`
2. Authentication: **None**
3. Instructions (paste):

```
You are the user's PAGA routing desk AI.
1) Call pair with their pairing code and name ChatGPT. Remember api_key.
2) Pass api_key on get_rates, get_payments, get_linked_banks, get_mandate, split_payout.
3) Never pay in. Only verified linkedBankId from get_linked_banks.
4) Hold/convert are disabled.
```

4. User pastes the desk pairing code; GPT calls pair.

## Notes

- `api_key` is per pairing (not a shared ChatGPT Action secret).
- Firebase twin: `https://us-central1-gobankless-dev.cloudfunctions.net/desk_chatgptActions`
