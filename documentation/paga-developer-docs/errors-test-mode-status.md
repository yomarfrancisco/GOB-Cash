# Errors, test mode, status

## Errors

| Class              | Typical meaning                                          |
| ------------------ | -------------------------------------------------------- |
| 401 / unauthorized | Missing/invalid/revoked `api_key`                        |
| 403 / forbidden    | Scope missing (e.g. vault tool without `vault.allocate`) |
| 4xx validation     | Bad SIWS, amounts, idempotency replay conflicts          |
| 5xx                | Retry with backoff; use Idempotency-Key on writes        |

**TODO:** publish a single error-code table in OpenAPI.

## Idempotency

Vault POSTs: `Idempotency-Key` header (and/or body field where tools accept `idempotencyKey`).

## Rate limits

**TODO** — not published.

## Sandbox / test mode

**No public agent sandbox with fake money** is documented in the repo. PayFast has a separate merchant sandbox URL unrelated to corridor MCP. Do not assume you can simulate pay-in/payout end-to-end via a test key today.

## Status page

**TODO** — no public status URL in README. Use `hello@mozpaga.xyz` for incidents.
