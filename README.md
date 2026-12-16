# AKVERSE GLOBAL — Unified Repository

Single source-code repository for the **AKVERSE GLOBAL** platform by Abdul Kudus.

AKVERSE GLOBAL is a Vite + TypeScript + three.js frontend served by a single
Cloudflare Worker (`worker.js`) that also provides read-only data APIs and a
D1-backed background sync for IPO intelligence. The same Worker runs on
Freebuff Sites (current live host) and can run on your own Cloudflare account.

## What is in this repository

| Area | Path | Status |
| --- | --- | --- |
| Frontend application (3D Earth, markets, economic intelligence, historical economy, IPO intelligence, news, research) | `src/`, `index.html`, `public/` | Working source |
| Site Worker and public read APIs (`/api/*`) | `worker.js` | Working source, hardened |
| IPO database layer and sync (D1) | `worker.js` (`IPO_*`, `sync*`) | Working source, low-write |
| Background sync runner (independent jobs) | `sync/` | New, tested |
| Database schema reference | `database/schema.sql` | Read-safe, no destructive SQL |
| Tests | `tests/` | Worker, sync and Economic Intelligence tests |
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
- [docs/SYNC.md](docs/SYNC.md) — independent sync jobs, write budget, dry-run, locks, health
- [docs/API.md](docs/API.md) — public and private endpoints
- [docs/SECURITY.md](docs/SECURITY.md) — credentials, signing, rate limits
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — local, Freebuff Sites, Cloudflare, GitHub Actions

## Production status

The Freebuff-hosted live site (`https://akverse-trading-1lvlu5.freebuff.site`) is
paused by the host for reaching the free daily database row-write limit. This
repository keeps the existing production URL and data untouched. See
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the safe deploy steps once the
host clears the pause.
