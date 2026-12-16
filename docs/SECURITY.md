# Security

## Secrets

| Secret | Where it lives | Used by |
| --- | --- | --- |
| `SYNC_TOKEN` | Site Worker secret (Freebuff Sites secrets or `wrangler secret put`), GitHub secret `AKVERSE_SYNC_TOKEN`, local `.env` | HMAC signing / token header for `/api/sync/run` |

- `.env.example` contains placeholders only. Real `.env` files are ignored by git.
- No credential is placed in frontend code, URLs, logs or committed files.
- The sync runner never logs tokens; it sends a signature, not the raw token.
- Freebuff dashboard credentials and the D1 binding are host-managed and not stored in this repository.

## Sync endpoint protection

- Public read endpoints (`/api/news`, `/api/market`, `/api/history`, `/api/calendar`, `/api/ipo` reads, `/api/wb`, `/api/health`, `/api/sync/status`) never write.
- Write work is only in `/api/sync/run` (alias `/api/ipo?view=run`), which requires `SYNC_TOKEN`:
  - constant-time comparison for the token header, or
  - HMAC-SHA256 signature over `timestamp\nMETHOD\npath+query` with a 5-minute replay window.
- If `SYNC_TOKEN` is absent on the site, write routes return `503` (locked by default).
- Method check: only `GET` (others `405`). `OPTIONS` returns 204 with same-origin CORS headers.
- Rate limiting: fixed window per IP in Worker memory (30/min sync routes, 240/min read routes).

## Data safety

- No destructive migrations. `database/schema.sql` and `IPO_SCHEMA` use `IF NOT EXISTS` only.
- Legacy indexes are dropped only when they exist, once.
- Writes happen only through `guardDb()` in the sync job, which enforces per-run and daily write budgets.
- No attempt is made to bypass Freebuff hosting limits or the pause.

## Remaining recommendations

- Use a long random `SYNC_TOKEN` (32+ characters).
- Rotate the token by updating the site secret and the GitHub secret together.
- Configure Cloudflare WAF / rate limiting at the edge when deploying independently.
- Restrict push access to `main` (branch protection) so workflow files cannot be changed by non-admins.
