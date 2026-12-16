# Data synchronization

## Jobs

Defined in `sync/jobs/index.mjs`:

| Job | Module | What it does | Writes to D1 |
| --- | --- | --- | --- |
| `ipo-calendar` | IPO | Nasdaq IPO calendar: current month, previous month, max one older backfill month per hour | Yes |
| `ipo-india` | IPO | NSE current and forthcoming issues | Yes |
| `ipo-news` | IPO | SEC/Nasdaq official feeds first, media feeds second | Yes |
| `economic-calendar` | Economic | Refreshes edge cache for `/api/calendar`; skips when content hash is unchanged | No |
| `markets` | Markets | Refreshes edge cache for a fixed symbol list | No |
| `news` | News | Refreshes edge cache for RSS feeds; skips when content hash is unchanged | No |

Each job runs alone in the GitHub Actions matrix with its own concurrency
group (`akverse-sync-<job>`) and its own state cache, so two jobs never overlap
and the same job never runs twice at once. The Worker adds its own lease row as
a second guard.

## Write protection (site Worker)

- **Single write path**: only `runSyncRequest()` writes to D1. Public page
  requests read stored data or fall back to edge-cached live data. They never
  write.
- **Per-run limit**: `SYNC_MAX_WRITES_PER_RUN` (default 300). When reached, the
  job stops with `stopped by write budget` and the rest waits for the next run.
- **Daily budget**: `SYNC_DAILY_WRITE_BUDGET` (default 8000, below the Freebuff
  free limit of 20000 rows/day). Usage is stored in `ipo_sync_state` under
  `budget:YYYY-MM-DD`. When the budget is used up, sync returns
  `status: "budget-exhausted"` and writes nothing.
- **Diff-only writes**: `dbSyncDeals()` and `syncNewsToDb()` compare incoming
  records with stored rows and write only new or changed rows. Removed deals
  are deleted only when they disappear from their month/bucket.
- **Deduplication**: `dedupeDeals()` keeps one row per `status|id` before the diff.
  News is keyed by normalised headline.
- **State writes**: skipped when the JSON value did not change.
- **Schema**: checked with a read-only query; DDL runs only when tables or
  indexes are missing.
- **Backoff**: failures set `fail:<source>`; retries wait `IPO_RETRY_BACKOFF`
  (2 minutes) and the runner adds exponential failure backoff up to 60 minutes.
- **Overlap guard**: atomic lease on `ipo_sync_state` key `lock:<stage>`
  (4-minute lease). A second request gets `status: "busy"` with zero writes.

## Dry run

`GET /api/sync/run?stage=<stage>&dryRun=1` (authenticated) fetches upstream,
computes the changes and sets the changes it would make, but **executes no
writes**. Response includes `estimatedWrites` and a list of statements. The
runner flag `--dry-run` (or the workflow input) uses this route.

```bash
npm run sync:dry        # all jobs, dry-run
npm run sync:status     # site status + local state, read-only
node sync/run.mjs --job ipo-calendar --dry-run
```

## Runner state, logs and health

`sync/run.mjs` keeps JSON state (`SYNC_STATE_FILE`, default `sync/state/sync-state.json`):

```json
{
  "budget": { "day": "2026-12-16", "writes": 12, "limit": 6000, "remaining": 5988 },
  "jobs": {
    "ipo-calendar": {
      "lastSuccessAt": "...", "lastAttemptAt": "...", "lastStatus": "ok",
      "lastHash": "...", "lastWrites": 32, "consecutiveFailures": 0, "lastError": null
    }
  }
}
```

- JSON-line log: `.sync-out/sync.log` (stdout and uploaded artifact).
- Health report: `.sync-out/health.json` (`SYNC_REPORT_FILE`), uploaded as the
  `sync-health-<job>` artifact for 14 days.
- GitHub summary table is written to `GITHUB_STEP_SUMMARY`.
- If the site returns 429 (paused) or `lowWrite` is not true, the job reports
  `skipped` and exits 0 — no writes and no noisy failures.
- Exit code is 1 only for real failures (bad credentials, upstream failure).

## Health endpoints

- `GET /api/health` (public, read-only): database attached, write budget,
  last successful sync per source, last run.
- `GET /api/sync/status` (public, read-only): same plus stored months, row
  counts and recent sync logs.

## Known limits

- GitHub's `schedule` trigger for this repository had produced zero runs as of
  2026-12-16. The workflow file is valid and manual dispatch works. If scheduled
  runs still do not start, add an external pinger that calls the workflow
  dispatch API or a self-hosted cron running `node sync/run.mjs --all`.
- Cache-warm jobs (economic calendar, markets, news) do not persist history in
  D1; there is no table for them yet.
