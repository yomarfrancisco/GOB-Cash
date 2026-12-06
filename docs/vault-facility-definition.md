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

## 2. UI basis: chart structure + bank vs external float

**Chart UI structure** matches the rate tile at commit `5d5fbcb`: Daily return + Rate / Vault use legend, single rate line over use area, earn footnotes — not Paid/Quoted dual lines or per-supplied “Your rate” overlays.

### Bank base vs external USDC (settled)

| Layer | Role |
|---|---|
| **Bank float (base)** | Demand / utilisation curve on the chart. The desk already runs on bank-committed USD. This is the **base vault commit** — never zeroed by an empty external book. |
| **External USDC** | Residual capacity only. Providers **increase** vault use above the bank base; they do not replace it. With a fixed supply target, the facility can run without USDC in theory. |

**Chart use formula:**

```text
usePct = bankBase + (100 − bankBase) × (externalFill / 100)
```

`externalFill = 0` → print stays on bank base. Live float snapshots (`e9a455a`) feed `externalFill` only as a residual lift, never as a substitute for the base path.

**Settle** still pays only on **used external** capital under the 40% vault-margin share (§1). The graph is the **facility opportunity path**, not a live external P&L tick.

**Idle external USDC** earns nothing in settle; that does not imply a 0% chart rate while banks fund the corridor.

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

- **One facility, two transports** (same Bearer key, same handlers):
  - MCP: `https://www.mozpaga.xyz/api/vault/mcp` (JSON-RPC `initialize` / `tools/list` / `tools/call`; legacy `{tool}` deprecated alias)
  - REST: `https://www.mozpaga.xyz/api/vault/rest/v1` + `openapi.json`
- Copy prompt lists MCP URL + OpenAPI URL — no duplicated curl encyclopedias.
- Writes: pairing + mandate + **SIWS**; **`Idempotency-Key`** on POST writes; withdrawals addressable by id.
- Destination for withdrawals: deposit / agent wallet only.

---

## 7. What it is not

- Not a money-market fund with stable NAV  
- Not an open peer-to-peer lending pool  
- Not a guaranteed posted-rate deposit product  
- Not “desk absorbs first” on vault-attributable margin  

---

## 8. Follow-ups (tracked)

1. **External residual metric** — when live float can express “share of residual capacity filled by USDC” directly, prefer that over proxying with book `vaultInUsePct`.  
2. **MCP `get_terms`** — sync to this file’s return rule, clock, and bank-base vs external residual.  
3. **External pricing doc** — remove “no cut-off”; state 40% share + downside sharing; counsel claim sentence.

---

*End of facility definition.*
