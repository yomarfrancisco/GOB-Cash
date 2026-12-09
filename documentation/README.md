# PAGA developer docs

PAGA settles **meticais in → rand out** on the Mozambique → South Africa corridor. Liquidity is partially hidden; the desk splits each payment across bank windows and delivers with proof, typically within the operating day (see [Payments and guarantees](paga-developer-docs/payments-and-guarantees.md)).

## What you can build

With one pairing you can build agents and backends that **read live corridor rates and payment state**, and — after the owner unlocks capital — **allocate USDC into the vault under a mandate**. You cannot move customer payouts. Same credentials work for **MCP and REST**.

## Two roles

| Role                              | What they do                                                                                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **People sending payments**       | Pay MZN with a reference; PAGA converts and pays ZAR to a linked SA bank, with proof.                                                                     |
| **People providing USDC capital** | Supply USDC to the vault so the desk can fund float; earn a share of vault-attributable margin when capital is used; withdraw to their registered wallet. |

## One payment, end to end

1. Customer receives a **pay-in reference** and bank details (`get_rates` / app).
2. They send **MZN** to the Moz operator account with that reference.
3. Desk **converts** at the live sell quote (fees included in the rate).
4. ZAR is **split across parts / bank windows** and paid out.
5. Customer gets a **proof of payment** verify link (`/v/{id}`).

Live timing depends on cut-offs (15:00 SAST pay-in cut-off; 09:00 SAST delivery window) and bank calendars — always read `get_rates` / `get_payments` rather than hard-coding.

## Credentials without a sales call

1. Sign up at [mozpaga.xyz](https://www.mozpaga.xyz/).
2. Open Routing or Phantom → header spark → **Connect Cursor** → **Copy prompt**.
3. Paste into Cursor (or call `/api/paga/pair` with the code).
4. Save the returned `api_key`.

Pairing codes expire in **15 minutes**. See [Quickstart](paga-developer-docs/quickstart/quickstart-cursor.md).

## MCP or REST?

|          | Use when                                                    |
| -------- | ----------------------------------------------------------- |
| **MCP**  | Agent hosts (Cursor, OpenClaw, Claude Code) that speak MCP. |
| **REST** | Your own backend, scripts, ChatGPT Actions.                 |

**Same `api_key` works for both.** Desk tools also accept `api_key` in the JSON body for Actions-style clients.

## Paper

Technical background: [Settlement Under Hidden Liquidity](https://zenodo.org/records/24773733) (Zenodo). Product licence line on signup: **FSP 52815**.

## Hosted docs

Canonical URL: [**https://docs.mozpaga.xyz**](https://docs.mozpaga.xyz/) (GitBook sync from this folder).
