# PAG rewards

## What PAG is

Off-chain **reward unit** accrued when vault USDC **funds deliveries** (capital in use). Stored as `pagAccrued` until claim.

## How USDC rewards are calculated (facility)

Per cycle (code / facility definition):

```text
quoteClaimUsdc   = totalVaultUsedUsdc × (cycleReturnPct / 100)
marginVaultUsdc  = min(marginTotalUsdc, quoteClaimUsdc)
providerPoolUsdc = marginVaultUsdc × 0.40
reward_i         = providerPoolUsdc × (used_i / totalVaultUsedUsdc)
```

Idle capital earns **nothing**. Desk-float margin under the daily ceiling is **not** shared with suppliers.

**Not a promised APY.** Utilisation and corridor margin vary — read live `get_terms` / charts.

## Claim

`claim_rewards` is **feature-gated / not enabled** for agents in current code. Do not instruct agents to claim until the gate is lifted.
