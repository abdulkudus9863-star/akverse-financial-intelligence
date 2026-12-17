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
| Site Worker and public read APIs (`/api/*`) | `worker.js` | Working source, hardened |
| IPO database layer and sync (D1) | `worker.js` (`IPO_*`, `sync*`) | Working source, low-write |
| Background sync runner (independent jobs) | `sync/` | New, tested |
| Database schema reference | `database/schema.sql` | Read-safe, no destructive SQL |
| Tests | `tests/` | Worker, sync, Economic Intelligence and Tariff Intelligence tests |
| GitHub Actions (CI + scheduled sync) | `.github/workflows/` | Configured |
| Documentation | `docs/` | Included |
| Hosting config | `sites.manifest.json` (Freebuff), `wrangler.toml` (Cloudflare) | Included |

Planned modules that have **no source code in this repository yet** (corporate
and company intelligence, D1 storage for markets and economic history) are
listed in [docs/AUDIT.md](docs/AUDIT.md). They are not faked here.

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
- [docs/SYNC.md](docs/SYNC.md) — independent sync jobs, write budget, dry-run, locks, health
- [docs/API.md](docs/API.md) — public and private endpoints
- [docs/SECURITY.md](docs/SECURITY.md) — credentials, signing, rate limits
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — local, Freebuff Sites, Cloudflare, GitHub Actions

## Production status

The Freebuff-hosted live site (`https://akverse-trading-1lvlu5.freebuff.site`) is
active. Tariff Intelligence (Section 7, `/tariff-intelligence`) and the
`/api/tariff` read-only APIs were deployed to preview and production on
2026-12-16. `/api/health` reports `lowWrite: true`, and Tariff API calls report
`writes: 0`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for deploy and
verification steps.
