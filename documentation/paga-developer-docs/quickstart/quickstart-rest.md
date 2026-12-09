# Quickstart: REST

Same pairing as MCP. Prefer Bearer auth.

## Pair

```bash
curl -sS -X POST https://www.mozpaga.xyz/api/paga/pair \
  -H 'content-type: application/json' \
  -d '{"code":"ABCD-EFGH","name":"Cursor"}'
```

Aliases: `POST /api/desk/pair` (same backend family).

## Desk

Base: `https://www.mozpaga.xyz/api/desk`

```bash
export PAGA_API_KEY='paga_…'

curl -sS -X POST https://www.mozpaga.xyz/api/desk/get_rates \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $PAGA_API_KEY" \
  -d '{}'

# ChatGPT Actions style (api_key in body) also works:
curl -sS -X POST https://www.mozpaga.xyz/api/desk/get_payments \
  -H 'content-type: application/json' \
  -d "{"api_key":"$PAGA_API_KEY"}"
```

OpenAPI: `https://www.mozpaga.xyz/api/desk/openapi`

## Vault

Base: `https://www.mozpaga.xyz/api/vault/rest/v1`

```bash
curl -sS https://www.mozpaga.xyz/api/vault/rest/v1/mandate \
  -H "authorization: Bearer $PAGA_API_KEY"

curl -sS -X POST https://www.mozpaga.xyz/api/vault/rest/v1/deposit-instructions \
  -H "authorization: Bearer $PAGA_API_KEY" \
  -H 'content-type: application/json' \
  -H 'idempotency-key: dep-1' \
  -d '{"amountUsdc":100}'
```

OpenAPI: `https://www.mozpaga.xyz/api/vault/rest/v1/openapi.json`

Vault allocate routes require `vault.allocate` scope.
