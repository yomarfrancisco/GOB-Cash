# Pay-in and reference

A **pay-in** is the customer sending **MZN** to PAGA’s Mozambique operator account so the desk can convert and pay **ZAR**.

## Reference

Each payment carries an **operator reference** (ref). The customer must include it on the bank transfer so the desk can match funds.

Live pay-in accounts and helper amounts come from **`get_rates`** / the app — do not hard-code account numbers from old docs.

## What agents see

* `get_rates` — pay-in helpers, sell rate, cut-off hints
* `get_payments` — refs, liquidity vs wallet, residual queue, recent activity

Agents **do not** create pay-ins for customers; they observe and advise.
