# Vault facility definition

**Product name:** agent-accessible USDC vault  
**Economic name:** cycle-settled corridor float facility  

**Settled:** 2026-12-06 (aligns code, UI intent, and external pricing notes).  
**Related:** `docs/vault-float-margin-attribution.md`, `docs/vault-model-data-spec.md`.

This is the single description for product, UI, MCP `get_terms`, and counsel handoff. If copy conflicts with this file, **this file wins** until revised here.

---

## One-paragraph summary

PAGA runs a **cycle-settled corridor float facility**: USDC suppliers fund desk payout float on the MZN↔ZAR corridor through an **agent-accessible vault**. Agents discover capacity and act under a mandate; **wallet signatures (SIWS) authorise moves**. PAGA does not hold agent keys. Returns are **not** a fixed APY: suppliers earn a **40% share of vault-attributable margin** on capital that was **actually used**, with the utilisation curve defining the **claim ceiling** on that used capital. Exposure is **unsecured, cycle-length exposure to the desk / PAGA**, carrying **bank and sovereign transfer risk** on the Mozambique leg, **behind a first-loss buffer**.

---

## 1. Return rule (settled)

### What the code pays

Per cycle (see `vaultFloatPolicy.ts` / settle):

```text
quoteClaimUsdc     = totalVaultUsedUsdc × (cycleReturnPct / 100)
marginVaultUsdc    = min(marginTotalUsdc, quoteClaimUsdc)
providerPoolUsdc   = marginVaultUsdc × 0.40
reward_i           = providerPoolUsdc × (used_i / totalVaultUsedUsdc)
```

If `totalVaultUsedUsdc = 0` → **reward = 0** (idle earns nothing).

Desk-float margin (under the daily ceiling) is **never** shared.

### Who bears a bad corridor day (settled)

**Suppliers share the downside in proportion to the formula above — not “desk absorbs first.”**

- **Good day** (`marginTotal ≥ quoteClaim`):  
  `providerPool = 0.40 × quoteClaim`  
  → suppliers as a class get **40% of the quoted claim on used capital**; PAGA keeps the other 60% of that slice (plus all desk margin).
- **Bad day** (`marginTotal < quoteClaim`):  
  `providerPool = 0.40 × marginTotal`  
  → the vault-attributable pie shrinks; suppliers still take **40% of that smaller pie**, PAGA **60%**. The desk’s residual does **not** top suppliers up to the quote.

**Do not say:** “the desk carries the margin risk first” or “suppliers get the quoted rate whenever margin covers it.” That would require a different settle rule (e.g. pay the full quote claim from vault margin before PAGA’s share). **We are not shipping that promise.**

### What the utilisation curve is

The Today / liquidity curve is the **indicative quoted claim rate on used dollars** (`cycleReturnPct`), not the supplier’s take-home rate on supplied dollars.

**Supplier take-home on used dollars (when margin covers the claim):**

```text
≈ 0.40 × quotedRate
```

**Supplier take-home on supplied dollars (honest expectation):**

```text
≈ supplied × E[useFrac] × quotedRate × 0.40
```

Forward premium is part of the **quoted** path; it is earned only insofar as capital is **used** through the rush window (see §4).

---

## 2. UI basis: used vs supplied (settled — boards 43.7–43.9)

**Idle USDC earns nothing.** Headline numbers and earn lines are **per dollar supplied**, not the claim rate on used capital alone.

**Settled presentation (boards 43.7–43.9):**

| Surface | Rule |
|---|---|
| **Today headline** | **Your daily return** = `quotedClaimRate × E[use]` where `E[use]` is **cycle demand intensity** (internal opportunity). Never use live external USDC book use alone — that can be 0% while banks already fund the corridor. |
| **Today chart** | Your rate over Vault use area (use path = `max(live external, demand forecast)` so an empty external book cannot flatten the print); thin **15:00 cut-off** marker; dashed path after Now / cut-off = rate for joining tomorrow’s cycle. |
| **Today earnings line** | `supplied × yourDailyReturn` → “Your $X earns ≈ $Y by tomorrow 09:00”. |
| **Internal vs external float** | Desk intensity is bank-committed USD (internal). Agent USDC is **external** float on the same facility. Spot external use = 0 does **not** mean the opportunity rate is 0. |
| **30 days headline** | **Paid, last 30 days** = sum of realised per-supplied daily returns (after margin-cap days). |
| **30 days chart** | Solid **Paid** on top of faint dashed **Quoted** (`claim × use`). They match most days and split when the cap bites. Vault-use area underneath. |
| **30 days earn line** | `$X held for 30 days would have earned ≈ $Y` from the Paid total. |
| **Cycle Details** | **Join today’s cycle · By 15:00**, then **Matures · Tomorrow 09:00**, then Delivery risk — cut-off and maturity stated once, together. |

The structural **40% supplier share** remains in settle math (§1). Boards 43.7–43.9 show the **utilisation haircut** (idle earns 0) first; Paid vs Quoted shows when the **margin cap** reduces realised below the quoted per-supplied path. Exact illustrative % values until live reward / float data replaces mocks.

**If useFrac is unknown:** use forecast vault-use or live `vaultInUsePct` — never silent `useFrac = 1`.

---

## 3. Clock (settled — one version everywhere)

| Event | Time (SAST) | Audience |
|---|---|---|
| Cycle open | **09:00** | UI, agents, paper |
| Same-day vault cut-off | **15:00** | UI, agents, paper — capital after this joins the **next** cycle |
| Supplier maturity / return | **09:00** next morning | UI (“by tomorrow 09:00”), agents |
| Ops settle cron | **~09:35** | Internal only — after morning drain; **not** user-facing maturity |

The Today chart’s ±12h window is a **display of rate and utilisation**, including forward premium. It does **not** mean there is no cut-off.

---

## 4. Idle withdrawal vs forward premium (settled)

- **Idle** and **offered** (cancel) USDC may leave to the deposit / agent wallet (~≤24h).
- **In-use** capital **cannot** leave mid-cycle.
- Forward premium is **not** a free option on parking early and withdrawing before use: rewards accrue only on capital **actually used**. Premium in the quote affects `cycleReturnPct` / claim; settle still requires use and vault-attributable margin.

---

## 5. Risk and claim (settled wording)

**Reviewer line:** unsecured, cycle-length exposure to the **desk / PAGA**, carrying **bank and sovereign transfer risk** on the Mozambique leg, **behind a first-loss buffer**.

Do not shorten this to “delivery risk” alone — that reads as operational delay without loss.

**Legal character** of the claim (loan / participation / other under the FSP licence) is **for counsel**. Product copy may only say what this file says until counsel supplies a sentence. Place that sentence next to: *not a money-market fund with NAV; not a peer lending pool; not a fully autonomous on-chain strategy.*

---

## 6. Agency surface

- MCP tools for capacity, position, terms, cycles, float series, market risk.
- Writes: pairing + mandate + **SIWS**.
- Destination for withdrawals: deposit / agent wallet only.

---

## 7. What it is not

- Not a money-market fund with stable NAV  
- Not an open peer-to-peer lending pool  
- Not a guaranteed posted-rate deposit product  
- Not “desk absorbs first” on vault-attributable margin  

---

## 8. Follow-ups (tracked)

1. **Live Paid series** — replace illustrative margin-cap haircuts with realised provider payouts / supplied once reward snapshots exist.  
2. **MCP `get_terms`** — sync to this file’s return rule and clock (per-supplied UI + 09:00/15:00/09:00).  
3. **External pricing doc** — remove “no cut-off”; state 40% share + downside sharing; counsel claim sentence.

---

*End of facility definition.*
