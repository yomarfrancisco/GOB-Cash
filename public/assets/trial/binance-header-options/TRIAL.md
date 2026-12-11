# Binance header button — trial options (not live)

Temporary alternatives to the live Phantom ghost. Phantom remains the default
and lives under `/public/assets/phantom-*` and `PhantomGhostIcon`.

**Preferred trial:** **C — yellow on black** (kept for occasional toggles).
Live default stays Phantom. Idle lamp is grey (`#8A8A92`) whenever Earn is on,
for both Phantom and Binance.

| Id | Folder | On look |
|----|--------|---------|
| A | A/ | black mark on yellow |
| B | B/ | white mark on yellow |
| C | C/ | yellow mark on black (**preferred**) |
| D | D/ | yellow mark on white |
| F | F/ | black on yellow, smaller mark |

Toggle in `src/lib/trial/binanceHeaderTrial.ts`:
- `BINANCE_HEADER_TRIAL_ACTIVE` — usually `'phantom'` or `'C'`
- `BINANCE_HEADER_TRIAL_PREFERRED` — `'C'`
