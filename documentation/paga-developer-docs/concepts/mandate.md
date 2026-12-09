# Mandate

A **mandate** is the owner’s permission object attached to the pairing.

## Desk mandate (always present after pair)

| Field              | Agent reality                       |
| ------------------ | ----------------------------------- |
| `canReadRates`     | true                                |
| `canReadPayments`  | true                                |
| `canSplitPayouts`  | **false**                           |
| `canHoldRands`     | **false**                           |
| `canConvertReward` | **false**                           |
| `maxSplitLegs`     | informational (agents cannot split) |

## Vault mandate (capital)

| Field                           | Meaning                                                          |
| ------------------------------- | ---------------------------------------------------------------- |
| `maxAllocationUsdc`             | Cap on USDC the agent may allocate                               |
| `maxCommitmentHours`            | Cycle / commitment horizon                                       |
| `redeemToWallet` / agent wallet | Where USDC returns                                               |
| `corridors`                     | e.g. `MZN_ZAR`                                                   |
| `minReturnPct`                  | Mandate floor field (live economics still follow facility rules) |

Defaults in server seed code include `maxAllocationUsdc: 5000` and `maxCommitmentHours: 48` — **owner-approved live values win**.

## Unlock path

1. Pair (`corridor.read`).
2. Owner / agent: `register_agent_wallet` (SIWS).
3. Owner: Approve limits in the app (or mandate update).
4. Status active → scope **`vault.allocate`** on the **same** key.
