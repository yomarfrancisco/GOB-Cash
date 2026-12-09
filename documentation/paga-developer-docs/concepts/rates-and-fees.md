# Rates and fees

## Sell quote (customer / corridor)

```
API mid (ExchangeRate-API, ZAR→MZN)
  × 1.05          # base cost (BCI / receive markup)
  × 1.12          # margin on cost (MARGIN_ON_COST)
  = mid × 1.176   # sell Mt per 1 ZAR
```

Bank-specific **cost** markups on mid (for restock / recycle accounting):

| Bank class     | Cost markup |
| -------------- | ----------- |
| BCI / default  | 1.05        |
| FNB / Standard | 1.06        |
| Millennium BIM | 1.07        |

## Where to read live

* MCP/REST: **`get_rates`**
* App FX: `GET /api/fx/latest` — the `MZN` field is already the **sell** quote

## Fees

Corridor **fees are in the rate** (markup over mid). There is no separate MCP “fee” tool. Always display the live Mt/R from `get_rates`.

## Quote validity

There is **no agent-facing sell-quote expiry field**. Treat quotes as **live** — re-fetch before advising amounts. Server FX cache for `/api/fx/latest` is about **120 seconds**.
