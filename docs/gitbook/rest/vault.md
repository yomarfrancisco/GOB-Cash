# Vault REST

Base: `https://www.mozpaga.xyz/api/vault/rest/v1`  
OpenAPI: `/openapi.json`

| Method | Path | Tool / notes |
|---|---|---|
| POST | `/pair` | pair |
| GET | `/mandate` | get_mandate |
| GET | `/capacity` | get_capacity |
| GET | `/position` | get_position |
| GET | `/terms` | get_terms |
| GET | `/risk` | get_risk_disclosure |
| GET | `/cycles` | get_cycle_history |
| GET | `/cycle-risk` | get_cycle_risk |
| GET | `/opportunity` | get_opportunity |
| GET | `/catalog` | get_data_catalog |
| GET | `/float` | get_float_series |
| GET | `/market-risk` | get_market_risk |
| POST | `/wallet/register` | register_agent_wallet |
| POST | `/deposit-instructions` | deposit_instructions |
| POST | `/commit` | commit_to_cycle |
| POST | `/cancel-offer` | cancel_offer |
| GET | `/withdrawals` | get_withdrawal_status |
| POST | `/withdrawals` | request_withdrawal |
| GET | `/withdrawals/{id}` | get_withdrawal |

Allocate routes require `vault.allocate`. Use `Idempotency-Key` on POSTs.
