# Binance header button — trial options (not live)

Temporary alternatives to the live Phantom ghost. Phantom remains the default
and lives under `/public/assets/phantom-*` and `PhantomGhostIcon`.

Options (step with chat "next"): Phantom → A → B → C → D → F → Phantom

| Id | Folder | On look |
|----|--------|---------|
| A | A/ | black mark on yellow |
| B | B/ | white mark on yellow |
| C | C/ | yellow mark on black |
| D | D/ | yellow mark on white |
| F | F/ | black on yellow, smaller mark |

Active option is controlled by `src/lib/trial/binanceHeaderTrial.ts`
(`BINANCE_HEADER_TRIAL_ACTIVE`).
