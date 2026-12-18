# Company Universe (Section 8)

Live company workspace before About, covering US-listed SEC registrants and
global company listings. It is read-only: every API call returns `writes: 0`,
and nothing is stored in D1.

## Sources

| Data | Source | Notes |
| --- | --- | --- |
| US company search list | SEC EDGAR `company_tickers_exchange.json` | Name, ticker, exchange, CIK. Cached 24 h in the Worker cache. |
| Global company listings | Yahoo Finance symbol search (`/v1/finance/search`) | Non-SEC equity listings by company name or ticker, with symbol, listing exchange and region. ETFs, funds and crypto are excluded. Cached 6 h. |
| SEC company profile, HQ, SIC, former names | SEC EDGAR `submissions/CIK##########.json` | Read-only public SEC data. |
| SEC financials and share count | SEC EDGAR XBRL `companyfacts` | Latest annual figures tagged in 10-K, 20-F or 40-F filings (revenue, gross profit, operating income, net income, diluted EPS, assets, liabilities, equity, cash, free cash flow, dividends per share, shares outstanding). |
| Global annual financials | Yahoo Finance fundamentals timeseries (`ws/fundamentals-timeseries`) | Latest annual reported income statement and balance sheet figures for global listings (revenue, gross profit, operating income, net income, total assets, total liabilities, equity, cash, free cash flow, shares outstanding) in the company's reporting currency. Cached 12 h. Missing fields stay empty. |
| SEC recent filings | SEC EDGAR submissions `filings.recent` | Latest 14 common forms (10-K, 10-Q, 8-K, 20-F, 6-K, 40-F, DEF 14A, S-1, 424B4 and amendments) with direct sec.gov links. |
| Share price (all listings) | Yahoo Finance chart API | Latest price, currency and listing exchange. Cached 10 min. Used for SEC market capitalisation, P/E and dividend yield, and for the global price. |
| Global legal entity profile | GLEIF API (`api.gleif.org`) | Legal name, LEI, jurisdiction, legal form code, entity category, status, registration status, registered-as number, addresses and registry dates. Matched by legal name. Cached 12 h. |
| Ownership and subsidiaries | GLEIF API (`api.gleif.org`) | Legal entity match, ultimate parent, direct parent and direct children (up to 25 shown), with LEI, jurisdiction, status and relationship start date. Cached 12 h; name match cached 7 days. |

## API

All views are public, read-only `GET` requests under `/api/company`.

| View | Request | Returns |
| --- | --- | --- |
| `search` | `/api/company?view=search&q=toyota&exchange=Nasdaq` | Matching SEC registrants plus global listings (up to 20 combined), total count, sources, note and fetch time. `exchange` accepts `NYSE`, `Nasdaq`, `CBOE`, `OTC`, `TXSE`, `Other`, `All exchanges` or empty. The exchange filter applies to SEC rows only; `All exchanges` includes global listings. |
| `profile` | `/api/company?view=profile&cik=320193` or `?symbol=NESN.SW` or `?lei=...` | SEC registrants return overview, latest annual financials, latest price, derived metrics, recent filings and sources. Global listings return the Yahoo Finance listing, price and annual reported financials, derived market values when share count is reported, plus a matched GLEIF legal entity profile. Missing records return HTTP 200 with `status: "not-found"`. |
| `ownership` | `/api/company?view=ownership&cik=320193` or `?symbol=NESN.SW` or `?lei=...` | GLEIF entity, parent links, direct children, totals and matching method. Returns `status: "not-found"` when GLEIF has no similar legal entity. |
| `compare` | `/api/company?view=compare&ciks=320193,789019` | One column per SEC CIK (1–3, unique) with the same financial, market and headquarters fields. Global listings are not included in this table. |

Search items include `kind` (`"sec"` or `"global"`), `cik`, `ticker`, `name`,
`exchange` and `source`; global items also include `symbol`, `exchangeCode`
and `region`, and have an empty `cik`. SEC items include `lei: ""`.

Invalid parameters return HTTP 400 with `{ status: "error", message }`. Non-GET
methods return HTTP 405. A missing SEC registrant or global listing returns
`not-found`, not an invented record.

## Workspace behaviour

- **Company search** queries SEC EDGAR and Yahoo Finance global listings. SEC
  results show name, ticker, exchange and CIK. Global results show name, ticker,
  exchange and a GLOBAL LISTING label. Each SEC result can open the profile, add
  to comparison or add to a watchlist. Global results can open the profile or
  add to a watchlist; they do not offer comparison because SEC XBRL financials
  do not apply to them.
- **SEC profile** shows overview, latest annual financials, market snapshot
  (price, market cap, P/E, dividend yield, shares), recent filings and sources.
- **Global profile** shows the Yahoo Finance listing and latest price, then the
  GLEIF legal entity record when GLEIF has a matching legal name (LEI,
  jurisdiction, legal form code, entity category, status, registration number
  and addresses). When there is no GLEIF match, it says so. Financials show the
  latest annual reported figures from Yahoo Finance fundamentals in the
  reporting currency, including revenue, gross profit, operating income, net
  income, assets, liabilities, equity, cash, free cash flow and shares when
  published. Market capitalisation uses price × reported shares and is labelled
  an estimate. P/E and dividend yield are shown only when the feed publishes
  EPS or dividend per share. Missing fields are marked not reported and are not
  estimated. SEC filings are marked not applicable because the company is not
  an SEC registrant.
- **Relationship graph** draws the selected company with its GLEIF parents and
  up to 8 direct subsidiaries. Layer chips filter ownership and subsidiaries.
  The partnerships layer is empty and says so because GLEIF does not publish
  supply or partnership links.
- **Ownership explorer** shows packed levels: ultimate parent, direct parent,
  selected company and direct subsidiaries. The depth selector shows 1 to 4
  levels. GLEIF does not publish ownership percentages, so no percentage is
  shown, estimated or filtered.
- **Comparison** holds up to three SEC companies by CIK in `localStorage`
  (`akverse-universe-compare-v2`). Values are loaded live from
  `/api/company?view=compare`.
- **Watchlists** stay local in `localStorage` (`akverse-universe-watchlists-v1`).
  Clicking a saved company resolves it in SEC EDGAR and global listings, then
  opens its profile.
- **Filings** lists the selected SEC company's recent SEC filings with links.
  For a non-SEC global company it says that SEC filings do not apply.
- **Events** and **AI Research** are still labelled coming soon. No sample data
  is shown for them.

## Honest limits

- Global search covers listed equities returned by the Yahoo Finance symbol
  search. It does not cover private companies, funds, ETFs or every legal
  entity. SEC EDGAR rows cover US-listed SEC registrants.
- The Exchange filter applies to SEC EDGAR rows only. Global listings appear
  only when Exchange is `All exchanges`.
- GLEIF matching for global companies uses the listing legal name. GLEIF
  publishes some legal names only in local script (for example some Japanese
  and Korean companies), so a GLEIF match is not found for those companies.
  When there is no match, LEI and ownership are reported as unavailable instead
  of guessed.
- GLEIF ownership links are control/consolidation relationships. Percentages
  are not published.
- Global annual figures come from Yahoo Finance fundamentals, not from audited
  filings read by AKVERSE. Coverage varies by company: some listings return
  only part of the income statement or balance sheet. Fields that the feed does
  not publish (often diluted EPS and dividends per share) are marked not
  reported and are not estimated. Check the company's annual report for
  complete audited statements.
- LEI-only profiles (`?view=profile&lei=...`) have no listing ticker, so no
  financials are loaded for them. Search by name or ticker instead.
- SEC filings and the SEC comparison table cover SEC registrants only. They are
  not available for non-SEC global companies.
- SEC financial values are the latest annual figures tagged in SEC XBRL filings
  (10-K, 20-F or 40-F). Market capitalisation = latest price × latest reported
  shares outstanding. P/E uses latest annual diluted EPS. Dividend yield uses
  the latest annual dividend per share. All three are labelled as estimates.
- Employees, business descriptions, leadership and compensation are not in
  these data files, so they are not displayed.
- Prices and listing data come from Yahoo Finance and may be delayed or
  unavailable.
- Nothing here is investment advice.

## Tests

`tests/company-universe.test.mjs` mocks SEC EDGAR, GLEIF and Yahoo Finance and
checks SEC search, exchange filtering, global listing search, global annual financials (including missing fields and market cap), SEC and global profiles, missing records, ownership mapping (including a company with parents
and a global listing with a GLEIF match), comparison validation and
route/method checks. It also checks that the workspace markup calls all four
live API views and keeps the honest status labels.
