---
name: blockchainiq-market-brief
description: Fetch the Blockchain IQ crypto market brief — BTC, ETH, SOL and XRP prices with 24h/7d/30d moves, scheduled events in the next 48 hours, and short risk flags — via a $0.01 x402 paid call (USDC on Base). Use when the user asks for the market brief, what's moving, or a morning crypto update.
tags: [crypto, market-data, x402, blockchain-iq, brief]
version: 1
metadata:
  clawdbot:
    emoji: "📰"
    homepage: "https://github.com/sandi215/blockchainiq-bankr-skills"
    requires:
      bins: [node]
      packages: ["@x402/fetch@2.31.0", "@x402/evm@2.31.0", "viem@2.57.19"]
---

# Blockchain IQ Market Brief

Get the opening market brief for a trading day: prices, moves, what's on the
calendar in the next 48 hours, and the risk flags that follow from them.

## Cost

One paid call: **$0.01 USDC on Base** (`GET /api/x402/v1/brief`, x402 v2).
Settlement is gasless for the payer. Tell the user the cost before calling.

Optional add-on, only if the user asks for macro context: US macro
indicators (`GET /api/x402/v1/macro`, **$0.05**). Never add it silently.

## Prerequisites

- A wallet holding a little USDC on Base. Use a **dedicated low-balance
  wallet** — never a main wallet.
- The wallet's private key in the `AGENT_PRIVATE_KEY` environment variable
  (Bankr secure env vars, or your shell). Never print it, never paste it
  into chat, never write it to a file.
- Node.js plus the packages in this skill's frontmatter (Bankr's sandbox
  installs them; in this repo they come from `npm install` at the root).

## Workflow

1. Confirm the cost ($0.01) and that the user wants the brief.
2. Run the skill script (from this skill's directory):
   `AGENT_PRIVATE_KEY=$AGENT_PRIVATE_KEY node scripts/run.mjs`
   To check the payment terms without spending anything:
   `node scripts/run.mjs --probe`
   The script does a free pre-flight request first, validates the 402
   challenge (network `eip155:8453`, asset USDC
   `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, pay-to
   `0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e`, amount exactly `10000`),
   and only then signs the EIP-3009 payment and retries. Anything
   unexpected refuses to pay. See `references/payment-flow.md`.
3. Present the brief: coins with prices and 24h/7d/30d moves, the 48h
   events, and the risk flags — in that order. See
   `references/brief-output.md` for the response shape.
4. Always report the cost paid and the settlement transaction hash (Base)
   from the script output. If the call was free this week (a promo), say
   so — do not invent a settlement hash.

## Rules

- Never call any other endpoint for this skill. The macro add-on needs the
  user to ask for it.
- If the API answers 503, the data is stale and you were **not** charged.
  Say the brief is unavailable right now; do not present old numbers as
  fresh. Check `asOf` and refuse data older than 24 hours.
- If the API answers 402 after payment, the wallet is empty or the spend
  control refused it. Tell the user to fund the wallet with a little USDC
  on Base; do not retry in a loop.
- Never retry a paid call that already returned a settlement — one payment,
  one brief.
