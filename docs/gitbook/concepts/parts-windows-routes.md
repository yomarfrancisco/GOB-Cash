# Parts, windows and routes

Large ZAR deliveries are often **split into parts** that land across **bank windows** (channels / cut times), not as a single wire.

## Route / plan

The desk builds a **routing plan** (legs with amounts, channels, expected land times). The app shows this as a plan card; agents can read related state via **`get_payments`**.

## Agent role

- **Read** plan progress and residuals.
- **Never** choose payout banks or execute `split_payout` — disabled for agent keys.

## Live values

Window availability and residual queues change through the day. Re-call `get_payments` / `get_rates` rather than caching a plan.
