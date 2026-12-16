import {
  CENTRES,
  COMMODITIES,
  COMMODITY_SITES,
  COUNTRIES,
  CURRENCY_COUNTRY,
  INSTRUMENTS,
  MODES,
  NEWS_CATEGORIES,
  OFFICIAL_NEWSROOMS,
  describeSessions,
  formatRemaining,
  type Centre,
  type Commodity,
  type Country,
  type ModeId,
} from "./globalData";
import {
  loadCalendar,
  loadCommodities,
  loadCountryIndicators,
  loadGdpGrowth,
  loadHistory,
  loadIndices,
  loadNews,
  loadQuotes,
  type CalendarBundle,
  type CalendarEvent,
  type CommodityBundle,
  type CommodityQuote,
  type CountryIndicators,
  type HistoryPoint,
  type IndexBundle,
  type NewsBundle,
  type NewsItem,
  type QuoteBundle,
} from "./providers";
import type { GlobeHandle } from "./globe";
import { createHistorical, historicalMarkup } from "./historical";
import { createIpo, ipoMarkup } from "./ipo";
import { ECO_REFRESH_MS, createEcoIntel, tickEco } from "./ecoIntel";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

const centreById = new Map(CENTRES.map((c) => [c.id, c]));
const countryById = new Map(COUNTRIES.map((c) => [c.id, c]));
const commodityById = new Map(COMMODITIES.map((c) => [c.id, c]));

const COUNTRY_TZ: Record<string, string> = {
  us: "America/New_York", in: "Asia/Kolkata", gb: "Europe/London", jp: "Asia/Tokyo", cn: "Asia/Shanghai",
  de: "Europe/Berlin", fr: "Europe/Paris", sg: "Asia/Singapore", ch: "Europe/Zurich", au: "Australia/Sydney",
  ca: "America/Toronto", kr: "Asia/Seoul", ae: "Asia/Dubai", hk: "Asia/Hong_Kong",
};

const RELATED: [RegExp, string][] = [
  [/\bgold\b|\bxau\b|bullion/i, "GOLD"],
  [/\bsilver\b|\bxag\b/i, "SILVER"],
  [/\bcopper\b/i, "COPPER"],
  [/\bcrude\b|\bbrent\b|\bwti\b|\bopec\b|\boil\b/i, "OIL"],
  [/\bnatural gas\b|\blng\b|\bgas\b/i, "GAS"],
  [/\bbitcoin\b|\bbtc\b|\bcrypto\b|\bethereum\b|\btoken\b/i, "CRYPTO"],
  [/\brupee\b|\brbi\b|\binr\b/i, "INR"],
  [/\byen\b|\bboj\b|\bjpy\b/i, "JPY"],
  [/\bpound\b|\bboe\b|\bgbp\b/i, "GBP"],
  [/\beuro\b|\becb\b|\beur\b/i, "EUR"],
  [/\bdollar\b|\bfed\b|\bfomc\b|\busd\b/i, "USD"],
  [/\bnasdaq\b|\bs&p\b|\bdow\b|\bftse\b|\bnikkei\b|\bstocks?\b|\bequit/i, "EQUITIES"],
];

function relatedTags(item: NewsItem): string[] {
  const hay = `${item.title} ${item.category}`;
  const tags: string[] = [];
  RELATED.forEach(([re, tag]) => {
    if (re.test(hay) && !tags.includes(tag)) tags.push(tag);
  });
  if (!tags.length) tags.push(item.category === "central-banks" ? "RATES" : "MACRO");
  return tags.slice(0, 3);
}

function relTime(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "time not supplied";
  const diff = Date.now() - t;
  if (diff < 90_000) return "just now";
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)}h ago`;
  return `${Math.round(diff / 86_400_000)}d ago`;
}

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
}

function localClock(timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  }).format(new Date());
}

function priceFmt(n: number | null, digits = 2): string {
  if (n === null || !Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function toneClass(n: number | null): string {
  if (n === null) return "";
  return n >= 0 ? "up" : "down";
}

const ASSET_LINE = (n: number | null): string => (n === null ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`);

/* ------------------------------------------------------------------ */
/* Markup                                                              */
/* ------------------------------------------------------------------ */

export function globalSectionMarkup(): string {
  return `
  <section class="section compact" id="global" data-idx="6" aria-labelledby="global-title">
    <div class="section-inner">
      <div class="panel glob">
        <div class="glob-head">
          <div>
            <div class="eyebrow">06 / AKVERSE GLOBAL</div>
            <h2 class="section-title" id="global-title">One planet. <em>Global markets.</em></h2>
            <p class="lede">Countries, commodities, news and events — anchored to the Earth.</p>
          </div>
          <div class="glob-status">
            <span class="tag amber" data-market-state>CONNECTING TO PUBLIC DATA</span>
            <span class="tag">CRYPTO · 24/7</span>
            <span class="tag">SESSIONS · IANA TIME</span>
          </div>
        </div>

        <div class="glob-modes">
          <div class="glob-mode-scroll" role="group" aria-label="Earth mode">
            ${MODES.map(
              (m) =>
                `<button class="glob-mode" type="button" data-mode="${m.id}" aria-pressed="${m.id === "markets"}" title="${esc(m.label)}">${esc(m.short)}</button>`,
            ).join("")}
          </div>
          <div class="glob-search">
            <input id="glob-search" type="search" placeholder="Search country, city, commodity…" autocomplete="off" aria-label="Search the globe" />
            <div class="glob-results" data-results hidden></div>
          </div>
        </div>

        <div class="glob-grid">
          <details class="glob-col" open>
            <summary class="glob-panel-title">GLOBAL MARKET OVERVIEW</summary>
            <div data-overview></div>
            <div class="glob-sources" data-quote-status>Connecting to public data…</div>
          </details>

          ${historicalMarkup()}

          ${ipoMarkup()}

          <div class="glob-centre">
            <div class="glob-stage" data-globe-host>
              <div class="glob-loading" data-globe-loading>LOADING EARTH TEXTURES…</div>
              <div class="glob-legend" data-legend>● COUNTRY MARKETS</div>
              <div class="glob-toolbar" role="group" aria-label="Earth controls">
                <button class="glob-btn" type="button" data-rotate aria-pressed="true">AUTO ROTATE</button>
                <button class="glob-btn" type="button" data-zoom-out aria-label="Zoom out">−</button>
                <button class="glob-btn" type="button" data-zoom-in aria-label="Zoom in">+</button>
                <button class="glob-btn" type="button" data-reset>RESET</button>
                <button class="glob-btn" type="button" data-fullscreen>FULL SCREEN</button>
              </div>
              <div class="glob-hint">DRAG TO ROTATE · SCROLL OR PINCH TO ZOOM · SELECT A MARKER</div>
            </div>
            <div class="glob-fallback" data-globe-fallback hidden>
              The Earth view could not start. Country data, news, commodities and the calendar below still work.
            </div>
          </div>

          <div class="glob-sheet-scrim" data-sheet-close hidden></div>
          <details class="glob-col glob-right" open>
            <summary class="glob-panel-title">SELECTION <button class="glob-sheet-x" type="button" data-sheet-close aria-label="Close panel">CLOSE ×</button></summary>
            <div data-panel>
              <div class="glob-empty">
                <b>SELECT A COUNTRY, CENTRE OR COMMODITY</b>
                <p>Pick a marker on the globe, or search above. The panel shows markets, the central bank, World Bank indicators, news and events.</p>
              </div>
            </div>
            <div class="glob-disclaimer">
              Reference material only. Nothing here is advice, and no data is labelled live unless its provider says so.
            </div>
          </details>
        </div>

        <div class="glob-bottom">
          <div class="glob-sessions">
            <div class="glob-panel-title">GLOBAL SESSION CLOCK <span class="glob-live">LOCAL · IANA</span></div>
            <div data-sessions></div>
          </div>

          <div class="glob-desk" id="global-desk">
            <div class="glob-desk-head">
              <div class="glob-desk-tabs" role="tablist" aria-label="Intelligence desk">
                <button class="glob-desk-tab" type="button" role="tab" data-desk="news" aria-selected="true">NEWS</button>
                <button class="glob-desk-tab" type="button" role="tab" data-desk="calendar" aria-selected="false">CALENDAR</button>
                <button class="glob-desk-tab" type="button" role="tab" data-desk="commodities" aria-selected="false">COMMODITIES</button>
              </div>
              <span class="glob-desk-status" data-desk-status>CONNECTING…</span>
            </div>
            <div data-desk-body class="glob-desk-body"></div>
          </div>
        </div>

        <div class="glob-databar" data-databar>
          <span>WORLD BANK · CONNECTING</span>
          <span>FX · CONNECTING</span>
          <span>CRYPTO · CONNECTING</span>
          <span>NEWS · CONNECTING</span>
          <span>CALENDAR · CONNECTING</span>
          <span>COMMODITIES · CONNECTING</span>
        </div>
      </div>
    </div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* Small render helpers                                                */
/* ------------------------------------------------------------------ */

function sparkline(points: { year: number; value: number }[]): string {
  if (points.length < 2) return `<div class="glob-nodata">NOT ENOUGH OBSERVATIONS</div>`;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * 100;
    const y = 30 - ((p.value - min) / span) * 26;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return `<svg class="glob-spark" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">
    <polyline points="${coords.join(" ")}" fill="none" stroke="#00e676" stroke-width="1.4" vector-effect="non-scaling-stroke" />
  </svg>`;
}

function lineChart(points: HistoryPoint[]): string {
  if (points.length < 2) return `<div class="glob-nodata">NOT ENOUGH OBSERVATIONS</div>`;
  const values = points.map((p) => p.close);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * 100;
    const y = 92 - ((p.close - min) / span) * 82;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const first = points[0];
  const last = points[points.length - 1];
  const up = last.close >= first.close;
  const stroke = up ? "#00e676" : "#ff5c5c";
  const id = `g${Math.random().toString(36).slice(2, 8)}`;
  return `<svg class="glob-linechart" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Price history from ${esc(
    first.t.slice(0, 10),
  )} to ${esc(last.t.slice(0, 10))}">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${stroke}" stop-opacity="0.28" />
      <stop offset="100%" stop-color="${stroke}" stop-opacity="0" />
    </linearGradient></defs>
    <polygon points="0,100 ${coords.join(" ")} 100,100" fill="url(#${id})" />
    <polyline points="${coords.join(" ")}" fill="none" stroke="${stroke}" stroke-width="1.3" vector-effect="non-scaling-stroke" />
  </svg>
  <div class="glob-chart-axis"><span>${esc(first.t.slice(0, 10))}</span><span>${priceFmt(min, 2)} – ${priceFmt(max, 2)}</span><span>${esc(
    last.t.slice(0, 10),
  )}</span></div>`;
}

function indicatorsMarkup(data: CountryIndicators | null, error: boolean): string {
  if (error) {
    return `<div class="glob-wb-error">
      <b>WORLD BANK DATA UNAVAILABLE</b>
      <p>The request failed or timed out. Nothing is estimated. Try another country or reload later.</p>
    </div>`;
  }
  if (!data) return `<div class="glob-wb-loading">LOADING WORLD BANK INDICATORS…</div>`;
  return `
    <div class="glob-ind-grid">
      ${data.series
        .map((s) => {
          const latest = s.latest;
          return `<div class="glob-ind">
            <div class="glob-ind-top">
              <span>${esc(s.label)}</span>
              <b>${latest ? latest.value.toFixed(1) : "—"}</b>
            </div>
            <div class="glob-ind-unit">${esc(s.unit)} · ${latest ? latest.year : "no data"}</div>
            ${latest ? sparkline(s.points) : `<div class="glob-nodata">NO OBSERVATIONS</div>`}
          </div>`;
        })
        .join("")}
    </div>
    <div class="glob-src">${esc(data.source)} · annual · fetched ${esc(data.updated)} · historical</div>`;
}

/* ------------------------------------------------------------------ */
/* News / calendar helpers                                             */
/* ------------------------------------------------------------------ */

function newsCountryMatch(item: NewsItem, country: Country): boolean {
  if (item.region === country.name) return true;
  const n = country.name.toLowerCase();
  return item.title.toLowerCase().includes(n) || item.title.toLowerCase().includes(country.currency.toLowerCase());
}

function commodityNews(item: NewsItem, commodity: Commodity): boolean {
  const map: Record<string, RegExp> = {
    gold: /\bgold\b|\bxau\b|bullion/i,
    silver: /\bsilver\b|\bxag\b/i,
    wti: /\bwti\b|\bcrude\b|\boil\b|\bopec\b/i,
    brent: /\bbrent\b|\bcrude\b|\boil\b|\bopec\b/i,
    gas: /\bgas\b|\blng\b/i,
    copper: /\bcopper\b|\bmetal\b/i,
    platinum: /\bplatinum\b/i,
  };
  return map[commodity.id]?.test(item.title) ?? false;
}

function calendarMatchesCountry(ev: CalendarEvent, country: Country): boolean {
  return CURRENCY_COUNTRY[ev.currency] === country.id;
}

/* ------------------------------------------------------------------ */
/* Panel markup                                                        */
/* ------------------------------------------------------------------ */

export function countryPanelMarkup(c: Country, news: NewsItem[], events: CalendarEvent[]): string {
  return `
    <div class="glob-country-head">
      <span class="glob-flag" aria-hidden="true">${c.flag}</span>
      <div>
        <div class="glob-city-name">${esc(c.name)}</div>
        <div class="glob-city-region">${esc(c.region)} · ${esc(c.currency)}</div>
      </div>
    </div>
    <div class="glob-local" data-local-time="${esc(COUNTRY_TZ[c.id] ?? "UTC")}">${esc(localClock(COUNTRY_TZ[c.id] ?? "UTC"))}</div>

    <dl class="glob-facts">
      <div><dt>MAJOR EXCHANGES</dt><dd>${c.exchanges.map(esc).join(", ")}</dd></div>
      <div><dt>KEY INSTITUTIONS</dt><dd>${c.institutions.map(esc).join(", ")}</dd></div>
      <div><dt>KEY INDICES</dt><dd>${c.indices.map(esc).join(" · ")}</dd></div>
    </dl>

    <div class="glob-cb">
      <div class="glob-panel-title">CENTRAL BANK</div>
      <div class="glob-cb-name">${esc(c.centralBank.name)} <span>${esc(c.centralBank.short)}</span></div>
      <div class="glob-cb-rate">POLICY RATE FEED · NOT CONNECTED</div>
      <p>${esc(c.rateNote)}</p>
      <a class="glob-link" href="${esc(c.centralBank.url)}" target="_blank" rel="noopener noreferrer">OFFICIAL PUBLICATIONS ↗</a>
    </div>

    <div class="glob-panel-title">ECONOMIC INDICATORS <span class="glob-live">WORLD BANK</span></div>
    <div data-indicators>${indicatorsMarkup(null, false)}</div>

    <div class="glob-panel-title glob-panel-gap">${esc(c.name.toUpperCase())} NEWS <button class="glob-mini" type="button" data-country-news="${c.id}">OPEN DESK →</button></div>
    <div class="glob-minilist">
      ${
        news.length
          ? news
              .slice(0, 4)
              .map(
                (n) => `<a href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">
                  <span>${esc(n.title)}</span>
                  <i>${esc(n.publisher)} · ${esc(relTime(n.published))}</i>
                </a>`,
              )
              .join("")
          : `<div class="glob-nodata">No matching headlines loaded yet.</div>`
      }
    </div>

    <div class="glob-panel-title glob-panel-gap">${esc(c.name.toUpperCase())} EVENTS <button class="glob-mini" type="button" data-country-calendar="${c.id}">OPEN DESK →</button></div>
    <div class="glob-minilist">
      ${
        events.length
          ? events
              .slice(0, 4)
              .map(
                (e) => `<div class="glob-minievent">
                  <span>${esc(e.title)}</span>
                  <i>${esc(e.currency)} · ${esc(fmtDateTime(e.date))} ${e.actual ? "· ACTUAL " + esc(e.actual) : "· SCHEDULED"}</i>
                </div>`,
              )
              .join("")
          : `<div class="glob-nodata">No scheduled events in the loaded window.</div>`
      }
    </div>

    <div class="glob-links">
      <a class="glob-link" href="${esc(c.newsUrl)}" target="_blank" rel="noopener noreferrer">OFFICIAL NEWSROOM ↗</a>
    </div>`;
}

export function centrePanelMarkup(c: Centre): string {
  const session = describeSessions(new Date()).find((s) => s.def.centreId === c.id);
  return `
    <div class="glob-city">
      <div class="glob-city-name">${esc(c.city)}</div>
      <div class="glob-city-region">${esc(c.region)}</div>
    </div>
    <div class="glob-local" data-local-time="${esc(session?.def.timeZone ?? "UTC")}">${esc(
      session ? localClock(session.def.timeZone) : "Session hours not modelled",
    )}</div>
    ${
      session
        ? `<div class="glob-sess-state">
            <b class="${session.state === "OPEN" ? "up" : ""}">${session.state}</b>
            <span>${esc(session.def.note)} · ${esc(
              session.state === "OPEN" ? `closes in ${formatRemaining(session.minutesToChange)}` : `next open in ${formatRemaining(session.minutesToChange)}`,
            )}</span>
          </div>`
        : ""
    }
    <dl class="glob-facts">
      <div><dt>MARKET CENTRES</dt><dd>${c.exchanges.map(esc).join(", ")}</dd></div>
      <div><dt>CURRENCIES</dt><dd>${c.currencies.map(esc).join(", ")}</dd></div>
      <div><dt>RELEVANT INSTRUMENTS</dt><dd>${c.instruments.map(esc).join(" · ")}</dd></div>
    </dl>
    <div class="glob-region-note">Reference profile. No live quote or trading status is claimed for this centre.</div>`;
}

function emptyPanel(): string {
  return `<div class="glob-empty"><b>SELECT A COUNTRY, CENTRE OR COMMODITY</b><p>Pick a marker on the globe, or search above. The panel shows markets, the central bank, World Bank indicators, news and events.</p></div>`;
}

/* ------------------------------------------------------------------ */
/* Mount                                                               */
/* ------------------------------------------------------------------ */

type Selection = { id: string; kind: "country" | "centre" | "commodity" };
type DeskTab = "news" | "calendar" | "commodities";

export function mountGlobalSection(root: ParentNode): () => void {
  const section = root.querySelector<HTMLElement>("#global");
  if (!section) return () => {};

  const panel = section.querySelector<HTMLElement>("[data-panel]");
  const overview = section.querySelector<HTMLElement>("[data-overview]");
  const quoteStatus = section.querySelector<HTMLElement>("[data-quote-status]");
  const databar = section.querySelector<HTMLElement>("[data-databar]");
  const sessionsHost = section.querySelector<HTMLElement>("[data-sessions]");
  const loading = section.querySelector<HTMLElement>("[data-globe-loading]");
  const fallback = section.querySelector<HTMLElement>("[data-globe-fallback]");
  const host = section.querySelector<HTMLElement>("[data-globe-host]");
  const stage = section.querySelector<HTMLElement>(".glob-stage");
  const legend = section.querySelector<HTMLElement>("[data-legend]");
  const rotateBtn = section.querySelector<HTMLButtonElement>("[data-rotate]");
  const fullBtn = section.querySelector<HTMLButtonElement>("[data-fullscreen]");
  const search = section.querySelector<HTMLInputElement>("#glob-search");
  const results = section.querySelector<HTMLElement>("[data-results]");
  const modeButtons = Array.from(section.querySelectorAll<HTMLButtonElement>("[data-mode]"));
  const deskBody = section.querySelector<HTMLElement>("[data-desk-body]");
  const deskStatus = section.querySelector<HTMLElement>("[data-desk-status]");
  const sheet = section.querySelector<HTMLElement>(".glob-right");
  const sheetScrim = section.querySelector<HTMLElement>("[data-sheet-close].glob-sheet-scrim");
  const marketState = section.querySelector<HTMLElement>("[data-market-state]");

  let globe: GlobeHandle | null = null;
  let globeLoading = false;
  let autoRotate = true;
  let mode: ModeId = "markets";
  let desk: DeskTab = "news";
  let selection: Selection | null = null;
  let quotes: QuoteBundle | null = null;
  let commodities: CommodityBundle | null = null;
  let indices: IndexBundle | null = null;
  let selectedCommodity = "gold";
  let news: NewsBundle | null = null;
  let newsError = false;
  let newsLoading = false;
  let newsCategory = "all";
  let newsRegion = "all";
  let newsQuery = "";
  let calendar: CalendarBundle | null = null;
  let calendarError = false;
  let calendarLoading = false;
  let calNextAt = Date.now() + ECO_REFRESH_MS;
  let history: { symbol: string; points: HistoryPoint[]; status: string } | null = null;
  let historyLoading = false;
  let comRange = "1mo";
  let destroyed = false;
  let heatLoaded = false;
  const indicatorCache = new Map<string, CountryIndicators>();
  const indicatorErrors = new Set<string>();
  const historyCache = new Map<string, { symbol: string; points: HistoryPoint[]; status: string }>();

  if (overview) overview.innerHTML = overviewMarkup(null, null, null);

  /* ---------------- sessions ---------------- */
  const sessionRows = (): string => {
    const rows = describeSessions(new Date());
    return rows
      .map((s) => {
        const centre = s.def.centreId ? centreById.get(s.def.centreId) : undefined;
        const tag =
          s.state === "OPEN" && s.overlapping
            ? `<span class="sess-tag open">OVERLAP</span>`
            : s.state === "OPEN"
              ? `<span class="sess-tag open">OPEN</span>`
              : s.state === "PRE-MARKET"
                ? `<span class="sess-tag pre">PRE-MARKET</span>`
                : `<span class="sess-tag">CLOSED</span>`;
        const next =
          s.state === "OPEN"
            ? `closes in ${formatRemaining(s.minutesToChange)}`
            : s.state === "PRE-MARKET"
              ? `opens in ${formatRemaining(s.minutesToChange)}`
              : `next open in ${formatRemaining(s.minutesToChange)}`;
        return `<button class="sess-row" type="button" data-session-centre="${centre?.id ?? ""}">
          <span class="sess-city">${esc(s.def.city)}</span>
          <span class="sess-time">${s.localTime}<i>${esc(s.abbreviation)}</i></span>
          ${tag}
          <span class="sess-hours">${String(Math.floor(s.def.open / 60)).padStart(2, "0")}:${String(s.def.open % 60).padStart(2, "0")}–${String(Math.floor(s.def.close / 60)).padStart(2, "0")}:${String(s.def.close % 60).padStart(2, "0")}</span>
          <span class="sess-next">${next}</span>
        </button>`;
      })
      .join("");
  };
  const paintSessions = () => {
    if (sessionsHost) sessionsHost.innerHTML = sessionRows();
  };
  paintSessions();
  const clockTimer = window.setInterval(() => {
    if (document.hidden) return;
    paintSessions();
    const local = panel?.querySelector<HTMLElement>("[data-local-time]");
    if (local?.dataset.localTime) local.textContent = localClock(local.dataset.localTime);
    tickEco(section);
    if (Date.now() >= calNextAt && !calendarLoading) void refreshCalendar(false, true);
  }, 1000);

  /* ---------------- overview ---------------- */
  function overviewMarkup(bundle: QuoteBundle | null, com: CommodityBundle | null, idx: IndexBundle | null): string {
    const groups: { title: string; ids: string[] }[] = [
      { title: "Commodities", ids: ["gold", "silver", "oil", "brent", "gas", "copper"] },
      { title: "Crypto", ids: ["btc", "eth"] },
      { title: "Forex", ids: ["eurusd", "gbpusd", "usdjpy", "usdinr"] },
      { title: "Indices", ids: INSTRUMENTS.filter((i) => i.group === "indices").map((i) => i.id) },
    ];
    const byId = new Map<string, { value: string; status: string; change?: number | null }>();
    bundle?.fx.forEach((q) =>
      byId.set(q.id, { value: q.value, status: q.status === "unavailable" ? "NOT CONNECTED" : "DAILY FIX", change: q.change }),
    );
    bundle?.crypto.forEach((q) =>
      byId.set(q.id, { value: q.value, status: q.status === "unavailable" ? "NOT CONNECTED" : "DELAYED", change: q.change }),
    );
    idx?.quotes.forEach((q) => {
      if (q.status === "unavailable" || q.value === null) return;
      byId.set(q.id, {
        value: q.value.toLocaleString(undefined, { maximumFractionDigits: 2 }),
        status: q.changePct !== null ? ASSET_LINE(q.changePct) : "DELAYED",
        change: q.changePct,
      });
    });
    const comMap: Record<string, string> = { gold: "gold", silver: "silver", oil: "wti", brent: "brent", gas: "gas", copper: "copper" };
    (Object.keys(comMap) as string[]).forEach((id) => {
      const cid = comMap[id];
      const row = com?.quotes.find((q) => q.id === cid && q.kind === "futures");
      if (!row) return;
      byId.set(id, {
        value: row.status === "unavailable" ? "—" : `$${priceFmt(row.price, row.price !== null && row.price < 100 ? 2 : 2)}`,
        status: row.status === "unavailable" ? "NOT CONNECTED" : row.changePct !== null ? ASSET_LINE(row.changePct) : "DELAYED",
        change: row.changePct,
      });
    });

    return groups
      .map(
        (g) => `
        <div class="glob-group">
          <div class="glob-group-title">${esc(g.title)}</div>
          ${g.ids
            .map((id) => {
              const inst = INSTRUMENTS.find((i) => i.id === id);
              const label = inst?.label ?? (id === "brent" ? "Brent crude" : id);
              const q = byId.get(id);
              const tone = q?.change === undefined || q?.change === null ? "" : q.change >= 0 ? "up" : "down";
              const value = q ? q.value : "—";
              return `<div class="glob-row">
                <span>${esc(label)}</span>
                <span class="glob-quote"><b class="${tone}">${esc(value)}</b><i>${esc(q?.status ?? "NOT CONNECTED")}</i></span>
              </div>`;
            })
            .join("")}
        </div>`,
      )
      .join("");
  }

  function paintOverview() {
    if (overview) overview.innerHTML = overviewMarkup(quotes, commodities, indices);
  }

  async function refreshIndices() {
    try {
      indices = await loadIndices();
    } catch {
      indices = null;
    }
    if (!destroyed) paintOverview();
  }

  /* ---------------- data bar ---------------- */
  function paintDatabar() {
    if (!databar) return;
    const fx = quotes?.fxStatus === "connected" ? "FX · EXCHANGERATE-API (DAILY)" : "FX · NOT CONNECTED";
    const crypto = quotes?.cryptoStatus === "connected" ? "CRYPTO · COINGECKO (DELAYED)" : "CRYPTO · NOT CONNECTED";
    const com =
      commodities === null
        ? "COMMODITIES · CONNECTING"
        : commodities.status === "unavailable"
          ? "COMMODITIES · NOT CONNECTED"
          : `COMMODITIES · YAHOO${commodities.spotAt ? " + GOLDAPI" : ""} (DELAYED)`;
    const n =
      news === null
        ? newsLoading
          ? "NEWS · LOADING"
          : "NEWS · CONNECTING"
        : news.status === "connected"
          ? `NEWS · ${news.items.length} HEADLINES · ${news.sources.filter((s) => s.status === "connected").length}/${news.sources.length} FEEDS`
          : "NEWS · NOT CONNECTED";
    const cal =
      calendar === null
        ? calendarLoading
          ? "CALENDAR · LOADING"
          : "CALENDAR · CONNECTING"
        : calendar.status === "connected"
          ? `CALENDAR · ${calendar.events.length} EVENTS`
          : "CALENDAR · NOT CONNECTED";
    databar.innerHTML = `
      <span>WORLD BANK · ${indicatorCache.size ? "CONNECTED" : "ON DEMAND"}</span>
      <span>${fx}</span>
      <span>${crypto}</span>
      <span>${esc(com)}</span>
      <span>${esc(n)}</span>
      <span>${esc(cal)}</span>`;
  }

  /* ---------------- sheet (mobile) ---------------- */
  const isMobile = () => window.matchMedia("(max-width: 820px)").matches;
  const openSheet = () => {
    if (!isMobile() || !sheet) return;
    sheet.classList.add("is-open");
    if (sheetScrim) sheetScrim.hidden = false;
    document.body.classList.add("glob-sheet-open");
  };
  const closeSheet = () => {
    sheet?.classList.remove("is-open");
    if (sheetScrim) sheetScrim.hidden = true;
    document.body.classList.remove("glob-sheet-open");
  };
  section.querySelectorAll<HTMLElement>("[data-sheet-close]").forEach((el) => el.addEventListener("click", closeSheet));
  const historical = createHistorical({
    section,
    getGlobe: () => globe,
    openSheet,
    onPresent: () => setMode("markets"),
    onRefreshCalendar: (force) => void refreshCalendar(force),
    getNextRefresh: () => calNextAt,
  });
  const ecoLive = createEcoIntel({
    mode: "live",
    nextRefreshAt: () => calNextAt,
    onRefresh: () => void refreshCalendar(true),
  });
  const ipo = createIpo({
    section,
    getGlobe: () => globe,
    onPresent: () => setMode("markets"),
  });

  /* ---------------- news ---------------- */
  const newsRegions = ["all", ...COUNTRIES.map((c) => c.name), "Global", "Euro area"];

  function filteredNews(): NewsItem[] {
    if (!news) return [];
    const q = newsQuery.trim().toLowerCase();
    return news.items.filter((n) => {
      if (newsCategory !== "all" && n.category !== newsCategory) return false;
      if (newsRegion !== "all" && n.region !== newsRegion) return false;
      if (q && !`${n.title} ${n.publisher} ${n.region}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function newsListMarkup(items: NewsItem[]): string {
    if (!news) {
      return `<div class="glob-desk-empty"><b>${newsLoading ? "LOADING NEWS…" : "NEWS FEED NOT CONNECTED"}</b><p>${
        newsLoading ? "Reading public RSS feeds through this site's own API." : "No provider answered. No headlines are invented."
      }</p></div>`;
    }
    if (newsError) {
      return `<div class="glob-desk-empty"><b>NEWS FEED UNAVAILABLE</b><p>The feed request failed. Nothing is invented. Try refresh, or open an official newsroom below.</p></div>`;
    }
    if (!items.length) {
      return `<div class="glob-desk-empty"><b>NO HEADLINES MATCH</b><p>Clear the filters or refresh the feed.</p></div>`;
    }
    return `<div class="glob-newslist">${items
      .slice(0, 40)
      .map(
        (n) => `<article class="glob-newsitem">
          <a class="glob-news-title" href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>
          <div class="glob-news-meta">
            <span>${esc(n.publisher)}</span>
            <span>${esc(relTime(n.published))}</span>
            <span>${esc(n.region)}</span>
            <span class="glob-news-cat">${esc(n.category.replace("-", " ").toUpperCase())}</span>
          </div>
          <div class="glob-news-tags">${relatedTags(n).map((t) => `<i>${esc(t)}</i>`).join("")}</div>
        </article>`,
      )
      .join("")}</div>`;
  }

  function paintNewsList() {
    const host = deskBody?.querySelector<HTMLElement>("[data-news-list]");
    if (host) host.innerHTML = newsListMarkup(filteredNews());
  }

  function newsToolbarMarkup(): string {
    return `<div class="glob-toolbar-row">
      <div class="glob-chips" role="group" aria-label="News category">
        ${NEWS_CATEGORIES.map(
          (c) => `<button type="button" class="glob-chip" data-news-cat="${c.id}" aria-pressed="${newsCategory === c.id}">${c.label}</button>`,
        ).join("")}
      </div>
      <div class="glob-toolbar-right">
        <select class="glob-select" data-news-region aria-label="News region">
          ${newsRegions.map((r) => `<option value="${esc(r)}"${newsRegion === r ? " selected" : ""}>${esc(r === "all" ? "ALL REGIONS" : r)}</option>`).join("")}
        </select>
        <input class="glob-input" type="search" data-news-search value="${esc(newsQuery)}" placeholder="Search headlines" aria-label="Search headlines" />
        <button class="glob-refresh" type="button" data-news-refresh>${newsLoading ? "…" : "REFRESH"}</button>
      </div>
    </div>
    <div class="glob-news-sources">
      ${news?.sources.map((s) => `<span class="${s.status === "connected" ? "on" : "off"}" title="${esc(s.name)}">${esc(s.publisher)}</span>`).join("") ?? ""}
      <a href="${esc(OFFICIAL_NEWSROOMS[0]?.url ?? "https://www.federalreserve.gov/newsevents.htm")}" target="_blank" rel="noopener noreferrer">OFFICIAL CENTRAL BANKS ↗</a>
    </div>`;
  }

  /* ---------------- commodities ---------------- */
  function commodityQuote(id: string, kind: "futures" | "spot" = "futures"): CommodityQuote | undefined {
    return commodities?.quotes.find((q) => q.id === id && q.kind === kind);
  }

  function commodityCardsMarkup(): string {
    return `<div class="glob-comgrid">
      ${COMMODITIES.map((c) => {
        const q = commodityQuote(c.id, "futures");
        const change = q?.changePct ?? null;
        return `<button class="glob-comcard${selectedCommodity === c.id ? " active" : ""}" type="button" data-com-id="${c.id}" aria-pressed="${selectedCommodity === c.id}">
          <span class="glob-comcard-label">${esc(c.label)}</span>
          <b>${q && q.status !== "unavailable" ? `$${priceFmt(q.price)}` : "—"}</b>
          <i class="${toneClass(change)}">${q && q.status !== "unavailable" ? ASSET_LINE(change) : "NOT CONNECTED"}</i>
          <span class="glob-comcard-unit">${esc(c.quoteUnit)} · FUTURES</span>
        </button>`;
      }).join("")}
    </div>`;
  }

  function commodityPanelMarkup(c: Commodity): string {
    const futures = commodityQuote(c.id, "futures");
    const spot = commodityQuote(c.id, "spot");
    const sites = COMMODITY_SITES.filter((s) => s.commodity === c.id);
    const related = news?.items.filter((n) => commodityNews(n, c)).slice(0, 3) ?? [];
    return `<div class="glob-desk-empty glob-nomargin">
        <b>${esc(c.name.toUpperCase())} · ${esc(c.exchange)}</b>
        <p>${esc(c.note)}</p>
      </div>
      <div class="glob-comdetail">
        <div class="glob-comprice">
          <div>
            <div class="glob-combig">${futures && futures.status !== "unavailable" ? `$${priceFmt(futures.price)}` : "—"}</div>
            <div class="glob-comsub">${esc(c.unit)} · ${futures && futures.status !== "unavailable" ? ASSET_LINE(futures.changePct) : "NO PRICE"}</div>
          </div>
          <div class="glob-comkvs">
            <div><span>DAY HIGH</span><b>${futures?.high != null ? `$${priceFmt(futures.high)}` : "—"}</b></div>
            <div><span>DAY LOW</span><b>${futures?.low != null ? `$${priceFmt(futures.low)}` : "—"}</b></div>
            <div><span>PROVIDER</span><b>${esc(futures?.source ?? "Not connected")}</b></div>
            <div><span>STATUS</span><b>${futures && futures.status !== "unavailable" ? "DELAYED QUOTE" : "NOT CONNECTED"}</b></div>
            <div><span>UPDATED</span><b>${futures?.updated ? esc(fmtDateTime(futures.updated)) : "—"}</b></div>
            <div><span>SPOT</span><b>${
              spot && spot.status !== "unavailable" ? `$${priceFmt(spot.price)} (${esc(spot.symbol)})` : "NOT CONNECTED"
            }</b></div>
          </div>
        </div>

        <div class="glob-history">
          <div class="glob-toolbar-row glob-history-head">
            <span class="glob-panel-title">HISTORICAL CHART</span>
            <div class="glob-chips">
              ${(
                [
                  ["5d", "5D"],
                  ["1mo", "1M"],
                  ["3mo", "3M"],
                  ["6mo", "6M"],
                  ["1y", "1Y"],
                ] as [string, string][]
              )
                .map(([id, label]) => `<button type="button" class="glob-chip" data-com-range="${id}" aria-pressed="${comRange === id}">${label}</button>`)
                .join("")}
            </div>
          </div>
          <div data-com-chart>${historyLoading ? `<div class="glob-nodata">LOADING CHART…</div>` : historyMarkup()}</div>
          <div class="glob-src">Daily closes · ${esc(c.exchange)} · Yahoo Finance · historical, not an intraday quote</div>
        </div>

        <div class="glob-comside">
          <div class="glob-panel-title">PRODUCTION & TRADING CENTRES</div>
          <ul class="glob-sitlist">
            ${sites.map((s) => `<li><b>${esc(s.name)}</b><span>${esc(s.role)}</span></li>`).join("")}
          </ul>
          <div class="glob-panel-title glob-panel-gap">RELATED HEADLINES</div>
          <div class="glob-minilist">
            ${
              related.length
                ? related
                    .map(
                      (n) => `<a href="${esc(n.link)}" target="_blank" rel="noopener noreferrer"><span>${esc(n.title)}</span><i>${esc(
                        n.publisher,
                      )} · ${esc(relTime(n.published))}</i></a>`,
                    )
                    .join("")
                : `<div class="glob-nodata">No matching commodity headlines right now.</div>`
            }
          </div>
        </div>
      </div>`;
  }

  function historyMarkup(): string {
    if (!history) return `<div class="glob-nodata">No chart loaded yet.</div>`;
    if (history.status !== "connected") return `<div class="glob-nodata">HISTORICAL DATA UNAVAILABLE</div>`;
    return lineChart(history.points);
  }

  /* ---------------- desk ---------------- */
  const setDesk = (next: DeskTab) => {
    desk = next;
    section.querySelectorAll<HTMLButtonElement>("[data-desk]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.desk === next)));
    if (next === "news" && news === null && !newsLoading) void refreshNews();
    if (next === "calendar" && calendar === null && !calendarLoading) void refreshCalendar();
    if (next === "commodities" && commodities === null) void refreshCommodities();
    paintDesk();
  };

  function paintDesk() {
    if (!deskBody) return;
    if (deskStatus) {
      const status =
        desk === "news"
          ? news
            ? `UPDATED ${esc(relTime(news.fetchedAt))}`
            : newsLoading
              ? "LOADING"
              : "NOT CONNECTED"
          : desk === "calendar"
            ? calendar
              ? `${calendar.events.length} EVENTS · AUTO REFRESH 60S · UPDATED ${relTime(calendar.fetchedAt)}`
              : calendarLoading
                ? "LOADING"
                : "NOT CONNECTED"
            : commodities
              ? `${commodities.status.toUpperCase()} · UPDATED ${esc(relTime(commodities.futuresAt || commodities.spotAt || ""))}`
              : "CONNECTING";
      deskStatus.textContent = status.toUpperCase();
    }
    if (desk === "news") {
      deskBody.innerHTML = `${newsToolbarMarkup()}<div data-news-list>${newsListMarkup(filteredNews())}</div>`;
    } else if (desk === "calendar") {
      deskBody.innerHTML = `<div class="eco-live-host" data-eco-live></div>`;
      ecoLive.mount(deskBody.querySelector<HTMLElement>("[data-eco-live]"));
    } else {
      deskBody.innerHTML = `${commodityCardsMarkup()}<div data-com-panel>${commodityPanelMarkup(
        commodityById.get(selectedCommodity) ?? COMMODITIES[0],
      )}</div>`;
      void ensureHistory();
    }
  }

  /* ---------------- data loads ---------------- */
  async function refreshNews(force = false) {
    newsLoading = true;
    if (desk === "news") paintDesk();
    paintDatabar();
    try {
      news = await loadNews(force);
      newsError = news.status !== "connected";
    } catch {
      newsError = true;
      news = null;
    } finally {
      newsLoading = false;
      if (destroyed) return;
      paintDatabar();
      if (desk === "news") paintDesk();
      if (selection?.kind === "country") paintCountryPanel(selection.id);
      if (selection?.kind === "commodity") paintDesk();
    }
  }

  async function refreshCalendar(force = false, silent = false) {
    if (calendarLoading) return;
    calendarLoading = true;
    if (!silent) {
      ecoLive.setCalendar(calendar, true, false);
      if (desk === "calendar") paintDesk();
      paintDatabar();
    }
    try {
      calendar = await loadCalendar(force);
      calendarError = calendar.status !== "connected";
    } catch {
      // Keep the last stored copy when a refresh fails, and label it as stale.
      calendarError = true;
    } finally {
      calendarLoading = false;
      calNextAt = Date.now() + ECO_REFRESH_MS;
      if (destroyed) return;
      paintDatabar();
      ecoLive.setCalendar(calendar, false, calendarError);
      historical.setCalendar(calendar, false, calendarError);
      if (desk === "calendar") paintDesk();
      if (selection?.kind === "country") paintCountryPanel(selection.id);
    }
  }

  async function refreshCommodities() {
    try {
      commodities = await loadCommodities(
        COMMODITIES.map((c) => ({
          id: c.id,
          label: c.label,
          name: c.name,
          symbol: c.symbol,
          spot: c.spot,
          unit: c.unit,
          exchange: c.exchange,
        })),
      );
    } catch {
      commodities = null;
    }
    if (destroyed) return;
    paintOverview();
    paintDatabar();
    if (desk === "commodities") paintDesk();
  }

  async function ensureHistory() {
    const c = commodityById.get(selectedCommodity);
    if (!c || historyLoading) return;
    const key = `${c.symbol}|${comRange}`;
    const cached = historyCache.get(key);
    if (cached) {
      history = cached;
      const hostChart = deskBody?.querySelector<HTMLElement>("[data-com-chart]");
      if (hostChart) hostChart.innerHTML = historyMarkup();
      return;
    }
    historyLoading = true;
    const hostChart = deskBody?.querySelector<HTMLElement>("[data-com-chart]");
    if (hostChart) hostChart.innerHTML = `<div class="glob-nodata">LOADING CHART…</div>`;
    try {
      const data = await loadHistory(c.symbol, comRange);
      const row = { symbol: data.symbol, points: data.points, status: data.status };
      historyCache.set(key, row);
      if (selectedCommodity === c.id && comRange === key.split("|")[1]) {
        history = row;
        const target = deskBody?.querySelector<HTMLElement>("[data-com-chart]");
        if (target) target.innerHTML = historyMarkup();
      }
    } catch {
      if (deskBody) {
        const target = deskBody.querySelector<HTMLElement>("[data-com-chart]");
        if (target) target.innerHTML = `<div class="glob-nodata">HISTORICAL DATA UNAVAILABLE</div>`;
      }
    } finally {
      historyLoading = false;
    }
  }

  /* ---------------- country / centre / commodity ---------------- */
  function paintCountryPanel(id: string) {
    const c = countryById.get(id);
    if (!c || !panel) return;
    const items = news?.items.filter((n) => newsCountryMatch(n, c)) ?? [];
    const events = calendar?.events.filter((e) => calendarMatchesCountry(e, c) && Date.parse(e.date) > Date.now() - 3_600_000) ?? [];
    panel.innerHTML = countryPanelMarkup(c, items, events);
    const holder = panel.querySelector<HTMLElement>("[data-indicators]");
    if (!holder) return;
    if (indicatorCache.has(id)) {
      holder.innerHTML = indicatorsMarkup(indicatorCache.get(id)!, false);
      paintDatabar();
      return;
    }
    if (indicatorErrors.has(id)) {
      holder.innerHTML = indicatorsMarkup(null, true);
      return;
    }
    loadCountryIndicators(c.iso3)
      .then((data) => {
        indicatorCache.set(id, data);
        if (selection?.kind === "country" && selection.id === id) {
          holder.innerHTML = indicatorsMarkup(data, false);
          paintDatabar();
        }
      })
      .catch(() => {
        indicatorErrors.add(id);
        if (selection?.kind === "country" && selection.id === id) holder.innerHTML = indicatorsMarkup(null, true);
      });
  }

  const selectCountry = (id: string) => {
    if (historical.isActive()) {
      historical.selectCountry(id);
      return;
    }
    if (ipo.isActive()) {
      ipo.selectCountry(id, countryById.get(id)?.name);
      return;
    }
    const c = countryById.get(id);
    if (!c) return;
    selection = { id, kind: "country" };
    if (mode === "news") {
      newsRegion = c.name;
      newsCategory = "all";
      newsQuery = "";
      if (desk !== "news") setDesk("news");
      else paintDesk();
    } else if (mode === "calendar") {
      ecoLive.setCurrency(c.currency);
      if (desk !== "calendar") setDesk("calendar");
      else paintDesk();
    } else if (mode !== "countries" && mode !== "heat" && mode !== "markets") {
      setMode("countries");
    }
    paintCountryPanel(id);
    globe?.select(id, "country");
    openSheet();
  };

  const selectCentre = (id: string) => {
    const c = centreById.get(id);
    if (!c || !panel) return;
    selection = { id, kind: "centre" };
    if (mode !== "centres" && mode !== "sessions") setMode("centres");
    panel.innerHTML = centrePanelMarkup(c);
    globe?.select(id, "centre");
    openSheet();
  };

  const selectCommodity = (id: string) => {
    const c = commodityById.get(id);
    if (!c) return;
    selection = { id, kind: "commodity" };
    selectedCommodity = id;
    if (mode !== "commodities") setMode("commodities");
    setDesk("commodities");
    if (panel) {
      panel.innerHTML = `<div class="glob-empty"><b>${esc(c.name.toUpperCase())} SELECTED</b><p>${esc(c.note)}</p><p>Price, history, trading centres and related headlines are in the commodities desk below.</p><a class="glob-link" href="#global-desk">OPEN COMMODITIES DESK ↓</a></div>`;
    }
    globe?.select(null);
    requestAnimationFrame(() => {
      document.querySelector(".glob-desk")?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const clearSelection = () => {
    selection = null;
    if (panel) panel.innerHTML = emptyPanel();
    globe?.select(null);
    closeSheet();
  };

  const selectMarket = (id: string) => {
    const inst = INSTRUMENTS.find((i) => i.id === id);
    if (!inst || !panel) return;
    const com = COMMODITIES.find((c) => c.id === id);
    if (com) {
      selectCommodity(com.id);
      return;
    }
    selection = null;
    const fx = quotes?.fx.find((q) => q.id === id);
    const crypto = quotes?.crypto.find((q) => q.id === id);
    const quote = fx ?? crypto;
    const provider =
      inst.provider === "fx"
        ? "ExchangeRate-API · daily reference"
        : inst.provider === "crypto"
          ? "CoinGecko · public API · delayed"
          : "No provider configured";
    panel.innerHTML = `
      <div class="glob-city">
        <div class="glob-city-name">${esc(inst.label)}</div>
        <div class="glob-city-region">${esc(inst.group)}</div>
      </div>
      <div class="glob-market-quote">
        <b>${esc(quote && quote.status !== "unavailable" ? quote.value : "—")}</b>
        <span>${esc(quote && quote.status !== "unavailable" ? quote.status.toUpperCase() : "DATA SOURCE NOT CONNECTED")}</span>
      </div>
      <dl class="glob-facts">
        <div><dt>PROVIDER</dt><dd>${esc(provider)}</dd></div>
        <div><dt>UPDATED</dt><dd>${esc(quote?.updated || "No timestamp — no connection")}</dd></div>
      </dl>
      <div class="glob-region-note">Index feeds need a keyed provider. This entry shows its connection state, not a live price.</div>`;
    openSheet();
  };

  /* ---------------- modes ---------------- */
  const loadHeat = () => {
    if (heatLoaded) return;
    heatLoaded = true;
    const values: Record<string, number | null> = {};
    const queue = [...COUNTRIES];
    const worker = async () => {
      while (queue.length) {
        const c = queue.shift();
        if (!c) return;
        try {
          values[c.id] = await loadGdpGrowth(c.iso3);
        } catch {
          values[c.id] = null;
        }
      }
    };
    Promise.all([1, 2, 3, 4, 5].map(() => worker()))
      .then(() => {
        if (destroyed) return;
        globe?.setHeat(values);
        if (panel && mode === "heat") {
          panel.innerHTML = `<div class="glob-empty"><b>ECONOMIC ACTIVITY LOADED</b><p>Country markers are coloured by latest annual GDP growth from the World Bank. Green is positive, red is negative, grey has no observation.</p><p class="glob-heat-note">Select a country to read its full profile.</p></div>`;
        }
        paintDatabar();
      })
      .catch(() => {
        if (destroyed) return;
        heatLoaded = false;
        if (panel && mode === "heat") {
          panel.innerHTML = `<div class="glob-empty"><b>HEATMAP UNAVAILABLE</b><p>The World Bank request failed. Markers stay neutral grey; no values are estimated.</p></div>`;
        }
      });
  };

  function setMode(next: ModeId) {
    mode = next;
    modeButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === next)));
    globe?.setMode(next);
    if (legend) {
      const text: Record<ModeId, string> = {
        markets: "● COUNTRY MARKETS",
        countries: "● COUNTRY",
        heat: "GDP GROWTH · GREEN + / RED −",
        history: "HISTORICAL ECONOMY · CLICK A COUNTRY",
        ipo: "GLOBAL IPO TRACKER · CLICK A COUNTRY",
        commodities: "● COMMODITY CENTRE",
        news: "● NEWS REGION",
        calendar: "● EVENT REGION",
        sessions: "● OPEN / CLOSED CENTRE",
        centres: "● FINANCIAL CENTRE",
      };
      legend.textContent = text[next];
    }
    if (next === "history") {
      ipo.deactivate();
      selection = null;
      autoRotate = false;
      if (rotateBtn) {
        rotateBtn.setAttribute("aria-pressed", "false");
        rotateBtn.textContent = "PAUSED";
      }
      globe?.select(null);
      globe?.setAutoRotate(false);
      historical.setCalendar(calendar, calendarLoading, calendarError);
      if (!calendar && !calendarLoading) void refreshCalendar(false, true);
      historical.activate();
      window.dispatchEvent(new CustomEvent("akverse:global-mode-changed", { detail: next }));
      return;
    }
    if (next === "ipo") {
      historical.deactivate();
      selection = null;
      autoRotate = false;
      if (rotateBtn) {
        rotateBtn.setAttribute("aria-pressed", "false");
        rotateBtn.textContent = "PAUSED";
      }
      globe?.select(null);
      globe?.setAutoRotate(false);
      closeSheet();
      ipo.activate();
      window.dispatchEvent(new CustomEvent("akverse:global-mode-changed", { detail: next }));
      return;
    }
    historical.deactivate();
    ipo.deactivate();
    if (next === "news") {
      if (panel) {
        panel.innerHTML = `<div class="glob-empty"><b>FINANCIAL NEWS</b><p>Headlines are grouped by region. Select a country to filter the desk to that region.</p><p class="glob-heat-note">Sources: BBC, WSJ, Cointelegraph, OilPrice, Investing.com and central-bank newsrooms.</p></div>`;
      }
      setDesk("news");
      globe?.select(null);
    } else if (next === "calendar") {
      if (panel) {
        panel.innerHTML = `<div class="glob-empty"><b>GLOBAL ECONOMIC INTELLIGENCE</b><p>Upcoming releases, actual figures, live countdowns and release times in the time zone you choose. An actual appears only after the provider publishes it. Select a country to filter.</p></div>`;
      }
      setDesk("calendar");
      globe?.select(null);
    } else if (next === "commodities") {
      setDesk("commodities");
      if (panel) {
        panel.innerHTML = `<div class="glob-empty"><b>COMMODITIES</b><p>Select a commodity marker or card. Futures and spot instruments are labelled separately.</p></div>`;
      }
      globe?.select(null);
    } else if (next === "heat") {
      if (panel) panel.innerHTML = `<div class="glob-empty"><b>LOADING GDP DATA…</b><p>Reading the latest annual GDP growth for ${COUNTRIES.length} countries from the World Bank.</p></div>`;
      loadHeat();
      globe?.select(null);
    } else if (next === "sessions") {
      if (panel) {
        panel.innerHTML = `<div class="glob-empty"><b>TRADING SESSIONS</b><p>Only the four exchange cities are shown. Session rows below give local time, state and the next change.</p></div>`;
      }
      globe?.select(null);
    } else if (!selection || selection.kind === "commodity") {
      if (panel) panel.innerHTML = emptyPanel();
    }
    window.dispatchEvent(new CustomEvent("akverse:global-mode-changed", { detail: next }));
  }

  /* ---------------- search ---------------- */
  const items = [
    ...COUNTRIES.map((c) => ({ id: c.id, kind: "country" as const, label: c.name, sub: c.region })),
    ...CENTRES.map((c) => ({ id: c.id, kind: "centre" as const, label: c.city, sub: c.region })),
    ...COMMODITIES.map((c) => ({ id: c.id, kind: "commodity" as const, label: c.name, sub: "commodity · " + c.exchange })),
    ...INSTRUMENTS.map((i) => ({ id: i.id, kind: "market" as const, label: i.label, sub: i.group })),
  ];
  const renderResults = (q: string) => {
    if (!results) return;
    const needle = q.trim().toLowerCase();
    if (!needle) {
      results.hidden = true;
      results.innerHTML = "";
      return;
    }
    const found = items
      .filter((i) => i.label.toLowerCase().includes(needle) || i.sub.toLowerCase().includes(needle))
      .slice(0, 8);
    results.hidden = false;
    results.innerHTML = found.length
      ? found
          .map(
            (i) =>
              `<button type="button" data-result-id="${esc(i.id)}" data-result-kind="${i.kind}">${esc(i.label)}<i>${esc(i.sub)}</i></button>`,
          )
          .join("")
      : `<div class="glob-noresult">NO MATCH</div>`;
  };
  search?.addEventListener("input", () => renderResults(search.value));
  results?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-result-id]");
    if (!btn || !btn.dataset.resultId) return;
    const kind = btn.dataset.resultKind;
    if (kind === "country") selectCountry(btn.dataset.resultId);
    else if (kind === "centre") selectCentre(btn.dataset.resultId);
    else if (kind === "commodity") selectCommodity(btn.dataset.resultId);
    else if (kind === "market") selectMarket(btn.dataset.resultId);
    if (search) search.value = "";
    if (results) results.hidden = true;
  });

  /* ---------------- delegated desk events ---------------- */
  const onClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    const modeBtn = target.closest<HTMLElement>("[data-mode]");
    if (modeBtn?.dataset.mode) {
      setMode(modeBtn.dataset.mode as ModeId);
      return;
    }
    const deskBtn = target.closest<HTMLElement>("[data-desk]");
    if (deskBtn?.dataset.desk) {
      setDesk(deskBtn.dataset.desk as DeskTab);
      return;
    }
    const newsCat = target.closest<HTMLElement>("[data-news-cat]");
    if (newsCat?.dataset.newsCat) {
      newsCategory = newsCat.dataset.newsCat;
      section.querySelectorAll<HTMLElement>("[data-news-cat]").forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.newsCat === newsCategory)),
      );
      paintNewsList();
      return;
    }
    if (target.closest("[data-news-refresh]")) {
      void refreshNews(true);
      return;
    }
    const com = target.closest<HTMLElement>("[data-com-id]");
    if (com?.dataset.comId) {
      selectedCommodity = com.dataset.comId;
      history = null;
      paintDesk();
      return;
    }
    const comRangeBtn = target.closest<HTMLElement>("[data-com-range]");
    if (comRangeBtn?.dataset.comRange) {
      comRange = comRangeBtn.dataset.comRange;
      history = null;
      section.querySelectorAll<HTMLElement>("[data-com-range]").forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.comRange === comRange)),
      );
      void ensureHistory();
      return;
    }
    const countryNews = target.closest<HTMLElement>("[data-country-news]");
    if (countryNews?.dataset.countryNews) {
      const c = countryById.get(countryNews.dataset.countryNews);
      if (c) {
        newsRegion = c.name;
        setDesk("news");
        document.querySelector(".glob-desk")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }
    const countryCal = target.closest<HTMLElement>("[data-country-calendar]");
    if (countryCal?.dataset.countryCalendar) {
      const c = countryById.get(countryCal.dataset.countryCalendar);
      if (c) {
        ecoLive.setCurrency(c.currency);
        if (desk !== "calendar") setDesk("calendar");
        else paintDesk();
        document.querySelector(".glob-desk")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }
    const sessionRow = target.closest<HTMLElement>("[data-session-centre]");
    if (sessionRow?.dataset.sessionCentre) {
      selectCentre(sessionRow.dataset.sessionCentre);
      return;
    }
  };
  section.addEventListener("click", onClick);

  const onInput = (e: Event) => {
    const el = e.target as HTMLInputElement;
    if (el.matches("[data-news-search]")) {
      newsQuery = el.value;
      paintNewsList();
    }
  };
  const onChange = (e: Event) => {
    const el = e.target as HTMLSelectElement;
    if (el.matches("[data-news-region]")) {
      newsRegion = el.value;
      paintNewsList();
    }
  };
  section.addEventListener("input", onInput);
  section.addEventListener("change", onChange);

  /* ---------------- controls ---------------- */
  const onDocClick = (e: MouseEvent) => {
    if (!results || results.hidden) return;
    if (!(e.target as HTMLElement).closest(".glob-search")) results.hidden = true;
  };
  const onFullscreen = () => {
    if (fullBtn) fullBtn.textContent = document.fullscreenElement ? "EXIT FULL SCREEN" : "FULL SCREEN";
  };
  const onResizeSheet = () => {
    if (!isMobile()) closeSheet();
  };
  document.addEventListener("click", onDocClick);
  document.addEventListener("fullscreenchange", onFullscreen);
  window.addEventListener("resize", onResizeSheet);

  section.querySelectorAll<HTMLButtonElement>("[data-zoom-in]").forEach((b) =>
    b.addEventListener("click", () => globe?.zoomBy(0.86)),
  );
  section.querySelectorAll<HTMLButtonElement>("[data-zoom-out]").forEach((b) =>
    b.addEventListener("click", () => globe?.zoomBy(1.16)),
  );
  section.querySelector<HTMLButtonElement>("[data-reset]")?.addEventListener("click", () => {
    globe?.reset();
    clearSelection();
    autoRotate = true;
    if (rotateBtn) {
      rotateBtn.setAttribute("aria-pressed", "true");
      rotateBtn.textContent = "AUTO ROTATE";
    }
  });
  rotateBtn?.addEventListener("click", () => {
    autoRotate = !autoRotate;
    rotateBtn.setAttribute("aria-pressed", String(autoRotate));
    rotateBtn.textContent = autoRotate ? "AUTO ROTATE" : "PAUSED";
    globe?.setAutoRotate(autoRotate);
  });
  fullBtn?.addEventListener("click", () => {
    if (!stage) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.requestFullscreen?.().catch(() => {});
  });

  /* ---------------- external control (mobile navigation) ---------------- */
  let pendingMode: ModeId | null = null;
  const onExternalMode = (e: Event) => {
    const id = (e as CustomEvent<ModeId>).detail;
    if (!id) return;
    if (globe) setMode(id);
    else pendingMode = id;
  };
  window.addEventListener("akverse:global-mode", onExternalMode);

  /* ---------------- earth ---------------- */
  const io = new IntersectionObserver(
    (entries) => {
      if (entries[0]?.isIntersecting) {
        startGlobe();
        io.disconnect();
      }
    },
    { rootMargin: "500px 0px" },
  );
  io.observe(section);

  function startGlobe() {
    if (globeLoading || destroyed || !host) return;
    globeLoading = true;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    import("./globe")
      .then(({ createGlobe }) => {
        if (destroyed || !host) return;
        globe = createGlobe(host, {
          reducedMotion: reduced,
          onSelect: (id, kind) => {
            if (kind === "country" && historical.isActive()) historical.selectCountry(id);
            else if (kind === "country" && ipo.isActive()) ipo.selectCountry(id);
            else if (kind === "country") selectCountry(id);
            else if (kind === "centre") selectCentre(id);
            else if (kind === "commodity") {
              const parsed = id.split("-").pop();
              if (parsed) selectCommodity(parsed);
            }
          },
          onHoverCountry: (id, name) => {
            historical.setHover(id, name);
            ipo.setHover(id, name);
          },
          onReady: () => {
            loading?.remove();
            globe?.setMode(mode);
            if (reduced && rotateBtn) {
              autoRotate = false;
              rotateBtn.setAttribute("aria-pressed", "false");
              rotateBtn.textContent = "PAUSED";
            }
            if (mode === "heat") loadHeat();
            historical.onGlobeReady();
            ipo.onGlobeReady();
            if (pendingMode) {
              setMode(pendingMode);
              pendingMode = null;
            }
          },
          onError: () => {
            if (loading) loading.textContent = "EARTH TEXTURES UNAVAILABLE";
            if (fallback) fallback.hidden = false;
          },
        });
      })
      .catch((err) => {
        console.error("AKVERSE GLOBAL earth failed:", err);
        if (loading) loading.textContent = "EARTH VIEW UNAVAILABLE";
        if (fallback) fallback.hidden = false;
      });
  }

  /* ---------------- initial data ---------------- */
  paintDesk();
  paintDatabar();

  loadQuotes()
    .then((data) => {
      if (destroyed) return;
      quotes = data;
      paintOverview();
      paintDatabar();
      const fxLive = data.fxStatus === "connected";
      const cryptoLive = data.cryptoStatus === "connected";
      if (quoteStatus) {
        quoteStatus.textContent = `${fxLive ? "FX · EXCHANGERATE-API (DAILY FIX)" : "FX · NOT CONNECTED"} · ${
          cryptoLive ? "CRYPTO · COINGECKO (DELAYED)" : "CRYPTO · NOT CONNECTED"
        }`;
      }
      if (marketState) {
        marketState.textContent = fxLive || cryptoLive ? "PUBLIC DATA · DELAYED / DAILY" : "DATA SOURCE NOT CONNECTED";
        marketState.className = fxLive || cryptoLive ? "tag green" : "tag amber";
      }
    })
    .catch(() => {
      if (quoteStatus) quoteStatus.textContent = "PUBLIC DATA UNAVAILABLE · NOTHING IS ESTIMATED";
    });

  void refreshCommodities();
  void refreshIndices();
  if (!news) void refreshNews();
  if (!calendar) void refreshCalendar();

  const autoRefresh = window.setInterval(() => {
    if (document.hidden) return;
    void refreshNews();
    void refreshIndices();
  }, 10 * 60_000);

  return () => {
    destroyed = true;
    window.clearInterval(clockTimer);
    window.clearInterval(autoRefresh);
    io.disconnect();
    document.removeEventListener("fullscreenchange", onFullscreen);
    document.removeEventListener("click", onDocClick);
    window.removeEventListener("resize", onResizeSheet);
    window.removeEventListener("akverse:global-mode", onExternalMode);
    ecoLive.destroy();
    historical.destroy();
    ipo.destroy();
    section.removeEventListener("click", onClick);
    section.removeEventListener("input", onInput);
    section.removeEventListener("change", onChange);
    globe?.destroy();
    globe = null;
    void pendingMode;
  };
}
