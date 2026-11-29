---
name: blockchainiq-stablecoin-watch
description: Check Circle USDC and EURC health — total supply and 1/7/30-day changes, peg, mint/burn counts, pause flag, control-role holders and blacklist counts — via a $0.02 x402 paid call (USDC on Base). Use when the user asks about stablecoin health, depeg risk, USDC/EURC supply, or Circle's on-chain actions.
tags: [crypto, stablecoins, usdc, eurc, risk, x402, blockchain-iq, onchain]
version: 1
metadata:
  clawdbot:
    emoji: "💵"
    homepage: "https://github.com/sandi215/blockchainiq-bankr-skills"
    requires:
      bins: [node]
      packages: ["@x402/fetch@2.31.0", "@x402/evm@2.31.0", "viem@2.57.19"]
---

# Blockchain IQ Stablecoin Watch

A health check on the two biggest fiat stablecoins, read from their own
contracts: supply, peg, issuance, and Circle's control actions (pauses,
blacklists, minter changes). The point is to catch trouble — a pause, a
blacklist spike, a supply contraction — before it becomes a depeg headline.

## Cost

One paid call: **$0.02 USDC on Base**
(`GET /api/x402/v1/stablecoins`, x402 v2). Settlement is gasless for the
payer. Tell the user the cost before calling.

Optional add-on, only if the user asks about recent Circle actions: the
control-events feed (`GET /api/x402/v1/stablecoins/events`, **$0.02**).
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

1. Confirm the $0.02 cost.
2. Run the skill script (from this skill's directory):
   `AGENT_PRIVATE_KEY=$AGENT_PRIVATE_KEY node scripts/run.mjs`
   To check the payment terms without spending anything:
   `node scripts/run.mjs --probe`
   The script does a free pre-flight request first, validates the 402
   challenge (network `eip155:8453`, asset USDC
   `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, pay-to
   `0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e`, amount exactly `20000`),
   and only then signs the EIP-3009 payment and retries. Anything
   unexpected refuses to pay. See `references/payment-flow.md`.
3. Present one line per token/chain: supply, 7-day change, mints vs burns
   (7d), paused flag, blacklist count and 30-day adds. Then say plainly
   whether anything looks wrong. See `references/stablecoin-output.md`
   for the response shape.
4. Flag as a warning (do not bury it): `paused: true` on any token, a
   large 30-day blacklist increase, or a 7-day supply contraction.
   A clean bill of health is also an answer — say so explicitly.
5. Always report the cost paid and the settlement transaction hash (Base)
   from the script output. If the call was free this week (a promo), say
   so — do not invent a settlement hash.

## Rules

- Never call any other endpoint for this skill. The control-events add-on
  needs the user to ask for it.
- The API refuses to sell this snapshot when the newest complete day is
  more than 36 hours old (HTTP 503, not charged). If you get a 503, say
  the snapshot is unavailable right now; do not present old supply
  figures as current. Check `asOfDay` on every answer.
- Amounts are token units: USDC in dollars, EURC in euros. Never convert
  EURC to dollars.
- If the API answers 402 after payment, the wallet is empty or the spend
  control refused it. Tell the user to fund the wallet with a little USDC
  on Base; do not retry in a loop.
- Never retry a paid call that already returned a settlement — one payment,
  one snapshot.
