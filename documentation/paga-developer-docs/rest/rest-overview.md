# REST overview

## Bases

| API            | Base                                        |
| -------------- | ------------------------------------------- |
| Desk           | `https://www.mozpaga.xyz/api/desk`          |
| Vault          | `https://www.mozpaga.xyz/api/vault/rest/v1` |
| Pair (unified) | `https://www.mozpaga.xyz/api/paga/pair`     |

## Auth

```http
Authorization: Bearer paga_…
```

Desk also accepts `"api_key"` in JSON body (ChatGPT Actions).

## Idempotency

On vault **POST** writes, send:

```http
Idempotency-Key: <unique string>
```

## OpenAPI

* Desk: `https://www.mozpaga.xyz/api/desk/openapi`
* Vault: `https://www.mozpaga.xyz/api/vault/rest/v1/openapi.json`

## Errors

Non-2xx with JSON body where implemented. **401/403** → missing scope or revoked key. Exact error catalogue: **TODO** consolidate codes in OpenAPI.

## Pagination

Vault list tools take `limit` where noted. Desk `get_payments` returns a curated operator snapshot — not a generic cursor API. **TODO:** cursor pagination docs if added.

## Rate limits

**TODO** — not published as numeric limits in repo OpenAPI.

## Versioning

Vault paths are under `/rest/v1`. Breaking-change policy: **TODO** formalise; changelog in this book for now.
