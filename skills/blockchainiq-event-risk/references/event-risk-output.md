# Event risk — response shape

`GET /api/x402/v1/event-risk?days=7&minImportance=1` — $0.05.

## What it returns

```json
{
  "from": "2026-10-10",
  "days": 7,
  "events": [
    {
      "id": "fred:10:2026-10-14", "date": "2026-10-14", "time": "08:30",
      "category": "Macro", "region": "US", "title": "Consumer Price Index (CPI)",
      "importance": 3, "firm": true, "source": "FRED",
      "sourceUrl": "https://fred.stlouisfed.org/releases/calendar"
    }
  ],
  "highImportance": 1
}
```

- `days` — 1-90, default 7. `minImportance` — 1, 2 or 3, default 1
  (everything). Both are query parameters.
- `category` — Macro, Monetary, Treasury, Regulatory, or Crypto.
- `importance` — 1 (notable), 2 (important), 3 (market-moving).
- `time` — US Eastern, `HH:MM`, or null (all-day event).
- `firm` — true when the date/time is confirmed.
- `source` / `sourceUrl` — the official source; link to it when presenting.

## How to present it

1. Headline: `Event risk: N event(s), M high-importance, next D day(s)
   from YYYY-MM-DD`.
2. Events in date order. Mark importance with `!` (1), `!!` (2), `!!!` (3)
   and always name the category: `- 2026-10-14 08:30 [!!!] [Macro] Consumer
   Price Index (CPI) (US) — FRED`.
3. Call out importance-3 items in a separate short list at the top when
   there are any — those are the ones that move markets.
4. Never present a past event as upcoming: check every `date` against
   today before listing it.

## Optional calendar add-on

`GET /api/x402/v1/calendar` — $0.03. The next 90 days of market-moving
events (US data releases, FOMC/ECB/BoJ decisions, Treasury auctions,
crypto and regulatory milestones), refreshed daily. Each event has the
same shape as above. Only call it when the user asked for the longer
90-day view.
