# Repository and write audit

Date: 2026-12-16. Sources inspected: the Freebuff workspace project for
`akverse-trading-1lvlu5.freebuff.site` and the GitHub repository
`abdulkudus9863-star/akverse-ipo-sync`.

## 1. State before this work

### GitHub repository `akverse-ipo-sync`

Contained only two files:

- `README.md` (workflow description)
- `.github/workflows/ipo-sync.yml` (10-minute pinger that called three sync URLs)

Everything else was missing from GitHub.

### Local application (the real source)

- **Frontend**: Vite 5.4.8, TypeScript 5.6.2, three.js 0.169.0. Entry `index.html` + `src/main.ts`.
  - `globe.ts`, `global.ts`, `globalData.ts` — 3D Earth, financial centres, sessions. The old decorative 3D studio background (`scene.ts`) was replaced by a static dotted world map (`public/dotted-world-map.svg`).
  - `historical.ts`, `historicalData.ts` — Historical Economic Earth (World Bank indicators).
  - `ipo.ts`, `ipo.css` — Global IPO Intelligence UI.
  - `ecoIntel.ts`, `eco.css` — Global Economic Intelligence panel and mini block.
  - `providers.ts` — API client for news, market, history, calendar, World Bank.
  - `ui.ts`, `market.ts`, `chart.ts`, `content.ts`, `sniperSource.ts`, `indicators.ts`, `styles.css` — studio UI, charts and research content.
  - `public/` — static assets, Earth textures (`public/earth/`), country GeoJSON (`public/geo/`).
- **Backend**: one Cloudflare Worker `worker.js` (~2650 lines) serving `dist/` assets and `/api/news`, `/api/market`, `/api/history`, `/api/calendar`, `/api/ipo`, `/api/wb`.
- **Storage**: D1 (Cloudflare SQLite) with five IPO tables: `ipo_deals`, `ipo_calendar_events`, `ipo_news`, `ipo_sync_logs`, `ipo_sync_state`.
- **Hosting**: Freebuff Sites (`sites.manifest.json`, site id kept locally in `SITE_ID.txt`).

### Modules: exists vs. missing

| Module | State in source |
| --- | --- |
| Interactive 3D Earth and financial centres | Exists |
| Global Markets (indices, forex, crypto, commodities) | Exists (live upstream quotes, edge-cached, not stored in D1; bonds/yields only as far as data providers supply) |
| Global Economic Intelligence and releases | Exists (trade/economic calendar, edge-cached) |
| Historical Economic Earth | Exists (World Bank API, edge-cached) |
| Global IPO Intelligence | Exists with D1 storage and sync |
| Global news and financial research | Exists (RSS feeds, edge-cached) |
| Market sessions and regional intelligence | Exists (computed in frontend, no server storage) |
| Corporate and company intelligence | **Built in this change (Company Universe, Section 8).** Live read-only `/api/company` views over SEC EDGAR (US registrant search, profile, XBRL financials, recent filings, comparison), Yahoo Finance (global equity listings, prices and annual reported financials for global listings) and GLEIF (global legal entity profiles, ownership and subsidiary links), plus local watchlists. Non-SEC global companies show a price, Yahoo Finance annual financial figures (missing fields marked not reported) and GLEIF registry data when matched; they have no SEC filings and are not in the SEC comparison table. Events, AI research and full-text filing search remain not built and labelled coming soon. See `docs/COMPANY_UNIVERSE.md`. |
| Stored market/economic history in D1 | **No schema or job exists.** Not built. |
| IPO Intelligence (Section 9) | **Built in this change.** `src/ipoIntelligence.ts`, `src/ipoIntelligence.css`, `ipoWorker.js`, `/api/ipo-intel` read-only views, tests and `docs/IPO_INTELLIGENCE.md`. Reuses the existing Nasdaq calendar, NSE India, SEC EDGAR, Yahoo Finance and GLEIF integrations. No D1 writes; personal workspace is browser-local. Unavailable fields (SME, category/day-wise subscription, anchor investors, shareholding pattern, DRHP/RHP risk extraction, peer multiples) are labelled, not invented. AI analyst is retrieval-based with no generative model connected. |
| Tariff Intelligence (Section 7) | **Built in this change.** `src/tariff.ts`, `src/tariff.css`, `src/tariffData.ts`, `/api/tariff` read-only views, tests and `docs/TARIFF_INTELLIGENCE.md`. Reference DDL is in `database/schema.sql`; no D1 tables were created or written and no write budget is used by map interactions. |

No code was invented for the remaining missing items (stored market/economic
history, full-text filing search, corporate events, AI research). The repository
is structured so they can be added later as new tables and new jobs without
touching existing data.

## 2. Database write audit (cause of the hosting pause)

Host report: 26,019 database rows written in one day against a 20,000 free
daily limit ("rows written" includes index entries, so one deal row can cost
several units). The pause is a host policy; it was **not** bypassed.

Findings in the old `worker.js`:

| # | Finding | Effect | Fix in this change |
| --- | --- | --- | --- |
| 1 | `ipoDb()` ran the full schema batch (5 `CREATE TABLE IF NOT EXISTS`, 4 `CREATE INDEX IF NOT EXISTS`, 3 `DROP INDEX IF EXISTS`) on every cold start | DDL statements run repeatedly; schema writes on each isolate start | Schema is checked with a read-only `sqlite_master` query; DDL runs only when something is missing. Legacy index drops run once, only if the index exists (`worker.js` `ipoSchemaPresent`, `ipoDb`) |
| 2 | Page requests could trigger full syncs (`ipoCalendar`, `ipoIndia`, `ipoNews` called sync functions on stale data) | Visitors caused database writes and repeated fetches | Public read handlers now only read stored data, or fetch live into edge cache when nothing is stored. **All D1 writes now happen only in the sync job** |
| 3 | No write budget | One request could write unbounded rows | `guardDb()` counts every write against `SYNC_MAX_WRITES_PER_RUN` (default 300) and a persistent daily budget `SYNC_DAILY_WRITE_BUDGET` (default 8000, well below 20000). It throws `WRITE_BUDGET` and the job stops safely |
| 4 | No lock between overlapping runs | Two pingers could sync the same stage and double-write | Atomic lease row `lock:<stage>` in `ipo_sync_state` with a 4-minute lease; overlapping calls return `status: "busy"` and write nothing |
| 5 | `dbSetState` always upserted even when the value was identical | One state row write per call even with no change | `dbSetState` reads first and skips the write when JSON is unchanged |
| 6 | Log prune `DELETE` ran on every sync call | Unneeded statement each run | Runs only when old rows exist (`SELECT COUNT` first) |
| 7 | Sync routes were public GETs | Anyone could start writes; rate abuse | `SYNC_TOKEN` (header token or HMAC signature) required for write routes; fixed-window rate limit per IP |
| 8 | Duplicate deals in one feed could be written twice | Extra upserts | `dedupeDeals()` before diffing; upserts only for new/changed rows, deletes only for removed rows |
| 9 | No dry-run and no health view | Could not estimate writes or see last success | `dryRun=1` (counts writes, executes none), `/api/health` and `/api/sync/status` report budget and last success per source |

Existing protections kept: diff-only upserts for deals/events/news, one backfill
month per hour, retry backoff, failed syncs keep the stored copy.

## 3. What was migrated into this repository

- Complete frontend source `src/`, `index.html`, `public/`, config files.
- Complete Worker `worker.js` with the hardening above.
- New `sync/` runner and libraries, `tests/`, `database/schema.sql`, docs.
- Updated workflows (scheduled sync, CI) and deployment configs.
- The original IPO sync workflow behaviour is preserved in its new form:
  same 10-minute cron, same three IPO stages, plus independent jobs for
  economic calendar, markets and news, and a dry-run option.

## 4. Not changed / not verified

- No production data was deleted, rewritten or migrated; no tables dropped.
- The Freebuff production deploy was **not** performed: the site is still paused
  by the host (HTTP 429), so the new Worker code is not live yet.
- The scheduled GitHub workflow has **never fired** on its `schedule` trigger
  (0 scheduled runs as of 2026-12-16 01:30 UTC). Only a manual run exists.
  The new workflow keeps the same trigger and documents this; the root cause is
  on the GitHub side and was not solved here.
- After this audit, the Performance Lab (Section 5) was removed from the frontend.
  It had no API calls, no sync job and no database operations, so write usage did
  not change. The remaining sections were renumbered (Journal 05, Global 06,
  About 07). Economic Intelligence was verified on the live site on 2026-12-16;
  see `docs/ECONOMIC_INTELLIGENCE.md` for behaviour and known limits.
