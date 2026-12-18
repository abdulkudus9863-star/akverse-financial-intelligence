# Global Capital Flow Universe

Section 10, route `/capital-flow-universe`. Tagline: **Follow the Movement of Global Capital.**

An interactive 2D world map of reported international capital movements, with country
intelligence, a capital-flow explorer, historical timeline, global analytics, a
relationship network, research insights and a retrieval-based AI research assistant.

## Data sources

| Source | Use | Basis |
| --- | --- | --- |
| World Bank WDI via DBnomics | Country FDI net inflows/outflows, portfolio equity net inflows/outflows, total reserves, GDP | Annual reported balance-of-payments flows and stocks, USD |
| IMF PIP (Portfolio Investment Positions by Counterpart Economy, formerly CPIS) | Bilateral portfolio securities positions (total, equity, long-term debt) | End-of-period reported positions (stocks) |
| IMF DIP (Direct Investment Positions by Counterpart Economy, formerly CDIS) | Bilateral direct investment positions (inward and outward) | End-of-period reported positions (stocks) |
| UN Comtrade public preview | Physical commodity trade for gold, crude oil, natural gas, industrial metals and agricultural commodities | Annual goods trade, USD |
| Natural Earth 1:50m + World Bank country metadata | Country boundaries, regions, coordinates | Reference |

No API key is needed. All endpoints are read-only (`writes: 0`). No D1 table is created
or written. The module does not use the sync job.

## Static snapshots

- `public/data/capital-bilateral.json` — top reported bilateral positions for 2024 from
  IMF PIP (total, equity, long-term debt) and IMF DIP (16 major reporters, inward and
  outward). Built by `node scripts/build-capital-snapshot.mjs 2024`.
- `public/data/capital-overview.json` — latest reported World Bank WDI country series
  (2010+), sources and limits. Built by `node scripts/build-capital-overview.mjs`.

Both files carry their retrieval time, period, sources, methodology and limitations.
The frontend loads them first so the map renders immediately. Live country, bilateral,
commodity, insight and AI views come from `/api/capital`.

## API views (`/api/capital`)

| View | Parameters | Returns |
| --- | --- | --- |
| `overview` | `year` | Country-level WDI series, latest/default year, sources, methodology, limits |
| `country` | `iso`, `year` | WDI series, latest values, IMF PIP outward/inward portfolio partners (total/equity/debt), IMF DIP inward/outward partners, sources, limits |
| `bilateral` | `a`, `b`, `year` | Both-direction portfolio and direct positions, equity/debt split, trend series, net position (not a net flow) |
| `commodities` | `iso`, `year` | Physical commodity trade by HS group from UN Comtrade; labelled not a financial flow |
| `insights` | `year` | Computed descriptive insights with magnitude, period, comparison, source, confidence, limits |
| `ai` | `q`, `iso`, `year` | Retrieval-based answer with facts, calculations, missing data, sources, limits |

Invalid country codes, same-country bilateral requests and unknown views return 400.
Non-GET methods return 405.

## Categories and honest labels

- **FDI** — country-level annual net flows (World Bank) and bilateral direct investment
  positions (IMF DIP).
- **FPI** — portfolio equity flows (World Bank) and bilateral portfolio positions (IMF PIP).
- **Equity** — reported portfolio equity flows and equity securities positions.
- **Bonds** — reported long-term debt securities positions (IMF PIP). A separate
  cross-border portfolio debt flow series is not connected.
- **FX & Reserves** — total reserves (stock). Reserve changes are not capital transfers;
  no flow lines are drawn.
- **Commodities** — physical goods trade (UN Comtrade). Financial commodity investment
  and commodity fund flows are not connected.

Bilateral values are **positions (stocks), not transaction flows**. Inward portfolio
holdings for a country are derived from the mirror aggregate (what reporting economies
say they hold from that issuer) and labelled as a reported aggregate estimate. Missing
values are never interpolated or estimated. Rankings use only economies with a reported
value for the same year and indicator.

## India

India portfolio data uses IMF PIP positions (India's holdings abroad and foreign holdings
of Indian securities, total/equity/debt) and World Bank portfolio equity flows. Daily
NSDL/CDSL FPI flow feeds were not reachable from the server in this build, so they are
not shown and this is stated in the limitations.

## Frontend

`src/capitalUniverse.ts` + `src/capitalUniverse.css`:

- Large interactive SVG 2D map (Natural Earth 1:50m), pure black, emerald/silver flows,
  directional curved lines, line width by magnitude, hover tooltip, click flow detail,
  click country panel, pan/zoom, category filters, year selector, country search.
- Country intelligence panel: overview, FDI, portfolio, reserves, major capital sources
  and destinations (click a partner to highlight its connection), asset classes,
  historical trend, commodity trade, sources/methodology/limits.
- Analytics below the map: global flow overview, regional intelligence, asset allocation,
  country rankings.
- Research tabs: Capital Flow Explorer (with country comparison), Historical Timeline
  (year slider, no interpolation), Relationship Network (filter, expand/collapse, click
  nodes), Research Insights, AI Research Assistant.
- Mobile: compact toolbar, map remains the main visual, stacked panels, scrollable
  tables, no page overflow at 360–430 px.

## AI assistant

Retrieval-based only (`mode: "retrieval-based"`). It reads the loaded World Bank overview
and IMF bilateral data, shows facts, calculations, missing information, sources and
limits, and states that it does not infer causes. No generative model is connected.
