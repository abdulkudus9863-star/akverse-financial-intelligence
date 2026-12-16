# Global Economic Intelligence

Verified on the live site on 2026-12-16. Source: `src/ecoIntel.ts`, `src/eco.css`,
`src/global.ts` (live calendar desk) and `src/historical.ts` (country releases).
The calendar read API is `GET /api/calendar` in `worker.js` (read-only, edge-cached).

## Verified behaviour

- **Provider:** TradingView economic calendar, with the provider fallback already in
  `worker.js`. The live check returned `status: connected`, 600 events, and a
  window from 2026-12-14 to 2026-12-24.
- **Upcoming and released:** The live desk has UPCOMING, TODAY, TOMORROW,
  RELEASED · ACTUALS and ALL LOADED ranges. The hero card shows the next
  high-importance release within 24 hours, or the next upcoming release.
- **Actual figures:** Previous, forecast and actual values come only from the
  provider. Missing values show `—`. Past events without an actual show
  `DUE · NO ACTUAL YET`. The panel never estimates or invents a figure.
  "LATEST ACTUAL FIGURES" shows the newest four released events.
- **Countdowns:** The hero countdown and every row countdown tick once per second.
  Tones change near the release time (calm, soon, urgent, due, released).
- **Time zones:** All 11 options work: device zone, UTC, New York, London,
  Frankfurt/Paris, Mumbai, Shanghai/Hong Kong, Tokyo, Singapore, Dubai and Sydney.
  Changing the zone re-renders times, dates, the zone clock and the UTC offset.
- **Filters:** Range, importance (High/Medium/Low), currency and search work on
  the loaded list. The country history view also filters by currency row.
- **Automatic refresh:** Every 60 seconds while the page is visible. The live
  check observed one automatic `GET /api/calendar` request (200) and the timer
  reset. Refresh pauses while the browser tab is hidden.
- **Manual refresh and fallback:** "REFRESH NOW" forces a reload. If a refresh
  fails or the provider does not answer, the last stored calendar copy stays on
  screen with a `REFRESH FAILED · SHOWING THE LAST STORED CALENDAR COPY` banner.
- **Write safety:** `/api/calendar` is a public read route and never writes to D1.
  IPO writes stay behind the signed sync route, the write budget, the lock and
  the rate limit. The Performance Lab removal did not change any database
  operation, because that section had no server calls or writes.

## Known limitations (not fixed)

- **80-row display limit:** The live table renders at most 80 rows at once
  (`liveEvents(tz, now).slice(0, 80)`). The feed held 470 upcoming events during
  the check, so rows after the first 80 are not shown. "ALL LOADED" also stops
  at 80 rows. Filters and search apply before the slice.
- **Short provider window:** The feed covers about 2 days back and 9 days ahead
  (14 to 24 December 2026 during the check). Releases outside that window do not
  appear.
- **Missing provider fields:** Some events have no forecast or previous value,
  and some released events have no actual yet. They stay blank as `—` or
  `DUE · NO ACTUAL YET`.
- **Hidden tabs:** Auto refresh does not run while the browser tab is hidden.
  It catches up on the next visible tick.

These limits are documented only. Behaviour was not changed.

## Tests

`tests/eco-intel.test.mjs` covers the 11 time zones, the 60-second refresh
constant, countdown text and tones, actual-vs-forecast comparison, country
currency and time-zone mapping, zone labels and the documented limits/fallbacks.
The test transpiles `src/ecoIntel.ts` with the project's TypeScript compiler.
