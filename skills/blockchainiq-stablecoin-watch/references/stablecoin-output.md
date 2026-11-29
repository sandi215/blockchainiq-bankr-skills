# Stablecoin snapshot — response shape

`GET /api/x402/v1/stablecoins` — $0.02, parameter-free.

## What it returns

A list, one entry per token per chain (USDC on Ethereum/Base/Arbitrum,
EURC on Ethereum/Base):

```json
{
  "chain": "base", "token": "USDC",
  "contract": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  "asOfDay": "2026-10-16", "asOfBlock": 52702926,
  "totalSupply": 4404196677.18,
  "supplyChange": { "d1": 12780680.9, "d7": -1642516.69, "d30": 165950306.26 },
  "netIssuance7d": { "cctpV1": 106096655.28, "cctpV2": 51937268.78, "gateway": 17621254.51, "unlabelled": -177297695.26 },
  "completeDays7d": 7, "mints7d": 28546, "burns7d": 20737,
  "paused": false,
  "implementation": "0x2ce6311ddae708829bc0784c967b7d77d19fd779",
  "lastUpgradeAt": "2023-12-14T18:34:07.000Z",
  "roles": { "masterMinter": "0x2230...", "blacklister": "0x1f2e...", "pauser": "0xd357...", "owner": "0x3abd...", "admin": "0x4fc7..." },
  "blacklist": { "current": 503, "complete": true, "adds30d": 11, "removes30d": 0 },
  "lastControlEvent": { "type": "MinterConfigured", "block": 52699328, "time": "2026-10-16T22:00:03.000Z", "tx": "0xa388...", "subject": "0x880a..." },
  "historyFrom": "2023-08-18", "openGaps": 0,
  "refreshedAt": "2026-10-17T01:16:14.106Z"
}
```

- Amounts are **token units**: USDC in dollars, EURC in euros. Never
  convert EURC to dollars.
- `netIssuance7d` is mints minus burns by verified minter class: CCTP V1 /
  V2 (Circle's Cross-Chain Transfer Protocol), Gateway, or unlabelled.
- The API refuses to sell the snapshot when the newest complete day is
  more than 36 hours old (HTTP 503, not charged).
- `asOfDay` is the day the figures cover. If it is not yesterday or today,
  the data is stale — say so.

## How to present it

1. One line per token/chain: supply, 7-day change, mints vs burns (7d),
   paused flag, blacklist count and 30-day adds.
2. A verdict line: clean, or a warning. Warn on: `paused: true` on any
   token, a large 30-day blacklist increase, or a 7-day supply
   contraction. Quote the numbers behind the warning.
3. Always include `asOfDay`.

## Optional control-events add-on

`GET /api/x402/v1/stablecoins/events` — $0.02. Every control event
Circle's USDC and EURC contracts emitted since a date (default 30 days,
at most 90 back per call), newest first, 500 a page with a cursor:
blacklistings and reversals, pauses, minter allowances and removals,
control-role changes and proxy upgrades. Only call it when the user asked
about recent Circle actions.
