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
| `src/scene.ts`, `src/globe.ts` | 3D studio and 3D Earth rendering |
| `src/global.ts`, `src/globalData.ts` | Global Earth mode, markets, sessions, centres, news, calendar wiring |
| `src/historical.ts`, `src/historicalData.ts` | Historical Economic Earth |
| `src/ipo.ts`, `src/ipo.css` | Global IPO Intelligence |
| `src/ecoIntel.ts`, `src/eco.css` | Global Economic Intelligence panel: TradingView calendar, actuals, countdowns, 11 zones, 60-second refresh (shared by live and historical modes). See `docs/ECONOMIC_INTELLIGENCE.md` for known limits |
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

## Notes on the missing modules

The planned modules "Corporate and company intelligence" and D1 storage for
markets/economic history have no source code yet. The structure allows them to
be added as:

1. New read endpoints in `worker.js` (public, read-only).
2. New tables in `IPO_SCHEMA` (or a separate schema block) using `CREATE TABLE IF NOT EXISTS`.
3. New job entries in `sync/jobs/index.mjs` (each gets its own schedule matrix entry, lock, state and budget).

No tables or data were created speculatively.
