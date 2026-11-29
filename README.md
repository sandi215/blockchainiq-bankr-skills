# Blockchain IQ — Bankr Skills Package

Three [Bankr](https://bankr.bot) skills for the
[Blockchain IQ x402 crypto data API](https://www.blockchainiq.co/api/x402/v1):
pay-per-call market data, paid in USDC on Base via the x402 standard. No
account, no API key — a wallet holding a little USDC on Base is the only
credential.

Built for the **Blockchain IQ Happy Holidays Build Contest** — Bankr skills
package slot (minimum 3 skills), $100 USDC, entries close 25 Dec 2026
23:59 Central, winners announced and paid by 31 Dec 2026.
Rules: https://www.blockchainiq.co/happy-holidays

## The three skills

| Skill | What it does | Paid call | Cost |
| --- | --- | --- | --- |
| `blockchainiq-market-brief` | Morning market brief: BTC/ETH/SOL/XRP prices with 24h/7d/30d moves, events in the next 48h, risk flags | `GET /api/x402/v1/brief` | **$0.01** |
| `blockchainiq-event-risk` | Event-risk radar: scheduled market-moving events for the next N days (US data, FOMC/ECB/BoJ, Treasury auctions, crypto/regulatory), importance 1-3, official sources | `GET /api/x402/v1/event-risk` | **$0.05** |
| `blockchainiq-stablecoin-watch` | Stablecoin health watch: Circle USDC/EURC supply, peg, mints/burns, pause flag, blacklist counts, control roles — read from the contracts | `GET /api/x402/v1/stablecoins` | **$0.02** |

Each skill is a self-contained Bankr skill directory (`SKILL.md` +
`references/` + `scripts/`) following the
[Bankr SKILL.md format](https://docs.bankr.bot/skills/in-bankr/skill-format/).
Install one from GitHub by asking Bankr in chat:

```
install the blockchainiq-market-brief skill from https://github.com/sandi215/blockchainiq-bankr-skills/tree/main/skills/blockchainiq-market-brief
install the blockchainiq-event-risk skill from https://github.com/sandi215/blockchainiq-bankr-skills/tree/main/skills/blockchainiq-event-risk
install the blockchainiq-stablecoin-watch skill from https://github.com/sandi215/blockchainiq-bankr-skills/tree/main/skills/blockchainiq-stablecoin-watch
```

## How payment works (and why it is safe)

Every paid call goes through the same client (`src/biq-client.mjs`, vendored
byte-identically into each skill's `scripts/biq-x402.mjs`):

1. **Free pre-flight first.** A plain request: `200` means the resource is
   currently free (a promo) — no payment; `402` is the price quote;
   `503` means stale data and you are not charged.
2. **Validate the challenge before any signature exists.** The 402
   `PAYMENT-REQUIRED` header is checked against the documented terms —
   network `eip155:8453` (Base), asset USDC
   `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, pay-to
   `0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e` (Blockchain IQ), and the
   exact amount for that endpoint. Anything unexpected refuses to pay.
3. **Pay and retry.** The wrapped fetch signs an EIP-3009
   `transferWithAuthorization` (USDC on Base) and retries. Settlement is
   gasless for the payer — the facilitator submits the on-chain transaction.
4. **Prove it.** The `PAYMENT-RESPONSE` header carries the payer, the
   network, and the settlement transaction hash, which is printed for
   every call.

Spend controls: each endpoint's price is a hard cap (the client refuses an
amount that differs from the documented price at all), and each skill makes
exactly one paid call unless the user asks for its documented add-on
(macro $0.05, 90-day calendar $0.03, stablecoin control events $0.02).

A real settlement from this integration, for reference: a $0.01 `brief`
call settled on Base as
[`0xc53111f9b133ee1cac0943fcc3a2c3e3207129a0c14b4074954398ca09c056cf`](https://basescan.org/tx/0xc53111f9b133ee1cac0943fcc3a2c3e3207129a0c14b4074954398ca09c056cf)
(block 57225194, 2026-11-14): 10000 USDC from the payer wallet to the
pay-to address above.

## Setup

```
npm install
```

Create a **dedicated low-balance wallet** for the demo and fund it with a
little USDC on Base. ~$0.10 USDC covers all three skills ($0.08) with
headroom. Never use a main wallet here. The key lives in the
`AGENT_PRIVATE_KEY` environment variable only — never commit it, never
paste it in chat. (`credentials.json` is git-ignored as a belt-and-braces
measure; this repo does not use it.)

## Demo (one paid call per skill, $0.08 total)

```
AGENT_PRIVATE_KEY=0x... npm run demo
```

Prints each skill's summary and the three settlement transaction hashes.

Check the payment terms without spending anything:

```
npm run demo:probe
```

Per-skill runners (from the skill's own directory — these are the scripts
Bankr runs):

```
cd skills/blockchainiq-market-brief
AGENT_PRIVATE_KEY=0x... node scripts/run.mjs [--with-macro]
node scripts/run.mjs --probe

cd ../blockchainiq-event-risk
AGENT_PRIVATE_KEY=0x... node scripts/run.mjs [--days 7] [--min-importance 2] [--with-calendar]
node scripts/run.mjs --probe

cd ../blockchainiq-stablecoin-watch
AGENT_PRIVATE_KEY=0x... node scripts/run.mjs [--with-events]
node scripts/run.mjs --probe
```

## Tests (no spending)

```
npm test
```

- `test/test-skills-format.mjs` — SKILL.md frontmatter (name +
  description), referenced files exist, vendored clients byte-identical to
  `src/biq-client.mjs`, shared payment-flow doc identical across skills,
  and a scan for secret-looking material in the repo.
- `test/test-free.mjs` — live free checks: the catalogue returns 200 and
  lists the three endpoints at their documented prices; each paid endpoint
  without payment returns 402 with the documented Base terms.
- `test/test-paid-mock.mjs` — mock paid-flow end to end for all three
  skills (runner → settlement proof) plus adversarial challenge-validation
  checks (wrong network, wrong asset, wrong pay-to, wrong amount all
  refuse to pay).

## For the contest judges

Clone into a clean folder, follow the README above, and run the demo:

```
git clone https://github.com/sandi215/blockchainiq-bankr-skills.git
cd blockchainiq-bankr-skills
npm install
AGENT_PRIVATE_KEY=0x... npm run demo
```

The demo makes three paid calls ($0.08 total) and prints the settlement
transaction hashes. `npm test` runs without spending anything. No secrets
are in this repository; the only credential is the `AGENT_PRIVATE_KEY`
environment variable you supply.

## Layout

```
blockchainiq-bankr-skills/
├── README.md / LICENSE (MIT) / package.json / .gitignore
├── src/
│   ├── biq-client.mjs   # x402 client: pre-flight challenge validation + spend caps
│   ├── skills.mjs       # the three skill runners + formatters
│   └── index.mjs        # public exports
├── skills/
│   ├── blockchainiq-market-brief/      # SKILL.md + references/ + scripts/
│   ├── blockchainiq-event-risk/        # SKILL.md + references/ + scripts/
│   └── blockchainiq-stablecoin-watch/  # SKILL.md + references/ + scripts/
├── examples/
│   └── run-all.mjs      # demo: all three skills, $0.08 total
└── test/
    ├── test-skills-format.mjs
    ├── test-free.mjs
    └── test-paid-mock.mjs
```

## Status

- Skills written + format-validated; mock paid-flow tests pass; free
  endpoints live-verified (catalogue 200, 402 terms correct for all three
  endpoints).
- Real paid calls: a $0.01 `brief` call already settled on Base (hash
  above, 14 Nov 2026). The full three-skill demo ($0.08) runs once the
  dedicated wallet is funded and `AGENT_PRIVATE_KEY` is set.

## License

MIT — see `LICENSE`.
