# Vault REST

Base: `https://www.mozpaga.xyz/api/vault/rest/v1`\
OpenAPI: `/openapi.json`

| Method | Path                    | Tool / notes            |
| ------ | ----------------------- | ----------------------- |
| POST   | `/pair`                 | pair                    |
| GET    | `/mandate`              | get\_mandate            |
| GET    | `/capacity`             | get\_capacity           |
| GET    | `/position`             | get\_position           |
| GET    | `/terms`                | get\_terms              |
| GET    | `/risk`                 | get\_risk\_disclosure   |
| GET    | `/cycles`               | get\_cycle\_history     |
| GET    | `/cycle-risk`           | get\_cycle\_risk        |
| GET    | `/opportunity`          | get\_opportunity        |
| GET    | `/catalog`              | get\_data\_catalog      |
| GET    | `/float`                | get\_float\_series      |
| GET    | `/market-risk`          | get\_market\_risk       |
| POST   | `/wallet/register`      | register\_agent\_wallet |
| POST   | `/deposit-instructions` | deposit\_instructions   |
| POST   | `/commit`               | commit\_to\_cycle       |
| POST   | `/cancel-offer`         | cancel\_offer           |
| GET    | `/withdrawals`          | get\_withdrawal\_status |
| POST   | `/withdrawals`          | request\_withdrawal     |
| GET    | `/withdrawals/{id}`     | get\_withdrawal         |

Allocate routes require `vault.allocate`. Use `Idempotency-Key` on POSTs.
