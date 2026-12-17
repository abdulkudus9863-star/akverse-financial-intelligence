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

## Rollback

- Freebuff: redeploy the previous commit's `worker.js` + `dist/`.
- Data: no destructive change was made; all new state lives in the existing
  `ipo_sync_state` table under new keys (`budget:*`, `lock:*`).
