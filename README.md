# AKVERSE FINANCIAL INTELLIGENCE

Single source-code repository for the **AKVERSE FINANCIAL INTELLIGENCE** platform by Abdul Kudus.

AKVERSE FINANCIAL INTELLIGENCE is a Vite + TypeScript + three.js frontend served by a single
Cloudflare Worker (`worker.js`) that also provides read-only data APIs and a
D1-backed background sync for IPO intelligence. The same Worker runs on
Freebuff Sites (current live host) and can run on your own Cloudflare account.

## What is in this repository

| Area | Path | Status |
| --- | --- | --- |
| Frontend application (3D Earth, markets, economic intelligence, historical economy, IPO intelligence, news, research) | `src/`, `index.html`, `public/` | Working source |
| AKVERSE TRADING hero redesign — header and navigation, headline, tagline, shortcut links, calls to action, three-monitor headquarters scene (chart, world map, market watchlist, news and calendar), bottom market ticker, and a no-WebGL fallback | `src/hero.ts`, `src/hero.css`, `src/heroMap.ts`, `public/hero/`, `index.html` | Working source, verified on the live site |
| Tariff Intelligence — Section 7: interactive 2D trade map, bilateral flows, product/HS search, policy monitor, trade agreements, tariff impact lab | `src/tariff.ts`, `src/tariff.css`, `src/tariffData.ts`, `/api/tariff` in `worker.js` | Working source, read-only APIs |
| Company Universe — Section 8: company search across SEC EDGAR and global Yahoo Finance listings, SEC profiles and XBRL financials, global price, annual reported financials from Yahoo Finance fundamentals and GLEIF registry profiles, GLEIF ownership and subsidiary links, SEC comparison, recent SEC filings and local watchlists | `src/companyUniverse.ts`, `src/companyUniverse.css`, `/api/company` in `worker.js` | Working source, read-only live APIs |
| IPO Intelligence — Section 9: Market Radar, unified search, 12-part IPO profiles, subscription, fundamentals and valuation, ownership, listing performance, risk and documents, transparent score, retrieval-based AI analyst, Compare Lab and local workspace | `src/ipoIntelligence.ts`, `src/ipoIntelligence.css`, `ipoWorker.js`, `/api/ipo-intel` in `worker.js` | Working source, read-only live APIs |
| Site Worker and public read APIs (`/api/*`) | `worker.js` | Working source, hardened |
| IPO database layer and sync (D1) | `worker.js` (`IPO_*`, `sync*`) | Working source, low-write |
| Background sync runner (independent jobs) | `sync/` | New, tested |
| Database schema reference | `database/schema.sql` | Read-safe, no destructive SQL |
| Tests | `tests/` | Worker, sync, Economic Intelligence, Tariff Intelligence, Company Universe and IPO Intelligence tests |
| GitHub Actions (CI + scheduled sync) | `.github/workflows/` | Configured |
| Documentation | `docs/` | Included |
| Hosting config | `sites.manifest.json` (Freebuff), `wrangler.toml` (Cloudflare) | Included |

Planned modules that have **no source code in this repository yet** (D1 storage
for markets and economic history, full-text filing search, corporate events and
AI research) are listed in [docs/AUDIT.md](docs/AUDIT.md). They are not faked here.

## Quick start

```bash
npm ci
npm run dev        # http://localhost:3000 — Vite dev server with the Worker API mirrored
npm run typecheck  # TypeScript check
npm run build      # typecheck + production build into dist/
npm test           # Worker + sync runner tests (node:test, in-memory SQLite)
```

Node 20 or newer is required. `npm test` uses Node's built-in `node:sqlite`.

## Documentation

- [docs/AUDIT.md](docs/AUDIT.md) — what existed, what was missing, what was found in the write audit
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — modules, directories and data flow
- [docs/ECONOMIC_INTELLIGENCE.md](docs/ECONOMIC_INTELLIGENCE.md) — verified live panel behaviour and known limits
- [docs/TARIFF_INTELLIGENCE.md](docs/TARIFF_INTELLIGENCE.md) — Section 7 route, map, sources, API, limits and zero-write design
- [docs/COMPANY_UNIVERSE.md](docs/COMPANY_UNIVERSE.md) — Section 8 workspace, SEC EDGAR / Yahoo global listings / GLEIF sources, `/api/company` views, limits and tests
- [docs/IPO_INTELLIGENCE.md](docs/IPO_INTELLIGENCE.md) — Section 9 module, `/api/ipo-intel` views, score method, AI analyst, limits and tests
- [docs/SYNC.md](docs/SYNC.md) — independent sync jobs, write budget, dry-run, locks, health
- [docs/API.md](docs/API.md) — public and private endpoints
- [docs/SECURITY.md](docs/SECURITY.md) — credentials, signing, rate limits
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — local, Freebuff Sites, Cloudflare, GitHub Actions

## Production status

The Freebuff-hosted live site (`https://akverse.freebuff.site`) is active.
Company Universe (Section 8) loads live records from SEC EDGAR (search,
profiles, XBRL financials, recent filings, comparison), Yahoo Finance (global
equity listings and prices) and GLEIF (global legal entity records, ownership
and subsidiary links). It was deployed to preview and production on
2026-12-17; all `/api/company` views are read-only (`writes: 0`).
IPO Intelligence (Section 9, `/ipo-intelligence`) and the `/api/ipo-intel`
read-only views (radar, search, profile, ownership, performance, ai) were
deployed on 2026-12-18; all return `writes: 0`.
Tariff Intelligence (Section 7, `/tariff-intelligence`) and the `/api/tariff`
read-only APIs were deployed on 2026-12-16. `/api/health` reports
`lowWrite: true`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for deploy and
verification steps.
