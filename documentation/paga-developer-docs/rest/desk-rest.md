# Desk REST

Base: `https://www.mozpaga.xyz/api/desk`\
OpenAPI: `/api/desk/openapi`

All agent tools are **POST** unless noted.

| Path                | Scope         | Notes                                                |
| ------------------- | ------------- | ---------------------------------------------------- |
| `/pair`             | none          | One-time code → key                                  |
| `/get_rates`        | corridor.read | Sell rate + helpers                                  |
| `/get_payments`     | corridor.read | Refs / liquidity / activity                          |
| `/get_linked_banks` | corridor.read | Masked banks                                         |
| `/get_mandate`      | corridor.read | Scopes + mandates                                    |
| `/split_payout`     | —             | Listed historically; **disabled for agent mandates** |

### Example

```bash
curl -sS -X POST https://www.mozpaga.xyz/api/desk/get_mandate \
  -H "authorization: Bearer $PAGA_API_KEY" \
  -H 'content-type: application/json' \
  -d '{}'
```
