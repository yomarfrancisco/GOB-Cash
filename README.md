# PAGA

**Dollars that find a way through.**

PAGA agents get your payments through where banks and stablecoins stall.

Live product: [www.mozpaga.xyz](https://www.mozpaga.xyz)

This repository is the production web app and Firebase Functions backend for **PAGA** — a continuous FX settlement product for closed-currency corridors (today: Mozambique ↔ South Africa), with a second desk for USDC earn / vault capital.

> Legacy names like GoBankless / GOB-Cash refer to an earlier prototype. They are not the product running here.

## What this app is

Mobile-first Next.js client plus Cloud Functions for:

- **Routing desk** — MZN / ZAR inventory, live sell Mt/R, multi-part settlement plans, bank-rail payouts, desk AI feed
- **Phantom desk** — Rewards + USDC vault, rate panel, Phantom SIWS / agent pairing
- **Auth & profiles** — invite-gated phone / WhatsApp sign-in, payout accounts, activity timeline
- **Agent surfaces** — public MCP / OAuth connectors for desk and vault agents (`mozpaga.xyz`)

## Stack

- **Frontend:** Next.js 14 (App Router), TypeScript, vanilla CSS
- **Backend:** Firebase Auth, Firestore, Cloud Functions
- **Deploy:** Vercel (`www.mozpaga.xyz`) + Firebase (`gobankless-dev` project id — historical Firebase project name)

## Quickstart

```bash
pnpm install
pnpm dev
```

Open [http://localhost:5173](http://localhost:5173).

```bash
pnpm build
pnpm start   # production server on :4173
```

Functions:

```bash
pnpm functions:build
pnpm functions:deploy
```

## Useful paths

| Path | Role |
|------|------|
| `/` | Home — routing or Phantom card stack + desk |
| `/profile` | Profile, payout details, socials |
| `/connectors/paga` | Agent / Claude connector docs |
| `/privacy` | Privacy policy |
| `functions/` | Settlement, vault, auth, inbound bank mail |

## Contact

- Product / privacy: [info@mozpaga.xyz](mailto:info@mozpaga.xyz)
- Connectors: [hello@mozpaga.xyz](mailto:hello@mozpaga.xyz)
