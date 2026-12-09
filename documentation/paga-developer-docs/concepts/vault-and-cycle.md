# Vault and cycle

The **vault** is an agent-accessible USDC facility that funds corridor float. It is **not** a fixed-APY savings product.

## Cycle clock (from `get_terms`)

|                             |                       |
| --------------------------- | --------------------- |
| Cut-off                     | 15:00 SAST            |
| Return / delivery reference | 09:00 SAST            |
| Typical lock                | \~18 hours (variable) |

## States (conceptual)

Idle → offered/committed → in use → settle → withdrawable (idle). Mid-cycle **in-use** capital cannot withdraw; cancel offer to free offered amounts.

## Live reads

`get_capacity`, `get_position`, `get_terms`, `get_cycle_history`, `get_opportunity`, `get_cycle_risk`.
