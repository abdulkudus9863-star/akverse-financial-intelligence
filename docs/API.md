# API reference

All endpoints are same-origin `GET` unless noted. Errors return JSON
`{ "status": "error", "message": "..." }` with a 4xx/5xx status. Responses carry
their source and fetch time; failed upstream calls return `unavailable` and
never invented values. Rate limit: 240 requests/minute per IP on read routes,
30/minute on sync routes (in-memory per Worker isolate).

## Public read-only endpoints

| Endpoint | Module | Notes |
| --- | --- | --- |
| `GET /api/news` | News | RSS feeds; `refresh=1` refreshes edge cache |
| `GET /api/market?symbols=A,B` | Markets | Whitelisted symbols, max 12; edge cache 2 min |
| `GET /api/history?symbol=&range=&interval=` | Markets | Yahoo daily/interval history; whitelisted symbols |
| `GET /api/calendar` | Economic Intelligence | TradingView calendar, ForexFactory fallback; cache 2 min |
| `GET /api/ipo?view=calendar&month=YYYY-MM` | IPO | Stored month or edge-cached live copy; never writes |
| `GET /api/ipo?view=india` | IPO | Stored India issues or edge-cached live copy; never writes |
| `GET /api/ipo?view=overview` | IPO | Year-to-date summary from stored/cached months |
| `GET /api/ipo?view=news` | IPO | Stored IPO headlines or edge-cached live copy; never writes |
| `GET /api/ipo?view=px&symbol=&from=` | IPO | Historical price for an IPO symbol |
| `GET /api/ipo?view=sec&ticker=` | IPO | SEC filings for a ticker |
| `GET /api/ipo?view=sync` | Operations | Alias of `/api/sync/status` |
| `GET /api/sync/status` | Operations | Stored months, row counts, budget, last success, recent logs |
| `GET /api/health` | Operations | Database, budget, last success per source, last run |
| `GET /api/wb?meta=countries` / `?country=ISO3&bundle=1` / `?indicator=&year=&map=1` | Historical Economy | World Bank data; cache only |
| `GET /api/tariff?view=overview&year=YYYY` | Tariff Intelligence | Country metadata, exact-year MFN tariff map, sources/agreements; cache 12 h; `writes: 0` |
| `GET /api/tariff?view=country&iso=ISO3&year=YYYY` | Tariff Intelligence | UN Comtrade reporter totals/top partners + World Bank MFN average; cache 12 h; `writes: 0` |
| `GET /api/tariff?view=bilateral&a=ISO3&b=ISO3&year=YYYY` | Tariff Intelligence | Four reporter flows shown separately, balance, tariff profiles, shared agreements; `writes: 0` |
| `GET /api/tariff?view=product&importer=ISO3&origin=ISO3&hs=NNNNNN&year=YYYY` | Tariff Intelligence | Product import flow + importer country-level MFN average; product-specific/preferential rates unavailable; `writes: 0` |
| `GET /api/tariff?view=policy` | Tariff Intelligence | Up to 20 published US Federal Register notices matching `tariff`; not proof a measure is in force; `writes: 0` |
| `GET /api/tariff?view=agreements` | Tariff Intelligence | Reference list of 9 trade agreements with official source links; `writes: 0` |
| `GET /api/company?view=search&q=&exchange=` | Company Universe | SEC EDGAR US-listed registrant search plus Yahoo Finance global equity listings (up to 20 rows); exchange filter applies to SEC rows only; SEC list cached 24 h, global search 6 h; `writes: 0` |
| `GET /api/company?view=profile&cik=` | Company Universe | SEC submissions + latest annual XBRL financials + latest Yahoo price + recent filings; cache 6 h for profile, 12 h for facts; `writes: 0` |
| `GET /api/company?view=profile&symbol=` | Company Universe | Global listing (Yahoo Finance price and listing data), latest annual reported financials from Yahoo Finance fundamentals (missing fields stay null), derived market values when shares are reported, + GLEIF legal entity profile when the legal name matches; no SEC filings for non-SEC companies; cache 30 min for profile, 12 h for fundamentals; `writes: 0` |
| `GET /api/company?view=profile&lei=` | Company Universe | GLEIF legal entity registry profile only (no price, financials or filings); `writes: 0` |
| `GET /api/company?view=ownership&cik=` | Company Universe | GLEIF entity match, parent links and direct subsidiaries (no ownership percentages); cache 12 h; `writes: 0` |
| `GET /api/company?view=ownership&symbol=` | Company Universe | GLEIF match by the global listing's legal name, then parent links and direct subsidiaries; `writes: 0` |
| `GET /api/company?view=ownership&lei=` | Company Universe | GLEIF parent links and direct subsidiaries for a known LEI; `writes: 0` |
| `GET /api/company?view=compare&ciks=A,B,C` | Company Universe | 1–3 unique CIKs; profile columns with latest annual financials and derived market values; `writes: 0` |
| `GET /api/ipo-intel?view=radar` | IPO Intelligence | IPO discovery list from Nasdaq calendar window + NSE issues; filters `q`, `status`, `market`, `exchange`, `from`, `to`, `minSize`, `maxSize`, `sort`, `page`, `pageSize`; `writes: 0` |
| `GET /api/ipo-intel?view=search&q=` | IPO Intelligence | IPO matches + related Company Universe companies; industry/investor search listed as not covered; `writes: 0` |
| `GET /api/ipo-intel?view=profile&id=` | IPO Intelligence | Core profile: deal, issue, company, financials, valuation, subscription, documents, risk indicators, score. Ownership and performance are deferred to their own views; `writes: 0` |
| `GET /api/ipo-intel?view=subscription&id=` | IPO Intelligence | Fresh NSE category-wise subscription (QIB, NII, Retail, Employee, Shareholder), NSE + BSE consolidated categories, and stored daily snapshots from D1 `ipo_subscription_daily`; `writes: 0` |
| `GET /api/ipo-intel?view=ownership&id=` | IPO Intelligence | GLEIF entity, parent links and direct subsidiaries (no percentages); shareholding pattern labelled unavailable; `writes: 0` |
| `GET /api/ipo-intel?view=performance&id=` | IPO Intelligence | Delayed daily prices since listing with daily high/low, issue price (official band midpoint), listing gain/loss (absolute and %), current price, return since issue, benchmark comparison with rebased benchmark series, price-kind labels; `writes: 0` |
| `GET /api/ipo-intel?view=lifecycle&id=` | IPO Intelligence | 12 IPO lifecycle milestones (name, actual/scheduled date, status completed/upcoming/delayed/cancelled/unavailable, description, official source, last updated), progress indicator with current verified stage, sources and notes; `writes: 0` |
| `GET /api/ipo-intel?view=calendar&month=YYYY-MM` | IPO Intelligence | Milestone calendar events in the loaded window for one month (or `from=YYYY-MM-DD&to=YYYY-MM-DD` for a week/range): opening, closing, filing, listing (actual or expected), withdrawn; counts, sources, unavailable-types list; `writes: 0` |
| `GET /api/ipo-intel?view=ai&id=&q=` | IPO Intelligence | Retrieval-based analyst answer from the loaded profile with facts, calculations, assumptions, missing data and citations; `mode: "retrieval-based"`; `writes: 0` |
| `GET /api/capital?view=overview&year=YYYY` | Capital Flow Universe | Country-level World Bank WDI series (FDI, portfolio equity, reserves, GDP), latest/default year, sources, methodology, limits; cache 12 h; `writes: 0` |
| `GET /api/capital?view=country&iso=ISO3&year=YYYY` | Capital Flow Universe | WDI series + IMF PIP outward/inward portfolio partners (total/equity/debt) + IMF DIP inward/outward partners; cache 12 h; `writes: 0` |
| `GET /api/capital?view=bilateral&a=ISO3&b=ISO3&year=YYYY` | Capital Flow Universe | Both-direction portfolio and direct positions, equity/debt split, trend, net position (not a net flow); `writes: 0` |
| `GET /api/capital?view=commodities&iso=ISO3&year=YYYY` | Capital Flow Universe | Physical commodity trade by HS group from UN Comtrade; labelled not a financial flow; `writes: 0` |
| `GET /api/capital?view=insights&year=YYYY` | Capital Flow Universe | Computed descriptive insights with magnitude, period, comparison, source, confidence, limits; `writes: 0` |
| `GET /api/capital?view=ai&q=&iso=&year=` | Capital Flow Universe | Retrieval-based answer from loaded WDI/IMF data with facts, calculations, missing data, sources, limits; `mode: "retrieval-based"`; `writes: 0` |

Input validation: month must be `YYYY-MM` in 1980–2035; symbols and tickers are
whitelisted or checked with a strict pattern; stage must be `calendar`, `india`,
`news` or `all`; unsupported indicators or years return 400. Tariff `iso`,
`a` and `b` must be 3-letter codes, `hs` must be 4–8 digits, and tariff years
are clamped to 2015–2024. See `docs/TARIFF_INTELLIGENCE.md` for sources and
known limits. Company `cik` (and each entry of `ciks`) must be numeric up to 10
digits; `compare` accepts 1–3 unique CIKs; an unknown SEC registrant or missing
GLEIF match returns `status: "not-found"` without invented data. See
`docs/COMPANY_UNIVERSE.md` for sources and known limits. IPO Intelligence `id`
must match `[A-Za-z0-9_.-]{2,120}`; `q` is required for `search` and `ai`;
unknown views or missing ids return 400. See `docs/IPO_INTELLIGENCE.md`.

## Private write endpoints (require `SYNC_TOKEN`)

| Endpoint | Notes |
| --- | --- |
| `GET /api/sync/run?stage=calendar\|india\|news\|all[&dryRun=1]` | Runs due work for the stage |
| `GET /api/ipo?view=run&stage=...` | Same as above, kept for compatibility with the old workflow |

Authentication (either one):

- Header `x-akverse-token: <SYNC_TOKEN>` (or `Authorization: Bearer <SYNC_TOKEN>`)
- Signed request:
  - `x-akverse-timestamp: <unix ms>` (must be within 5 minutes of server time)
  - `x-akverse-signature: hex(HMAC-SHA256(SYNC_TOKEN, "<timestamp>\n<METHOD>\n<pathname><search>"))`

Status codes: `401` missing/invalid credentials, `503` `SYNC_TOKEN` not set on
the site, `429` rate limit, `400` bad parameters.

Response fields for `run`:

```json
{
  "status": "connected | busy | budget-exhausted | no-database",
  "stage": "calendar",
  "dryRun": false,
  "summary": ["calendar 2026-12: 12 deals, 3 changed"],
  "writes": 42,
  "budget": { "day": "2026-12-16", "limit": 8000, "used": 120, "remaining": 7880 },
  "at": "2026-12-16T01:40:00.000Z"
}
```

With `dryRun=1`: `writes: 0`, `estimatedWrites`, `statements` (no data changes).

`GET /api/sync/status` includes `lowWrite: true` when the low-write Worker is
live; the sync runner uses this flag before starting write jobs.
