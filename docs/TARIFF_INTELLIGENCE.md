# Tariff Intelligence

Tariff Intelligence is independent **Section 7** of AKVERSE FINANCIAL INTELLIGENCE. It sits
immediately after **Section 6: AKVERSE FINANCIAL INTELLIGENCE** and before **Section 8: About**.
Its route is `/tariff-intelligence` (the in-page anchor is
`#tariff-intelligence`).

Tagline: **Explore the Connections Behind Global Trade.**

## What was built

- A map-first, full-screen 2D world map. The map is the primary interface, not
  a dashboard of cards.
- Interactive vector country boundaries. Countries are real SVG paths, not a
  screenshot. Hover, click, pan, wheel zoom, pinch zoom, zoom buttons, reset,
  labels and country search work.
- Compact floating controls: modes A–F, year selector, tariff indicator,
  global search, collapsible filters (region, trade partner, minimum trade
  value, labels, reset).
- Directional trade routes from real UN Comtrade observations:
  - exports are green and point from the selected country to the destination;
  - imports are silver and point from the origin into the selected country;
  - line width follows the real observed trade value;
  - hovering shows a concise summary; clicking opens bilateral detail.
- Right-side country panel on desktop, bottom sheet on mobile.
- Bilateral analysis with each reporter's exports and imports shown separately,
  a trade balance with its reporting country, reconciliation notes, tariff
  profiles and shared agreements.
- Product / HS explorer, policy monitor, agreements drawer, sources drawer and
  Tariff Impact Lab in compact overlay drawers so the map stays visible.
- Historical year selector (2015–2024). Missing values are never back-filled.
- Last-known-valid cache in `localStorage` with a visible stale-data warning
  when a refresh fails.

## Navigation position

| Section | Index | ID / route |
| --- | --- | --- |
| AKVERSE FINANCIAL INTELLIGENCE | 06 | `#global` |
| TARIFF INTELLIGENCE | 07 | `/tariff-intelligence`, `#tariff-intelligence` |
| About | 08 | `#about` |

All sections before Global keep their original order and numbers. About moves
from 07 to 08 so Tariff Intelligence can be Section 7.

## Map technology and geography

- No new mapping dependency was added. The map is a custom SVG renderer over
  the existing `public/geo/countries-50m.geojson` file.
- Dataset: **Natural Earth 1:50m Admin 0 countries** (public domain), 238
  boundary features.
- Country metadata: `public/geo/tariff-countries.json` combines Natural Earth
  labels, World Bank country metadata (ISO-2, ISO-3, region, income) and the
  UN Comtrade current reporter list.
- 238 map features are clickable. 235 have country metadata. 213 have a
  current UN Comtrade reporter code and can load trade flows. Economies without
  a current reporter code show an unavailable trade state.

## Data sources integrated

| Source | Use in this build | Access |
| --- | --- | --- |
| World Bank WDI via DBnomics mirror | Simple average applied MFN tariff, all products (`TM.TAX.MRCH.WM.AR.ZS`), plus goods & services exports/imports fallback (`NE.EXP.GNFS.CD`, `NE.IMP.GNFS.CD`). WDI tariff statistics originate from WITS / UNCTAD TRAINS. | Keyless JSON API; live server call with 12-hour edge cache. A static snapshot (`public/data/tariff-reference.json`, retrieved 2026-12-16) is used only if the live call fails. |
| UN Comtrade public preview API | Total goods exports/imports by reporter and partner; top partners; bilateral flows; product-level import flow by HS code. | Keyless preview endpoint, live on demand, 6-hour cache. It can rate-limit. |
| US Federal Register API | Published US federal trade/tariff notices for the Policy Monitor. | Keyless JSON API, 30-minute cache. |
| Natural Earth | Country boundaries. | Bundled GeoJSON. |
| Official agreement pages | Hand-checked trade agreement reference list. | Links only. |

Starting points that were inspected or referenced but **not connected by API**:
WTO Tariff & Trade Data (`https://ttd.wto.org/`), World Bank WITS
(`https://wits.worldbank.org/`), UNCTAD TRAINS
(`https://unctad.org/topic/trade-analysis/non-tariff-measures`), and national
tariff schedules.

## API

All routes are public, read-only GETs under `/api/tariff`. They never call the
sync write route and never write to D1.

| View | Example | Returns |
| --- | --- | --- |
| `overview` | `/api/tariff?view=overview&year=2021` | Country metadata, tariff values for that exact year, latest tariff by country, sources, agreements |
| `country` | `/api/tariff?view=country&iso=IND&year=2021` | Reporter trade totals, top 15 export/import partners, balance, tariff at or before the year, agreements, limitations |
| `bilateral` | `/api/tariff?view=bilateral&a=IND&b=USA&year=2021` | Four reporter flows, balance from A's view, tariff profiles, shared agreements, reconciliation notes |
| `product` | `/api/tariff?view=product&importer=USA&origin=IND&hs=851713&year=2022` | HS6 product import flow and the importer's country-level MFN average; product-specific/preferential rates marked unavailable |
| `policy` | `/api/tariff?view=policy` | Up to 20 latest US Federal Register notices matching "tariff" |
| `agreements` | `/api/tariff?view=agreements` | Agreement reference list |

Bad input returns HTTP 400. Non-GET returns 405 (existing Worker rule).

## Honest limits

- **Product-specific tariff lines are not connected.** The product explorer
  shows the importer's country-level simple average applied MFN tariff and
  clearly states that it is not the legal rate for the chosen HS code.
  Preferential, additional, specific and compound duties are shown as
  unavailable/not assumed, with official starting links.
- **Trade-weighted, agricultural and non-agricultural tariff indicators are
  unavailable** in this keyless build. They are selectable but show an honest
  unavailable message. They are never estimated or mixed with the MFN average.
- **Policy coverage is US federal notices only.** Each entry is a published
  notice, not proof that a measure is in force. Affected country, partner,
  product and effective date are not parsed from the feed and are marked as
  requiring verification in the official notice.
- **Bilateral reporter figures differ.** Imports are CIF and exports FOB; timing,
  transshipment and revisions also differ. The app shows each figure with its
  reporter and never averages or silently combines them.
- **HS codes change over time.** For example, HS 851713 (smartphones) exists in
  HS 2022 and later; 2021 uses the earlier 851712 code. The product explorer
  defaults to 2022+ when the selected map year is earlier, and reports when no
  flow exists for a query.
- **UN Comtrade preview rate limits** can delay or fail a live request. Cached
  data is kept and marked stale; failures never produce invented values.
- **Agreements are a reference list**, not a legal schedule. Participation does
  not mean a preferential rate applies to a specific product.
- **Policy/Monitor and trade data are not stored in D1** in this build. The
  designed D1 tables are in `database/schema.sql` as a reference only; the
  Worker does not auto-create or populate them, so map interactions add zero
  database writes.

## Database write budget

- Every `/api/tariff` response reports `writes: 0`.
- The frontend never calls `/api/sync/run`.
- Map selection, mode changes, year changes, search and drawer use only
  in-memory/localStorage caches and read-only GETs.
- Tests verify zero writes for overview, country, bilateral, product and policy.

## Verification in this change

- Browser checks before deployment on the Vite dev server: route `/tariff-intelligence` opens
  at Section 7; 238 SVG countries render; India profile shows UN Comtrade
  exports/imports and 30 routes; US profile shows 30 routes; USA↔Canada
  bilateral view shows four reporter flows; product search returns real
  US imports of smartphones (HS 851713, 2022); policy drawer shows 20 Federal
  Register notices; agreements drawer shows 9 agreements; impact lab returns
  the expected duty scenario.
- Mobile-width browser check: map, controls, and bottom sheet are present;
  the sheet opens when a country is selected.
- Automated checks: `npm run typecheck`, `npm test` (47 tests), and
  `npm run build` pass.
- Existing sections remain in order: Home, Journey, Strategy, Indicators,
  Market, Journal, AKVERSE FINANCIAL INTELLIGENCE, Tariff Intelligence, About.
- Console check showed no Tariff Intelligence errors. Existing Binance
  CORS/451 errors from the market data provider still appear and are unrelated.

## Deployment status

Deployed to Freebuff Sites preview and production on 2026-12-16. Production URL:
`https://akverse-trading-1lvlu5.freebuff.site/tariff-intelligence`.

Live checks after deploy:

- `/tariff-intelligence` returns the app shell and renders Section 7 in the
  browser after the section order check (06 Global, 07 Tariff Intelligence,
  08 About), with 238 map countries, India selected and 30 trade routes.
- `/api/tariff` overview, country, bilateral, product, policy and agreements
  all return HTTP 200 with live data and `writes: 0`.
- `POST /api/tariff` returns HTTP 405. `/api/health` reports `lowWrite: true`.
- `/geo/tariff-countries.json` and `/data/tariff-reference.json` return HTTP 200.

Not pushed to GitHub in this deployment step.
