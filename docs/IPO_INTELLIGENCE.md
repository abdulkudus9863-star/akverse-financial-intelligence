# AKVERSE IPO Intelligence (Section 09)

Route: `/ipo-intelligence` · Section id `ipo-intelligence` · API: `/api/ipo-intel` (read-only, `writes: 0`)

A single IPO research module inside the existing platform. It sits after
Company Universe (08) and before About (10). Existing sections, the Global IPO
Tracker (`src/ipo.ts`, `/api/ipo`) and the D1 sync jobs are unchanged.

## Internal areas (tabs)

| Tab | What it does | Data |
| --- | --- | --- |
| Market Radar | Upcoming, open, closing soon, recently closed, recently listed, listed, filed and withdrawn IPOs. Filters: status, board (Mainboard / SME), exchange, date range, issue size, sort, text. Paged 20 per page. | Nasdaq IPO calendar (stored months or live fallback) + NSE India issues |
| Search | One search over IPO names, tickers, exchanges, issue types and related Company Universe companies. | Loaded calendar window + NSE + Company Universe search |
| Profile | 12-part research profile: overview, issue details, company profile, financials, valuation, subscription, institutions, ownership, risk, documents, listing performance, AI. | `/api/ipo-intel?view=profile&id=` |
| Subscription | NSE category-wise bid details (QIB, NII, Retail, Employee, Shareholder when published) with shares offered, shares bid and times subscribed; NSE + BSE consolidated categories; daily demand table and chart from stored daily snapshots. | `/api/ipo-intel?view=subscription&id=` + NSE `ipo-detail` + D1 `ipo_subscription_daily` |
| Fundamentals | Annual revenue, gross profit, operating income, net income, EPS, assets, liabilities, equity, cash, free cash flow, shares, multi-year history, valuation (P/E, P/B, EV, EV/Sales at issue price). | SEC EDGAR XBRL (US) or Yahoo Finance annual fundamentals (global) |
| Ownership | GLEIF legal entity, parent links and direct subsidiaries. Promoter/public/anchor/lock-in data is not in the feeds and is labelled unavailable. | `/api/ipo-intel?view=ownership&id=` |
| Performance | Issue price, first daily close, listing gain/loss, current price, return since issue, benchmark (S&P 500 / NIFTY 50), daily close chart. Delayed daily data. | `/api/ipo-intel?view=performance&id=` |
| Risk & Docs | Calculated risk indicators from loaded figures; risk-category checklist marked "Not extracted"; official document links (SEC EDGAR full-text search + filings for US; NSE/BSE/SEBI portals for India). | Profile |
| Score | 8-component transparent score. Only components with data are scored; missing ones stay unscored. | Profile |
| AI Analyst | Retrieval-based answers from the loaded profile with facts, calculations, assumptions, missing data and citations. No generative model is connected. | `/api/ipo-intel?view=ai&id=&q=` |
| Compare | Up to 4 IPOs side by side: issue size, price band, revenue, profit, margin, liabilities, equity, P/E, P/B, subscription, risk indicators, listing return, score. | Profile + performance views |
| Workspace | Watchlist, notes, custom tags, compare slots, document bookmarks, research history, local reminders. Saved in browser `localStorage` only. | Local device |

## Data sources and status labels

| Source | Used for | Status |
| --- | --- | --- |
| Nasdaq IPO calendar (existing `ipoCalendar`) | US deals, dates, price band, shares, offer value | delayed snapshot or historical record |
| NSE India issues (existing `ipoIndia`) | Open/forthcoming Indian issues, total subscription, issue type | delayed snapshot |
| NSE India issue information (`/api/ipo-detail?symbol=`) | Category-wise bid details (NSE) and consolidated NSE + BSE categories for Indian IPOs | delayed snapshot |
| D1 `ipo_subscription_daily` (written by the `india` sync job) | One category-wise snapshot per open Indian IPO per day (India time) for daily demand | stored snapshot |
| SEC EDGAR submissions + XBRL company facts | US company profile, annual financials, filings | connected |
| SEC EDGAR full-text search (`efts.sec.gov`) | S-1/F-1/424B/10-K document links | connected |
| Yahoo Finance chart + fundamentals timeseries | Global company profile, annual financials, listing prices, benchmark | delayed / connected |
| GLEIF | Legal entity, parent and subsidiary control links (no percentages) | connected |

Not available from the connected feeds (shown as unavailable, never invented):
SME board data, industry labels, lot size, registrar, anchor investors,
promoter/public shareholding, pre-IPO investors, lock-in periods,
fresh-issue vs OFS split amounts, peer multiples, EBITDA, DRHP/RHP risk-text
extraction, sector/board performance aggregates, historical score comparisons.

### Subscription data

- Category-wise: NSE `ipo-detail?symbol=` returns `bidDetails` (NSE only) and
  `activeCat` (NSE + BSE consolidated). The API reads the main rows only:
  Qualified Institutional Buyers (QIB), Non Institutional Investors (NII),
  Retail Individual Investors (Retail), Employees and Shareholders when the
  issue publishes them, plus Total. Sub-category rows are not shown.
- Day-wise: NSE does not publish a day-wise history API. The `india` sync job
  records one snapshot per open Indian IPO per day (India time) in D1 table
  `ipo_subscription_daily`, and the Subscription tab shows those stored days.
  Days before the first stored snapshot are not shown or estimated. The table
  is created by the sync job, not by page requests.
- US listings: the Nasdaq calendar does not publish subscription demand, so
  the Subscription tab stays unavailable for US IPOs.

## Subrequest budget

The preview Worker allows 20 outbound subrequests per invocation. The profile
is therefore split into light requests: `profile` (core), `subscription`
(fresh NSE category-wise snapshot, 3-minute cache), `ownership` (GLEIF) and
`performance` (prices + benchmark). The frontend loads subscription, ownership
and performance when their tabs open (and performance for Compare columns).
`findDeal` only queries the NSE feed for `in-` ids and only the 5-month
calendar window for US ids. The `india` sync job boots one NSE cookie and
fetches `ipo-detail` for at most 8 open issues per run.

## Score method

Components: financial strength, business quality, revenue and profit growth,
valuation, debt and cash-flow position, industry position, corporate
governance, risk exposure. Each scored component is 0–100 from fixed rules on
loaded figures (evidence is listed in the UI). Industry position and corporate
governance are never scored (no data). Overall = equal-weight average of scored
components; completeness = scored / 8. The score is not a prediction of
listing gains or returns.

## AI analyst

Deterministic retrieval: intent matching on the question, answers built only
from the loaded profile, with citations (source name, URL, as-of), facts,
calculations, assumptions, missing data and a disclaimer. `mode:
"retrieval-based"`, `modeLabel: "Retrieval-based analyst · no generative model
connected"`. It never invents figures, investors or subscription numbers and
never guarantees returns.

## Privacy

The platform has no sign-in. Watchlists, notes, tags, bookmarks, history,
compare slots and reminders are stored in this browser only and are not sent
to the server. Reminders are checked only while the module is open.

## Tests

`tests/ipo-intelligence.test.mjs` mocks Nasdaq, NSE, SEC, EDGAR FTS, Yahoo and
GLEIF and covers radar filters, search, US profile with financials/valuation/
score, ownership, performance, India profile, AI answers and validation.
