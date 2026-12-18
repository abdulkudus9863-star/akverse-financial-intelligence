# Architecture

```
Browser (Vite + TypeScript + three.js)
        │  same-origin GET /api/*
        ▼
Cloudflare Worker  worker.js  ── static assets (dist/ via ASSETS)
        │
        ├── Read APIs (no writes)
        │     /api/news, /api/market, /api/history, /api/calendar,
        │     /api/ipo (calendar, india, overview, news, px, sec),
        │     /api/tariff (overview, country, bilateral, product, policy, agreements),
        │     /api/company (search, profile, ownership, compare),
        │     /api/ipo-intel (radar, search, profile, ownership, performance, ai),
        │     /api/wb, /api/health, /api/sync/status
        │
        └── Private write route (SYNC_TOKEN required)
              /api/sync/run  (alias: /api/ipo?view=run)
              stages: calendar | india | news | all   (+ dryRun=1)
                    │
                    ▼
              D1 database (env.DB)
              ipo_deals, ipo_calendar_events, ipo_news,
              ipo_sync_logs, ipo_sync_state
```

Independent background collection:

```
GitHub Actions (cron every 10 min)  ──  one job per module, own concurrency group + state cache
   └── node sync/run.mjs --job <name>
         ├── reads /api/sync/status (public, read-only)
         ├── checks local budget + failure backoff + file lock
         ├── signs the request (HMAC) and calls /api/sync/run?stage=...
         └── writes JSON logs + health report artifact
```

## Directory map

| Path | Purpose |
| --- | --- |
| `index.html` | App shell, preloader, navigation |
| `src/main.ts` | Frontend entry |
| `src/globe.ts` | Interactive 3D Earth for the Global section |
| `public/dotted-world-map.svg` | Static dotted world map background outside the hero (no 3D background) |
| `src/global.ts`, `src/globalData.ts` | Global Earth mode, markets, sessions, centres, news, calendar wiring |
| `src/historical.ts`, `src/historicalData.ts` | Historical Economic Earth |
| `src/ipo.ts`, `src/ipo.css` | Global IPO Intelligence |
| `src/ecoIntel.ts`, `src/eco.css` | Global Economic Intelligence panel: TradingView calendar, actuals, countdowns, 11 zones, 60-second refresh (shared by live and historical modes). See `docs/ECONOMIC_INTELLIGENCE.md` for known limits |
| `src/tariff.ts`, `src/tariff.css`, `src/tariffData.ts` | Tariff Intelligence (Section 7, route `/tariff-intelligence`): custom SVG 2D world map, trade routes, country/bilateral panels, product/HS explorer, policy monitor, agreements, impact lab. Read-only APIs only. See `docs/TARIFF_INTELLIGENCE.md` |
| `src/companyUniverse.ts`, `src/companyUniverse.css` | Company Universe (Section 8, before About): live company search across SEC EDGAR and global Yahoo Finance listings, SEC profiles and XBRL financials, global price, annual reported financials from Yahoo Finance and GLEIF registry profiles, recent SEC filings, GLEIF ownership and subsidiary graph/explorer, SEC comparison of up to three companies and local watchlists. Events and AI research are still labelled coming soon. See `docs/COMPANY_UNIVERSE.md` |
| `src/ipoIntelligence.ts`, `src/ipoIntelligence.css`, `ipoWorker.js` | IPO Intelligence (Section 9, route `/ipo-intelligence`): Market Radar, unified search, 12-part IPO profile, subscription, fundamentals/valuation, ownership, listing performance, risk & documents, transparent score, retrieval-based AI analyst, Compare Lab and local workspace. Backend logic lives in `ipoWorker.js` (`createIpoIntel`), wired from `worker.js` and listed in `sites.manifest.json`. See `docs/IPO_INTELLIGENCE.md` |
| `src/capitalUniverse.ts`, `src/capitalUniverse.css`, `capitalWorker.js`, `capitalMeta.js` | Global Capital Flow Universe (Section 10, route `/capital-flow-universe`): interactive 2D world map of reported capital movements, country intelligence, capital-flow explorer, historical timeline, global analytics, relationship network, research insights and retrieval-based AI assistant. Backend logic lives in `capitalWorker.js` (`createCapitalIntel`), wired from `worker.js` and listed in `sites.manifest.json`. Static snapshots: `public/data/capital-bilateral.json`, `public/data/capital-overview.json`. See `docs/CAPITAL_FLOW_UNIVERSE.md` |
| `public/geo/countries-50m.geojson`, `public/geo/tariff-countries.json`, `public/data/tariff-reference.json` | Natural Earth boundaries, country metadata, and last-known tariff snapshot fallback for Tariff Intelligence |
| `public/data/capital-bilateral.json`, `public/data/capital-overview.json` | Reported bilateral capital positions (IMF PIP/DIP) and World Bank WDI overview snapshots for the Capital Flow Universe |
| `scripts/build-capital-snapshot.mjs`, `scripts/build-capital-overview.mjs` | Rebuild the Capital Flow Universe static snapshots from IMF and World Bank sources |
| `src/providers.ts` | Typed HTTP client for the read APIs |
| `src/ui.ts`, `src/market.ts`, `src/chart.ts`, `src/content.ts`, `src/sniperSource.ts`, `src/indicators.ts`, `src/styles.css` | Studio UI, charts, research content |
| `public/` | Static assets: Earth textures (`public/earth`), countries GeoJSON (`public/geo`), images, favicon |
| `worker.js` | Site Worker: assets + APIs + D1 sync engine |
| `sync/` | Node sync runner, libraries and job definitions (no npm dependencies) |
| `tests/` | Worker tests (in-memory SQLite D1 shim), sync library tests and Economic Intelligence tests |
| `database/schema.sql` | Schema reference, `IF NOT EXISTS` only |
| `sites.manifest.json` | Freebuff Sites manifest (entry `worker.js`, assets `dist/`) |
| `wrangler.toml` | Optional independent Cloudflare Workers deployment |
| `.github/workflows/` | `ci.yml` (typecheck/build/tests), `ipo-sync.yml` (scheduled data collection) |
| `docs/` | Audit, architecture, economic intelligence, sync, API, security, deployment |

## Tariff Intelligence data flow

```
Tariff Intelligence (Section 7, /tariff-intelligence)
   ├── /geo/countries-50m.geojson + /geo/tariff-countries.json (static map + metadata)
   ├── GET /api/tariff?view=overview&year=...
   │      World Bank WDI via DBnomics (tariff values by year, cached) + UN Comtrade reporter list
   ├── GET /api/tariff?view=country|bilateral|product...
   │      UN Comtrade public preview (trade flows) + World Bank WDI (MFN average)
   ├── GET /api/tariff?view=policy
   │      US Federal Register API (published notices only)
   └── GET /api/tariff?view=agreements
          hand-checked reference list with official source links
```

Every tariff API response is read-only (`writes: 0`). Map interactions never
call `/api/sync/run`. The designed D1 tables for future tariff storage are in
`database/schema.sql` only; the Worker does not create or populate them
specifically to protect the daily write budget.

## Company Universe data flow

```
Company Universe (Section 8)
   ├── GET /api/company?view=search      SEC EDGAR company_tickers_exchange.json (24 h cache) + Yahoo Finance global equity symbol search (6 h cache)
   ├── GET /api/company?view=profile     SEC: submissions + XBRL companyfacts + Yahoo price. Global: Yahoo listing/price + GLEIF legal entity record when the name matches
   ├── GET /api/company?view=ownership   GLEIF LEI match, direct/ultimate parent, direct children (no percentages); accepts cik, symbol or lei
   └── GET /api/company?view=compare     profile columns for 1–3 SEC CIKs
```

Every company API response is read-only (`writes: 0`). No D1 table is created
or written. Comparison slots and watchlists live in browser `localStorage` only.

## IPO Intelligence data flow

```
IPO Intelligence (Section 9, /ipo-intelligence)
   ├── GET /api/ipo-intel?view=radar        Nasdaq calendar window (D1 or live) + NSE issues
   ├── GET /api/ipo-intel?view=search       loaded deals + Company Universe search
   ├── GET /api/ipo-intel?view=profile      deal + SEC EDGAR / Yahoo company + financials + valuation + docs + score
   ├── GET /api/ipo-intel?view=ownership    GLEIF control links (separate light request)
   ├── GET /api/ipo-intel?view=performance  Yahoo daily chart + benchmark (separate light request)
   └── GET /api/ipo-intel?view=ai           retrieval-based answer from the loaded profile
```

Every IPO Intelligence response is read-only (`writes: 0`). No D1 table is
created or written. Personal lists live in browser `localStorage` only. The
profile is split into three requests to stay under the 20-subrequest limit of
the preview Worker.

## Notes on the missing modules

The planned modules D1 storage for markets/economic history, full-text filing
search, corporate events and AI research have no source code yet. The structure
allows them to be added as:

1. New read endpoints in `worker.js` (public, read-only).
2. New tables in `IPO_SCHEMA` (or a separate schema block) using `CREATE TABLE IF NOT EXISTS`.
3. New job entries in `sync/jobs/index.mjs` (each gets its own schedule matrix entry, lock, state and budget).

No tables or data were created speculatively.
