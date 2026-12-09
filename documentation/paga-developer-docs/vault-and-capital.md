# Vault and capital

## Network and mint

|          |                                                                                              |
| -------- | -------------------------------------------------------------------------------------------- |
| Chain    | **Solana**                                                                                   |
| Asset    | SPL **USDC**                                                                                 |
| Mint     | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`                                               |
| Treasury | From `deposit_instructions` / terms (`2pVRNVuUekuTgpY7nCj7aUD1mZ7LApBNspxVCiuTYHyh` in code) |

Send only that mint. Wrong asset/network: **TODO** public recovery SOP — contact support; do not assume automatic refund.

## Register wallet

1. Obtain SIWS challenge (app Earn / SIWS sheet flow).
2. `register_agent_wallet` with address, message, signature.
3. Owner approves limits → mandate active → `vault.allocate`.

## Mandate limits

Owner-controlled: `maxAllocationUsdc`, `maxCommitmentHours`, redeem wallet. Live caps also from `get_terms` (`maxUsdcPerWallet`, `maxUsdcPerCycle`, `minMeaningfulUsdc`).

## Cycle timing

Cut-off **15:00 SAST**; return reference **09:00 SAST**; typical lock \~**18h**. Variable — read `get_terms`.

## Returns

See [PAG rewards](concepts/pag-rewards.md). **40% of vault-attributable margin on used capital.** Not a fixed APY. Claim gated.

## Withdrawals

* Tool: `request_withdrawal`
* Destination: **deposit / agent wallet only**
* SLA: **≤ 24 hours** (facility terms)
* Statuses: `processing`, `scheduled`, `paid`
* Mid-cycle in-use locked; idle + offered (after cancel) withdrawable

Agents **cannot** withdraw to an arbitrary address.
