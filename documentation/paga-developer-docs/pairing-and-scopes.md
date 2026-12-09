# Pairing and scopes

## One MCP, one pairing

|      | URL                                     |
| ---- | --------------------------------------- |
| MCP  | `https://www.mozpaga.xyz/api/paga/mcp`  |
| Pair | `https://www.mozpaga.xyz/api/paga/pair` |

Legacy aliases: `/api/desk/mcp`, `/api/vault/mcp` → unified server. Desk/vault REST twins remain.

## Scopes

| Scope            | When                                                                           |
| ---------------- | ------------------------------------------------------------------------------ |
| `corridor.read`  | Every successful pair                                                          |
| `vault.allocate` | Approved **agent wallet** + **active** capital mandate + agent status `active` |

**Payouts:** never granted to agents.

## Upgrade

If the owner already has an active/paused pairing, **Copy prompt** returns an **upgrade prompt** (`upgraded: true`, no new code). Same `api_key`; re-fetch `tools/list` / `get_mandate`.

## Pairing code lifetime

**15 minutes** from creation.

## API key lifetime

**No TTL in code.** Key remains valid until revoked (`status: revoked` skipped by auth). Prefix `paga_…`.

## Revoke / disconnect

* App: **Disconnect** on Your agent sheet → revokes desk + vault agent state; header returns to spark.
* Callables: `desk_revokeAgent`, `vault_revokeAgent` (Firebase).

There is no separate public `paga_revoke` HTTP documented beyond those callables / app disconnect.

## Rotate

Revoke, then create a new pairing code and `pair` again. **TODO:** dedicated rotate endpoint without full re-pair UX.
