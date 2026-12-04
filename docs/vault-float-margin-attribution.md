# Desk float vs vault float — margin and provider rewards

## Intent (aligned)

PAGA prefers to **keep routing margin** without consuming supplier capital: route to banks/merchants, convert, outsource floating to them.

We still have a **daily capacity** for same-day / immediate payouts we can cover with **desk float** (routing + own books). Above that, or when we choose concurrent / same-day experiments that need more cash, we draw **vault float** (supplier USDC).

Providers are rewarded **only** on the vault float they funded that was **actually used** — never on margin earned under the desk-float ceiling.

That ceiling **moves over time** (start **R100 000 / day**). Margin retained under the desk path funds infrastructure that raises the ceiling, so more volume can clear without vault float.

---

## Naming

| Name | Meaning | Reward vault providers? |
|---|---|---|
| **Desk float** | Floatless routing + own desk float. Same-day / immediate payouts up to the daily ceiling. | **No** — PAGA keeps this margin |
| **Vault float** | Supplier USDC in the Earn vault (`offered` → `used`). Augments capacity beyond the desk ceiling / for vault-backed legs. | **Yes** — only on **used** vault USDC, pro-rata |

Avoid “internal / external” in product copy if possible; **desk float** vs **vault float** matches the Earn UI.

---

## Starting numbers (v1)

| Knob | v1 value | Notes |
|---|---|---|
| **Desk same-day ceiling** | **R100 000 / user / day** | Keep `DAILY_LIQUID_ZAR_CAP`. Vault augments **beyond each user’s** R100k. Ceiling raised later (R150k → R1M…). |
| **Vault same-day cutoff** | **15:00 SAST** | Banking hours: USDC → cash must clear while banks can still move money. After cutoff, vault supply joins the **next cycle** (24–48h return), not same-day desk augmentation. |
| **Standard vault cycle** | Open **09:00** → cutoff **15:00** → return **09:00** next cycle morning | Already delivery-note schedule; may span ~18–48h depending on when funded. |
| **Provider share of vault-attributable margin** | **40%** (config) | Applies only to margin tagged as vault-backed — not to desk-float margin. |
| **v1 ship** | Same-day vault beyond R100k **in first cut** | Plus settle attribution fix so desk margin cannot spill to providers. |

Hard rule: **reward ≤ economic claim on vault-used capital.** It must be impossible to pay a provider more than their share of **vault-attributable** margin (and never a share of full desk margin when vault used is dust).

---

## How volume is covered (bottom-up)

```text
Same-day / immediate ZAR demand
        │
        ├─ up to deskCeilingZar (R100k/day v1)
        │     → desk float (routing + own books)
        │     → PAGA keeps 100% of that margin
        │
        └─ above ceiling (or explicit vault-backed experiment)
              → draw vault float (if supplied before same-day cutoff)
              → vault-attributable margin split with providers
```

**Same-day vault path:** USDC in before **15:00 SAST** can be converted and used to extend same-day payout beyond the desk ceiling.  
**Standard vault path:** after cutoff / normal cycle → capital locks into the delivery note and returns next morning(s); reward still only if that capital was **used**.

If vault capital sits idle (`used = 0`) → **zero rewards**, even if desk margin was large.

---

## Reward math

Per cycle / day:

1. `marginDeskUsdc` — margin on legs covered by desk float (≤ ceiling). → **PAGA 100%**.
2. `marginVaultUsdc` — margin on legs that **drew vault float**. → split with providers.
3. `providerPool = marginVaultUsdc × providerSharePct` (v1: **0.40**)
4. For each provider with `usedUsdc > 0`:  
   `reward = providerPool × (usedUsdc / totalVaultUsedUsdc)`
5. If `totalVaultUsedUsdc == 0` → `reward = 0` for everyone.

Principal: return used principal to idle; **add only `reward`**.

### Dust example (fixed)

- Desk margin ≈ $1 319, vault used ≈ $0.01, sole provider.  
- Correct: almost all margin is **desk** → provider reward ≈ **$0** (or only the tiny vault-backed slice if any).  
- Wrong (today): 50% of full margin → ~$659 to dust.

---

## Cycle / config fields to persist

`vaultSafety` or desk config:

- `deskFloatCeilingZar` (start `100000`)
- `vaultSameDayCutoffHourSast` (start `15`)
- `providerSharePct` (start `0.5`)

`vaultCycles/{cycleDay}`:

- `deskFloatCeilingZar` (snapshot that day)
- `marginTotalUsdc`
- `marginDeskUsdc`
- `marginVaultUsdc`
- `totalVaultUsedUsdc`
- `providerSharePct`
- `providerPoolUsdc`

---

## Build order (after alignment)

1. **Config** — `deskFloatCeilingZar = 100_000` (reuse / mirror `DAILY_LIQUID_ZAR_CAP`).
2. **Settle fix** — rewards only from `marginVaultUsdc`; if vault used = 0 → $0. Cap vault-attributable margin so dust cannot inherit desk margin.
3. **Attribution** — tag payouts / legs as `floatSource: desk | vault` when capital is drawn (desk first up to ceiling).
4. **UI / MCP** — show desk ceiling, vault used, vault-attributable margin; agent gets the same object.
5. **Ops** — raise ceiling over time without code changes.

---

## Confirmed (2026-12-04)

1. **Ceiling:** per-user R100k; vault beyond each user’s liquid cap.  
2. **v1:** ship same-day vault beyond R100k + settle attribution.  
3. **Provider share:** **40%** of vault-attributable only.  
4. **Until leg tags:** `marginVaultUsdc = min(marginTotal, totalVaultUsed × returnPct/100)`.
