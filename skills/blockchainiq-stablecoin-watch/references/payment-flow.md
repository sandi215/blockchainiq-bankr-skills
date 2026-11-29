# x402 payment flow (Blockchain IQ API)

All three skills in this package pay the same way. This file is the shared
reference; the script in each skill's `scripts/` implements it.

## The flow

1. **Plain request first (free).** `GET` the endpoint with no payment.
   - `200` — the resource is currently free (a promo). Return the data;
     no payment, no settlement hash. Say so.
   - `402` — the normal case. The response carries a `PAYMENT-REQUIRED`
     header: base64 JSON with the price and the payment terms.
   - `503` — the data is stale or unavailable. Per the catalog you are
     **not** charged. Stop; do not attempt a payment.
   - Anything else — stop; do not attempt a payment.
2. **Validate the challenge before any signature exists.** Decode the
   `PAYMENT-REQUIRED` header and check every field against the table below.
   Any mismatch: refuse to pay, and say exactly which field mismatched.
3. **Pay and retry.** The wrapped fetch signs an EIP-3009
   `transferWithAuthorization` (USDC on Base) and retries the request.
   Settlement is gasless for the payer — the facilitator submits the
   on-chain transaction.
4. **Prove it.** Decode the `PAYMENT-RESPONSE` header: it carries the
   payer, the network (`eip155:8453`), and the settlement transaction hash.
   Report the hash to the user. Never invent one.

## Expected terms (the only terms this client will ever pay)

| Field | Expected value |
| --- | --- |
| Network | `eip155:8453` (Base) |
| Asset | USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| Pay-to | `0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e` (Blockchain IQ) |
| Amount | Exactly the endpoint's documented price (see below) |

## Endpoint prices (from the live catalog, 2026-11-28)

| Endpoint | Price | Amount (atomic USDC units) |
| --- | --- | --- |
| `brief` | $0.01 | `10000` |
| `event-risk` | $0.05 | `50000` |
| `calendar` | $0.03 | `30000` |
| `macro` | $0.05 | `50000` |
| `stablecoins` | $0.02 | `20000` |
| `stablecoin-events` | $0.02 | `20000` |

## Spend controls

- Per-call cap: the endpoint's own price (the client refuses anything
  above it, and refuses an amount that differs from it at all).
- Session cap: the demo runs all three skills for $0.08 total. A skill
  never makes a second paid call unless the user asked for its documented
  add-on.
- The wallet should be a **dedicated low-balance wallet** holding a
  little USDC on Base. Never a main wallet. The key lives only in the
  `AGENT_PRIVATE_KEY` environment variable — never in a file, never in
  chat, never in logs.

## Errors

| Situation | What it means | What to do |
| --- | --- | --- |
| 402 on the pre-flight | Normal — this is the price quote | Validate, then pay |
| 402 after payment | Wallet empty, or spend control refused | Tell the user to fund the wallet; do not loop |
| 503 | Stale data, not charged | Say unavailable; do not show old data as fresh |
| 429 / 5xx | Rate limit or server error | Wait, retry the *unpaid* pre-flight once; never re-sign blindly |
| Challenge mismatch | Terms differ from the table above | Refuse to pay, report the mismatching field |

## Proof from a real call

A $0.01 `brief` call settled on Base as
`0xc53111f9b133ee1cac0943fcc3a2c3e3207129a0c14b4074954398ca09c056cf`
(block 57225194, 2026-11-14): EIP-3009 `transferWithAuthorization`, 10000
USDC from the payer wallet to the pay-to address above. That is what a
settlement proof looks like.
