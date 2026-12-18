# AKVERSE Glassmorphism Redesign — Audit and QA Report

## Scope
Visual-system redesign of the existing AKVERSE platform. No new site, no new framework, no route, API, database or feature changes. All logic, data, charts, maps, search, filters, forms and links are unchanged.

## Phase 1 — Audit (existing platform)

| Section | Route / anchor | Main surfaces and controls |
| --- | --- | --- |
| Preloader | — | Full-screen loader, progress bar, illustrative chart |
| Home hero | `#home` | Floating nav, hero copy, CTAs, 3-monitor workstation, market ticker |
| Journey / Portfolio | `#journey` | Five stage cards |
| Strategy Lab | `#strategy` | Strategy panel, code viewer, logic list, accordions |
| Indicators | `#indicators` | Indicator cards, tilt hover, indicator modal/profile tabs |
| Market Studio | `#market` | Symbol tabs, price block, canvas chart, chips, stats, journal |
| Research Journal | `#journal` | Filter chips, journal list |
| AKVERSE Global | `#global` | Earth (three.js), mode chips, search, news/calendar/commodities desk, country sheet, Historical Economic Earth |
| Tariff Intelligence | `#tariff-intelligence` | 6 mode tabs, year/search/filters, 2D trade map, country/tariff panels, drawers |
| Company Universe | `#company-universe` | Workspace tabs (search, profile, relationships, ownership, compare, watchlists, filings), SVG relationship graph, tables, forms |
| IPO Intelligence | `#ipo-intelligence` | 14 tabs (radar, search, profile, lifecycle, calendar, subscription, performance, compare, …), search, filters, forms, timeline, calendar, charts |
| Capital Flow Universe | `#capital-flow-universe` | Category chips, year select, search, world map, legend, country card, tables, bars |
| About | `#about` | Portrait, copy, interests, tags |
| Shared | global | Top nav + dropdowns, mobile drawer, scrim, toast, modals, inspection overlay, footer |

Routes `/ipo-intelligence`, `/tariff-intelligence`, `/capital-flow-universe` and the `/ipo` compatibility view are served by `worker.js` and were not changed.

## Phase 2 — Design system

New file `src/glass.css`, imported last in `src/main.ts`. It overrides tokens and applies one reusable glass language:

- Ground: `#050707` / `#090D0D`, secondary text `#929B98`, primary text `#F2F4F3`, silver `#BFC5CA`, emerald `#00E676`.
- Background: fixed dotted world map at low opacity, faint 76 px grid, restrained emerald atmospheric light. No decorative 3D, no moving gradients, no particles.
- Glass tokens: translucent linear-gradient surfaces, thin silver borders, inner top highlight, soft depth shadow, emerald edge highlight on active/hover only.
- Large surfaces (`.panel`, `.tariff-shell`, journey panel): 22 px radius, 20 px backdrop blur, saturation 130 %.
- Secondary surfaces (cards, stat cells, filters, calendar cells, timeline cards, map frames, table wrappers): 11–16 px radius, translucent gradient, no blur (performance).
- Controls: pill/segmented tabs, rounded glass buttons and chips, rounded inputs with emerald focus ring.
- Maps and graphs keep full visibility inside rounded glass frames.
- Modals, inspection overlay, dropdown menus, mobile drawer, country sheet: frosted glass with clear hierarchy.
- Motion: 0.18–0.3 s hover/focus transitions only; `prefers-reduced-motion` disables them.
- Mobile (≤820 px): backdrop blur removed from large panels and cards; solid translucent glass keeps contrast and lowers GPU cost.

## Phase 3–4 — Global and per-page application

- `#topbar`: floating rounded glass bar (logo left, nav centre with emerald active underline, Launch Studio right), higher opacity when scrolled.
- Dropdown menus (`.nav-sub`, `.glob-results`, `.ipo-results`, `.hist-results`, `.capital-search-results`, `.tf-search-results`): frosted floating panels.
- Every module restyled through its existing class names: IPO Intelligence, Capital Flow Universe, Company Universe, Tariff Intelligence, AKVERSE Global + Historical Earth, Market Studio, Strategy Lab, Indicators, Journal, Journey, About, footer, toast, modals.
- Primary buttons, status pills, tabs, tables, timeline, calendar and form fields share one visual language.

## Phase 5–6 — Responsive and functional validation

Viewports tested with real page loads in the preview deployment: 1920×1080, 1440×900, 1366×768, 1280×800, 1280×720, 1024×768, 768×1024, 430×932, 412×915, 390×844, 375×812, 360×800.

Results:
- Horizontal overflow: 0 px at every tested viewport.
- Floating bar: 1400 px max width on desktop; 8 px inset on tablet; 6 px inset on small mobile; drawer opens inside the viewport and closes on navigation/scrim.
- Section headings stay below the fixed bar on mobile.
- Tablet/desktop: desktop nav; ≤1023 px: hamburger + glass drawer.
- Touch targets: controls ≥40 px on mobile where styled by the glass system.

Functional checks (live preview data):
- Nav dropdown hover/focus, route links (`/ipo-intelligence`, mobile drawer link), active nav state.
- Market Studio symbol tabs.
- Company Universe search → profile → Relationships graph (frame 16 px radius).
- AKVERSE Global desk tabs (News / Calendar / Commodities), calendar rows loaded.
- Capital Flow search → country card, category chip toggle.
- Tariff Intelligence mode tabs, map present, country profile.
- IPO Intelligence quick search, profile cards, Lifecycle (12 milestones, vertical on mobile, horizontal on desktop), Calendar (33 cells, 23 events), Compare form.
- Keyboard focus shows 2 px emerald outline; no console errors and no failed network requests during checks.

Issues found and fixed during QA:
1. Journey and journal rows were square flat boxes → added glass panel and rounded glass rows.
2. Status chips and selected-IPO bar kept square corners → added pill and glass card rules.
3. Legacy hidden `.ipo-tooltip` became visible at the panel corner after `.panel` was made `position: relative` → hidden attribute is now enforced.

## Phase 7 — Build and limits

- `npm ci`, `npm run build` (tsc + vite) and `npm test` pass.
- Publish uses the existing Sites preview/production workflow and the existing GitHub sync flow.

Remaining limits:
- Unknown viewport widths between the tested sizes were not individually measured (fluid CSS only).
- Backdrop blur is intentionally off for large panels on small screens; desktop glass depth uses `backdrop-filter` where supported by the browser.
- No image assets were changed.
