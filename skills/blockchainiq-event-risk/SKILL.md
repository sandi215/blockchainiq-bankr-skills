---
name: blockchainiq-event-risk
description: List scheduled market-moving events for the next N days (US data releases, FOMC/ECB/BoJ decisions, Treasury auctions, crypto and regulatory milestones) with importance 1-3 and official sources, via a $0.05 x402 paid call (USDC on Base). Use when the user asks what's coming up, what could move markets, or for a pre-event risk check.
tags: [crypto, macro, events, risk, x402, blockchain-iq, calendar]
version: 1
metadata:
  clawdbot:
    emoji: "📅"
    homepage: "https://github.com/sandi215/blockchainiq-bankr-skills"
    requires:
      bins: [node]
      packages: ["@x402/fetch@2.31.0", "@x402/evm@2.31.0", "viem@2.57.19"]
---

# Blockchain IQ Event Risk

A forward-looking risk radar: what is scheduled, when, how important it is,
and where it comes from — so the user can plan around market-moving events
instead of reacting to them.

## Cost

One paid call: **$0.05 USDC on Base**
(`GET /api/x402/v1/event-risk?days=7&minImportance=1`, x402 v2). Settlement
is gasless for the payer. Tell the user the cost before calling.

Optional add-on, only if the user asks for the longer view: the 90-day
economic and crypto calendar (`GET /api/x402/v1/calendar`, **$0.03**).
Never add it silently.

## Prerequisites

- A wallet holding a little USDC on Base. Use a **dedicated low-balance
  wallet** — never a main wallet.
- The wallet's private key in the `AGENT_PRIVATE_KEY` environment variable
  (Bankr secure env vars, or your shell). Never print it, never paste it
  into chat, never write it to a file.
- Node.js plus the packages in this skill's frontmatter (Bankr's sandbox
  installs them; in this repo they come from `npm install` at the root).

## Workflow

1. Ask (or take from the request) the window and the importance floor:
   `--days 1-90` (default 7), `--min-importance 1-3` (default 1, everything).
   Confirm the $0.05 cost.
2. Run the skill script (from this skill's directory):
   `AGENT_PRIVATE_KEY=$AGENT_PRIVATE_KEY node scripts/run.mjs --days 7 --min-importance 2`
   To check the payment terms without spending anything:
   `node scripts/run.mjs --probe`
   The script does a free pre-flight request first, validates the 402
   challenge (network `eip155:8453`, asset USDC
   `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, pay-to
   `0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e`, amount exactly `50000`),
   and only then signs the EIP-3009 payment and retries. Anything
   unexpected refuses to pay. See `references/payment-flow.md`.
3. Present the events in date order, most important first: date and time
   (US Eastern), importance (1-3), category, title, and the official
   source. Call out importance-3 items explicitly. See
   `references/event-risk-output.md` for the response shape.
4. Always report the cost paid and the settlement transaction hash (Base)
   from the script output. If the call was free this week (a promo), say
   so — do not invent a settlement hash.

## Rules

- Never call any other endpoint for this skill. The calendar add-on needs
  the user to ask for it.
- `days` must be 1-90 and `minImportance` 1-3; reject anything else
  instead of guessing.
- If the API answers 503, the data is stale and you were **not** charged.
  Say the radar is unavailable right now; do not present old events as
  upcoming. Past events are not upcoming events — check every date
  against today.
- If the API answers 402 after payment, the wallet is empty or the spend
  control refused it. Tell the user to fund the wallet with a little USDC
  on Base; do not retry in a loop.
- Never retry a paid call that already returned a settlement — one payment,
  one radar.
