# Payments and guarantees

## Commitment

Product goal: settle customer corridor payments with proof on the operating schedule. The research paper reports empirical settlement **within 18 hours** on authenticated records for the live corridor. App / vault copy also references **24h** windows for some withdrawals and UI cycles — **read live tools** for the case at hand; do not collapse all clocks into one number.

## On time

Plans expose expected land times and late/on-time chips in the app. Agents should quote **`get_payments` / plan state**, not invent SLAs.

## Cut-offs and holidays

- Conversion / same-day vault notes: **15:00 SAST**
- Delivery reference: **09:00 SAST**
- Bank holidays / window closures: desk reroutes per operating calendar (**TODO:** publish calendar API for agents)

## Reroutes, failures, refunds

Desk may reroute parts when a window fails. **TODO:** public matrix (failure class → refund timing → who carries FX risk) for developer consumption. Until published, treat support + in-app status as source of truth.

## Limits

- Per-user desk float ceiling referenced in terms: **R100k/day** (desk float layer)
- Per-payment / per-day customer limits: **TODO** publish static table; some limits are operational and change
- Vault: live `get_capacity` / `get_terms`

## Banks

Supported Moz pay-in and SA payout institutions are **live** in `get_rates` / `get_linked_banks` / app linking. Unsupported beneficiary banks cannot be paid via agent tools — owner links a supported SA account.

## Proof

[Proof of payment](concepts/proof-of-payment.md).
