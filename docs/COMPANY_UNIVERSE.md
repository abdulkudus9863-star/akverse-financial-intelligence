# Company Universe (Section 8)

Live company workspace before About, covering US-listed SEC registrants. It is
read-only: every API call returns `writes: 0`, and nothing is stored in D1.

## Sources

| Data | Source | Notes |
| --- | --- | --- |
| Company search list | SEC EDGAR `company_tickers_exchange.json` | Name, ticker, exchange, CIK. Cached 24 h in the Worker cache. |
| Company profile, HQ, SIC, former names | SEC EDGAR `submissions/CIK##########.json` | Read-only public SEC data. |
| Financials and share count | SEC EDGAR XBRL `companyfacts` | Latest annual figures tagged in 10-K, 20-F or 40-F filings (revenue, net income, diluted EPS, assets, liabilities, equity, cash, dividends per share, shares outstanding). |
| Recent filings | SEC EDGAR submissions `filings.recent` | Latest 14 common forms (10-K, 10-Q, 8-K, 20-F, 6-K, 40-F, DEF 14A, S-1, 424B4 and amendments) with direct sec.gov links. |
| Share price | Yahoo Finance chart API | Latest price only. Cached 10 min. Used to calculate market capitalisation, P/E and dividend yield. |
| Ownership and subsidiaries | GLEIF API (`api.gleif.org`) | Legal entity match, ultimate parent, direct parent and direct children (up to 25 shown), with LEI, jurisdiction, status and relationship start date. Cached 12 h; name match cached 7 days. |

## API

All views are public, read-only `GET` requests under `/api/company`.

| View | Request | Returns |
| --- | --- | --- |
| `search` | `/api/company?view=search&q=apple&exchange=Nasdaq` | Matching SEC registrants (up to 20), total count, source and fetch time. `exchange` accepts `NYSE`, `Nasdaq`, `CBOE`, `OTC`, `TXSE`, `Other`, `All exchanges` or empty. |
| `profile` | `/api/company?view=profile&cik=320193` | Company overview, latest annual financials, latest price and derived metrics, recent filings, source links and notes. Missing CIK returns HTTP 200 with `status: "not-found"`. |
| `ownership` | `/api/company?view=ownership&cik=320193` | GLEIF entity, parent links, direct children, totals and matching method. Returns `status: "not-found"` when GLEIF has no similar legal entity. |
| `compare` | `/api/company?view=compare&ciks=320193,789019` | One column per CIK (1–3, unique) with the same financial, market and headquarters fields. |

Invalid parameters return HTTP 400 with `{ status: "error", message }`. Non-GET
methods return HTTP 405. A missing SEC registrant returns `not-found`, not an
invented record.

## Workspace behaviour

- **Company search** queries SEC EDGAR and lists name, ticker, exchange and CIK.
  Each result can open the profile, add to comparison or add to a watchlist.
- **Profile** shows overview, latest annual financials, market snapshot (price,
  market cap, P/E, dividend yield, shares), recent filings and source notes.
- **Relationship graph** draws the selected company with its GLEIF parents and
  up to 8 direct subsidiaries. Layer chips filter ownership and subsidiaries.
  The partnerships layer is empty and says so because GLEIF does not publish
  supply or partnership links.
- **Ownership explorer** shows packed levels: ultimate parent, direct parent,
  selected company and direct subsidiaries. The depth selector shows 1 to 4
  levels. GLEIF does not publish ownership percentages, so no percentage is
  shown, estimated or filtered.
- **Comparison** holds up to three companies by CIK in `localStorage`
  (`akverse-universe-compare-v2`). Values are loaded live from
  `/api/company?view=compare`.
- **Watchlists** stay local in `localStorage` (`akverse-universe-watchlists-v1`).
  Clicking a saved company resolves it in SEC EDGAR and opens its profile.
- **Filings** lists the selected company's recent SEC filings with links.
- **Events** and **AI Research** are still labelled coming soon. No sample data
  is shown for them.

## Honest limits

- Coverage is US-listed SEC registrants. Non-SEC-listed companies are not in
  the search list.
- GLEIF ownership links are control/consolidation relationships. Percentages
  are not published.
- GLEIF matching uses the SEC legal name (and transliterated legal name when
  available). When no entity matches with sufficient similarity, ownership is
  reported as `not-found` instead of guessing.
- Market capitalisation = latest price × latest reported shares outstanding.
  It is an estimate. P/E uses latest annual diluted EPS. Dividend yield uses
  the latest annual dividend per share. All three are labelled as estimates.
- Employees, business descriptions, leadership and compensation are not in
  these SEC data files, so they are not displayed.
- Prices come from Yahoo Finance and may be delayed or unavailable.
- Nothing here is investment advice.

## Tests

`tests/company-universe.test.mjs` mocks SEC EDGAR, GLEIF and Yahoo Finance and
checks search, exchange filtering, profile metrics, missing registrants,
ownership mapping (including a company with parents), comparison validation and
route/method checks. It also checks that the workspace markup calls all four
live API views and keeps the honest status labels.
