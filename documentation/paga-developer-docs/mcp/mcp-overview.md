# MCP overview

## Endpoint

`POST https://www.mozpaga.xyz/api/paga/mcp`

JSON-RPC MCP (`initialize`, `tools/list`, `tools/call`). Auth: none for `pair`; **Bearer `api_key`** thereafter.

## Transport notes

* Prefer mozpaga.xyz over Cloud Functions URLs (many hosts 403 CF).
* `tools/list` without auth shows pair + corridor tools; vault allocate tools appear when scoped.

## When to use MCP vs REST

| MCP                             | REST                      |
| ------------------------------- | ------------------------- |
| Cursor / OpenClaw / Claude Code | Your servers, CI, Actions |

Same credentials. See [REST overview](../rest/rest-overview.md).

## Hosts tested

* **Cursor** (recommended in-app)
* **OpenClaw**
* **Claude Code**
* Claude **directory** OAuth MCP (read-only corridor): `/api/desk/public/mcp`
