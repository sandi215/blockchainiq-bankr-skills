# Market brief — response shape

`GET /api/x402/v1/brief` — $0.01, parameter-free.

## What it returns

```json
{
  "asOf": "2026-10-10T07:10:24.000Z",
  "coins": [
    {
      "coinId": "bitcoin", "symbol": "btc", "price": 82655,
      "change24h": 0.21, "change7d": -4.1, "change30d": -8.7,
      "marketCapRank": 1, "priceSource": "coingecko"
    }
  ],
  "events": [
    { "date": "2026-10-10", "time": "08:30", "title": "Producer Price Index (PPI)", "category": "Macro", "importance": 3 }
  ],
  "flags": ["1 high-importance event in the next 48h: Producer Price Index (PPI) (2026-10-10 08:30 ET)"]
}
```

- `coins` — BTC, ETH, SOL, XRP. `priceSource` is `"biq"` (Blockchain IQ's
  own DEX-pool price, used for XRP) or `"coingecko"`.
- `events` — scheduled events in the next 48 hours. `importance` 1-3.
- `flags` — short risk strings derived from the figures.
- Whole-market figures (total cap, volume, dominance) are **not** included —
  do not claim them.

## How to present it

1. One line per coin: `BTC: $82,655 (24h +0.21%, 7d -4.1%, 30d -8.7%)`.
2. Events, in date order, with date/time, category and title.
3. Risk flags verbatim.
4. Always include `asOf`. If `asOf` is more than 24 hours old, say the
   brief is stale and do not present it as current.

## Optional macro add-on

`GET /api/x402/v1/macro` — $0.05. Returns US growth, inflation,
employment and interest-rate indicators from FRED and other official
sources, plus WTI crude oil, gold and silver prices. Each indicator:
`{ seriesId, label, category, value, unit, asOf, priorValue, priorAsOf,
position, refreshedAt }`. Present as one line per indicator with its
prior value for context. Only call it when the user asked for macro
context.
