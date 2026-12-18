# Deployment and operations

## Local development

```bash
npm ci
npm run dev      # Vite on http://localhost:3000; /api/* mirrored from worker.js
npm test         # Worker + sync library tests (in-memory SQLite)
npm run build    # typecheck + dist/
```

The dev server runs the Worker without a database binding; API routes return
live/cached data only. To test D1 locally use Wrangler (below) or the test shim
in `tests/worker-sync.test.mjs`.

## Freebuff Sites (current production)

Current production: `https://akverse-trading-1lvlu5.freebuff.site`
Site id is kept locally in `SITE_ID.txt`. Manifest: `sites.manifest.json`.

**Current status (2026-12-16):** active. The earlier host pause is lifted.
Tariff Intelligence was deployed to preview at 05:45 UTC and production at
05:46 UTC. Live checks passed for Section 7, `/api/health`, all `/api/tariff`
views (HTTP 200, `writes: 0`), and `POST /api/tariff` (HTTP 405).

Safe deploy steps:

1. `npm ci && npm run build && npm test` — all must pass.
2. Set the site secret `SYNC_TOKEN` in Freebuff Sites (Secrets) to a long random value.
3. Deploy the repository root with `sites.manifest.json` to production.
4. Verify:
   - `GET /api/health` returns `lowWrite: true`, `syncAuthConfigured: true`.
   - `GET /api/sync/status` shows stored months and counts (existing data preserved).
   - `GET /api/ipo?view=calendar&month=2026-12` returns stored data with `stored: true`.
   - Signed `GET /api/sync/run?stage=calendar&dryRun=1` returns an estimate with `writes: 0`.
   - Unsigned `GET /api/sync/run?stage=calendar` returns 401.
   - Check `budget.used` before and after one real signed run.
5. Set GitHub secret `AKVERSE_SYNC_TOKEN` to the same value.

No existing table is altered by this deploy; the schema check only creates
missing objects.

## Independent hosting (Cloudflare Workers, optional)

`wrangler.toml` is ready for the same Worker and frontend:

```bash
npm ci && npm run build
npx wrangler d1 create akverse-financial-intelligence   # copy the database id into wrangler.toml
npx wrangler d1 execute akverse-financial-intelligence --file=database/schema.sql --remote
npx wrangler secret put SYNC_TOKEN
npx wrangler deploy
```

- Use a **new** D1 database for migration testing. Importing existing data from
  the Freebuff D1 is a separate approved step and is not automated here.
- Set `AKVERSE_BASE_URL` in the sync workflow (or run `AKVERSE_BASE_URL=... node sync/run.mjs`) to the new URL once traffic is switched by you.
- The live Freebuff site and its data stay untouched until you approve a switch.

## GitHub Actions

- `.github/workflows/ci.yml` — on push/PR: `npm ci`, typecheck, build, tests.
- `.github/workflows/ipo-sync.yml` — cron every 10 minutes at :07, :17, ... :57 UTC plus manual dispatch with a dry-run option.
  - One job per module, each with its own concurrency group and state cache.
  - Repository secret `AKVERSE_SYNC_TOKEN` is required for write jobs.
  - Jobs skip cleanly while the site is paused or the low-write Worker is not live.

Known issue: GitHub's scheduled trigger for this repository produced zero runs
so far (only the manual run on 2026-12-15). Manual dispatch works. If scheduled
runs stay silent, trigger `workflow_dispatch` from an external cron/pinger or
run `node sync/run.mjs --all` on any machine with Node 22 and `SYNC_TOKEN`.

## Company Universe live data (2026-12-17)

Company Universe (Section 8) was connected to live public sources and deployed
to preview and production on 2026-12-17.

- Read-only API: `/api/company` with views `search`, `profile`, `ownership` and
  `compare`. Sources: SEC EDGAR (registrant list, submissions, XBRL company
  facts, recent filings), GLEIF (LEI entity match, parent and subsidiary
  relationships) and Yahoo Finance (share price only). All views return
  `writes: 0`; no D1 table was created or written.
- Production (`https://akverse.freebuff.site/`): HTTP 200; assets
  `assets/index-C9jU1QAT.js` and `assets/index-D82f6EfT.css`.
- Live API checks: `search=Apple` returned 2 rows (AAPL, APLE); `profile` for
  CIK 320193 returned Apple Inc. with FY 2026 SEC XBRL figures and a Yahoo
  price; `ownership` for CIK 320193 matched GLEIF LEI
  `HWUPKR0MPOU8FGXBT394` with 8 direct subsidiaries; `compare` for
  320193,789019 returned AAPL and MSFT columns; missing CIK returned
  `status: "not-found"`. All connected responses reported `writes: 0`.
- Live browser checks: search, profile, relationship graph, ownership tree,
  comparison, filings and order (Company Universe before About) worked with no
  app console errors and no horizontal page overflow at 1440, 768, 390 and 360.
- Known limits are listed in `docs/COMPANY_UNIVERSE.md`: US-listed SEC
  registrants only, GLEIF control links without ownership percentages, and
  estimated market capitalisation, P/E and dividend yield.

### Global company source added (2026-12-17, later)

Company Universe now also searches global equity listings from Yahoo Finance
symbol search and profiles them with Yahoo Finance price data plus a GLEIF
legal entity record when the legal name matches.

- `/api/company?view=search` merges SEC EDGAR rows and non-SEC global listings
  (ETFs, funds and crypto excluded). Search items have `kind: "sec"` or
  `"global"`. The exchange filter applies to SEC rows only.
- `/api/company?view=profile&symbol=...` returns the global listing and price,
  plus GLEIF legal name, LEI, jurisdiction, legal form code, category, status,
  registration number and addresses when matched. Financials, market cap,
  P/E, dividend yield and SEC filings are reported as not available for
  non-SEC companies, not estimated or filled.
- `/api/company?view=ownership&symbol=...` matches GLEIF by the listing legal
  name and returns the same parent/child control links. `lei=` is also
  accepted for direct GLEIF profile and ownership lookups.
- Comparison remains SEC-only because it uses SEC XBRL financials. Global
  search results do not offer ADD TO COMPARE.
- Verification: 57 tests pass; build passes. Live preview checks covered search
  for Toyota (7203.T global row), Nestlé (NESN.SW), Samsung Electronics, plus
  Nestlé profile (LEI `KY37LUS27QQX7BB93L28`, CHF price, honest unavailable
  financials), ownership (52 direct subsidiaries total, 25 shown), relationship
  graph and no page overflow at 390 px. No app console errors.
- Known global limits: GLEIF matching uses the listing legal name, so entities
  published only in local script may have no GLEIF match; no LEI or ownership
  links are shown in that case.

### Global financial statements added (2026-12-18)

Global (non-SEC) listings now load latest annual reported financials from
Yahoo Finance fundamentals timeseries (`ws/fundamentals-timeseries`), in the
company's reporting currency.

- `/api/company?view=profile&symbol=...` returns `financials` with revenue,
  gross profit, operating income, net income, total assets, total liabilities,
  equity, cash, free cash flow and shares outstanding when the feed publishes
  them; missing fields stay `null` and are labelled not reported. Combined
  revenue tags checked: `annualOperatingRevenue`, `annualTotalRevenue`,
  `annualRevenue`.
- Derived market capitalisation uses latest price × reported shares and is
  labelled an estimate. P/E and dividend yield are computed only when EPS or
  dividend per share is present in the feed.
- LEI-only profiles stay without financials (no listing ticker). SEC files,
  ownership, search and the SEC-only comparison table are unchanged.
- Live worker checks: Nestlé `NESN.SW` (CHF, FY2025 revenue 89.885B, net income
  9.033B, market cap ~217.35B), Toyota `7203.T` (JPY, FY2026 revenue 50.685T,
  net income 3.848T), Samsung `005930.KS` (KRW, FY2025 revenue 333.606T, net
  income 44.261T). All returned `status: "connected"` and `writes: 0`.
- Tests: 57/57 pass; build passes.

## IPO Intelligence (2026-12-18)

AKVERSE IPO Intelligence was added as Section 09 (`/ipo-intelligence`) before
About (now 10). Existing sections, `/api/ipo` and the D1 sync jobs are
unchanged. Backend logic is in `ipoWorker.js` (second module in
`sites.manifest.json`), wired from `worker.js`.

- Read-only API: `/api/ipo-intel` with views `radar`, `search`, `profile`,
  `subscription`, `ownership`, `performance` and `ai`. All return `writes: 0`;
  `POST` returns 405. Page requests do not create or write D1 tables.
- Subscription: NSE `ipo-detail?symbol=` supplies category-wise bid details
  (QIB, NII, Retail, Employee, Shareholder) and NSE + BSE consolidated rows.
  The `india` sync job stores one snapshot per open Indian IPO per day in D1
  table `ipo_subscription_daily` (created by the sync job) for daily demand.
  NSE has no day-wise history API, so days before the first stored snapshot
  are labelled unavailable, not estimated.
- The profile is split into three light requests (core, ownership,
  performance) because the preview Worker allows 20 outbound subrequests per
  invocation. `findDeal` only queries the NSE feed for `in-` ids and only the
  5-month calendar window for US ids.
- Live production checks: `/ipo-intelligence` serves the new asset; radar
  returned 97 deals (US + NSE); US profile `us-1393582-118650` (Chilwa
  Minerals) returned 8 EDGAR documents, GLEIF entity and delayed prices
  (issue 5.6, current 2.56, S&P 500 benchmark); NSE profile `in-ATOMBERG`
  returned subscription 14.57×, 3 official portals and delayed prices (issue
  123.5, current 176.35, NIFTY 50 benchmark); AI answers returned
  `mode: "retrieval-based"` with citations. `/api/ipo`, `/api/company`,
  `/api/tariff` and `/api/health` still return 200.
- Preview browser checks: desktop 1440 and mobile 360/390/430 with no page
  overflow; radar, search, profile, subscription, fundamentals, ownership,
  performance, risk, score, AI, compare and workspace tabs; nav route
  `/ipo-intelligence` scrolls to the section and leaving restores `/#...`;
  Company Universe link opens the matching company profile.
- Tests: 64/64 pass; typecheck and build pass.
- Known limits: SME board, industry, lot size, registrar, anchor investors,
  shareholding pattern, fresh/OFS split, peer multiples, DRHP/RHP risk
  extraction and sector/board performance are not in the connected feeds and
  are labelled unavailable. Subscription category data covers NSE main-board
  issues; US listings stay unavailable. Daily subscription history starts
  from the first stored sync snapshot. The AI analyst is retrieval-based; no
  generative model is connected. Personal workspace is browser-local because
  the platform has no sign-in.

## Rollback

- Freebuff: redeploy the previous commit's `worker.js` + `dist/`.
- Data: no destructive change was made; all new state lives in the existing
  `ipo_sync_state` table under new keys (`budget:*`, `lock:*`).
