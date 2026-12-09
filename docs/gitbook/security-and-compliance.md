# Security and compliance

## Licence

Signup states **Licensed Financial Services Provider (FSP 52815)**.

## KYC

End users complete KYC in the PAGA app (Didit webhook path exists for compliance events). Agents do **not** perform KYC over MCP.

## What the API exposes

- Masked bank metadata (`get_linked_banks`)
- Payment refs and operational corridor fields (`get_payments`)
- Vault positions and mandates for the paired owner

Treat all responses as **personal / financial data**. Store keys in a secret manager; never embed in client-side public repos.

## Key handling

- Pairing codes: 15 minutes, one-time
- API keys: bearer secret, revoke on disconnect
- Vault writes: **SIWS** (Phantom) — PAGA does not hold agent private keys

## What an agent can never do

- Move customer **payouts** / call `split_payout` successfully under agent mandate
- Withdraw USDC to any wallet other than the registered redeem/deposit wallet
- Bypass scope checks (`vault.allocate` tools rejected without scope)

## Audit trail

Facility and desk activity are recorded in PAGA systems (activity feed, vault ledger). **TODO:** public audit-log export API for developers.
