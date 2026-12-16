/**
 * AKVERSE GLOBAL — GLOBAL IPO TRACKER interface.
 *
 * Reuses the existing 3D Earth and its country picking. Deal data comes from
 * the same-origin /api/ipo proxy: Nasdaq IPO calendar (United States), NSE
 * India (open and forthcoming issues), SEC EDGAR filings, Yahoo Finance chart
 * data and an IPO news feed. Nothing is estimated unless it is labelled.
 */

import type { GlobeHandle } from "./globe";
import { loadWbCountries } from "./providers";
import "./ipo.css";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

export type IpoDeal = {
  id: string;
  name: string;
  ticker: string;
  exchange: string;
  country: string;
  countryIso: string;
  countryIso2: string;
  market: string;
  currency: string;
  status: "listed" | "filed" | "withdrawn" | "upcoming" | "open";
  phase: string;
  priceLow: number | null;
  priceHigh: number | null;
  priceText: string;
  shares: number | null;
  offerValue: number | null;
  offerValueEstimated: boolean;
  issueType?: string;
  subscription?: number | null;
  openDate?: string;
  closeDate?: string;
  filedDate: string;
  pricedDate: string;
  withdrawDate: string;
  expectedDate: string;
  confirmed: boolean;
  source: string;
  sourceUrl: string;
};

type IpoMonth = {
  status: string;
  month: string;
  fetchedAt: string;
  source: string;
  sourceUrl: string;
  providerUpdated?: string;
  coverage?: string;
  message?: string;
  stale?: boolean;
  warning?: string;
  counts: { listed: number; filed: number; withdrawn: number; upcoming: number };
  deals: IpoDeal[];
};

type IpoIndia = {
  status: string;
  fetchedAt: string;
  source: string;
  sourceUrl: string;
  coverage?: string;
  message?: string;
  errors?: string[];
  deals: IpoDeal[];
};

type IpoOverview = {
  status: string;
  fetchedAt: string;
  year: number;
  monthsLoaded: number;
  partial?: boolean;
  failedMonths?: string[];
  source: string;
  coverage: string;
  totals: { listed: number; filed: number; withdrawn: number; upcoming: number; listedValue: number; listedWithValue: number; listedWithoutPrice: number };
  byMonth: { month: string; listed: number; filed: number; withdrawn: number; upcoming: number; listedValue: number }[];
  byExchange: Record<string, { listed: number; listedValue: number }>;
  byCountry: Record<string, { country: string; iso3: string; iso2: string; currency: string; listed: number; filed?: number; withdrawn?: number; upcoming?: number; open?: number; listedValue?: number; note: string }>;
};

type PxBar = { t: string; o: number | null; h: number | null; l: number | null; c: number; v: number | null };
type IpoPrice = {
  status: string;
  symbol: string;
  fetchedAt: string;
  source: string;
  sourceUrl?: string;
  currency?: string;
  exchange?: string;
  timezone?: string;
  regularMarketPrice?: number | null;
  regularMarketTime?: string;
  firstTradeDate?: string;
  truncated?: boolean;
  listing?: PxBar[];
  series?: PxBar[];
  message?: string;
};

type SecFiling = { form: string; date: string; title: string; url: string; indexUrl: string };
type IpoSec = {
  status: string;
  ticker: string;
  company?: string;
  cik?: string;
  sic?: string;
  filings?: SecFiling[];
  fetchedAt: string;
  source: string;
  sourceUrl?: string;
  message?: string;
};

type IpoNewsItem = {
  title: string;
  link: string;
  publisher: string;
  publisherUrl: string;
  published: string;
  summary: string;
  category: string;
  official: boolean;
  sourceType: "official" | "media";
  country: string;
  countryIso: string;
  countryIso2: string;
};

type IpoNewsBundle = {
  status: string;
  fetchedAt: string;
  source: string;
  note?: string;
  stale?: boolean;
  warning?: string;
  items: IpoNewsItem[];
};

type IpoTab = "calendar" | "deals" | "news" | "compare";
type IpoView = "present" | "history";

const STATUS_LABEL: Record<string, string> = {
  listed: "LISTED",
  filed: "FILED",
  withdrawn: "WITHDRAWN",
  upcoming: "UPCOMING",
  open: "OPEN",
};

const NEWS_CAT: Record<string, string> = {
  filing: "FILING",
  pricing: "PRICING",
  listing: "LISTING",
  withdrawal: "POSTPONED / WITHDRAWN",
  subscription: "SUBSCRIPTION",
  regulatory: "REGULATORY",
  other: "IPO NEWS",
};

const COUNTRY_LIST = [
  { iso3: "USA", name: "United States" },
  { iso3: "IND", name: "India" },
];

function flag(iso2: string): string {
  if (!iso2 || iso2.length !== 2) return "🌐";
  return String.fromCodePoint(...[...iso2.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

function fmtDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function fmtStamp(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
}

function relTime(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "time not supplied";
  const diff = Date.now() - t;
  if (diff < 0) return "scheduled";
  if (diff < 90_000) return "just now";
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)}h ago`;
  return `${Math.round(diff / 86_400_000)}d ago`;
}

function num(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

function money(n: number | null | undefined, currency = "USD"): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const sym = currency === "INR" ? "₹" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : "$";
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${sym}${(n / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sym}${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sym}${(n / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sym}${(n / 1e3).toFixed(1)}K`;
  return `${sym}${n.toFixed(2)}`;
}

function pct(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
}

function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

function monthShort(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
}

function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthOf(iso: string): string {
  return iso ? iso.slice(0, 7) : "";
}

function dealDate(d: IpoDeal): string {
  if (d.status === "listed") return d.pricedDate;
  if (d.status === "withdrawn") return d.withdrawDate || d.filedDate;
  if (d.status === "open") return d.openDate || d.closeDate || "";
  if (d.status === "upcoming") return d.expectedDate || d.openDate || "";
  return d.filedDate;
}

function lifecycle(d: IpoDeal): { label: string; done: boolean }[] {
  const steps = ["FILED", "PRICED", "LISTED"];
  if (d.status === "filed") return steps.map((s, i) => ({ label: s, done: i === 0 }));
  if (d.status === "upcoming") return steps.map((s, i) => ({ label: s, done: i === 0 }));
  if (d.status === "listed") return steps.map((s) => ({ label: s, done: true }));
  if (d.status === "withdrawn") return steps.map((s, i) => ({ label: s, done: i === 0 }));
  return steps.map((s) => ({ label: s, done: s === "FILED" }));
}

async function getIpoJson<T>(query: string): Promise<T> {
  const res = await fetch(`/api/ipo?${query}`, { headers: { accept: "application/json" } });
  const data = (await res.json()) as T;
  return data;
}

/** Country inference for news items without a country tag. */
function newsMatchesCountry(n: IpoNewsItem, iso3: string, name?: string): boolean {
  if (n.countryIso === iso3) return true;
  if (name && name.length > 3 && n.title.toLowerCase().includes(name.toLowerCase())) return true;
  if (iso3 === "USA") return /u\.s\.|united states|nasdaq|nyse|wall street/i.test(n.title);
  if (iso3 === "IND") return /india|nse|bse|sebi|rupee/i.test(n.title);
  return false;
}

function ipoEventList(deals: IpoDeal[], month: string): { date: string; label: string; status: string; deal: IpoDeal }[] {
  const out: { date: string; label: string; status: string; deal: IpoDeal }[] = [];
  for (const d of deals) {
    const push = (date: string, label: string, status: string) => {
      if (date && monthOf(date) === month) out.push({ date, label, status, deal: d });
    };
    if (d.status === "listed") push(d.pricedDate, "PRICED / LISTED", "listed");
    if (d.filedDate) push(d.filedDate, "FILED", "filed");
    if (d.status === "upcoming" && d.expectedDate) push(d.expectedDate, "EXPECTED PRICE", "upcoming");
    if (d.status === "withdrawn") push(d.withdrawDate, "WITHDRAWN", "withdrawn");
    if (d.status === "open") {
      push(d.openDate || "", "SUBSCRIPTION OPENS", "open");
      push(d.closeDate || "", "SUBSCRIPTION CLOSES", "open");
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function calendarSvg(year: number, monthNum: number, events: { date: string; label: string; status: string; deal: IpoDeal }[], selectedDeal: string | null): string {
  const first = new Date(Date.UTC(year, monthNum - 1, 1));
  const startDay = first.getUTCDay();
  const days = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const byDay = new Map<number, typeof events>();
  for (const ev of events) {
    const day = Number(ev.date.slice(8, 10));
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day)!.push(ev);
  }
  const cells: string[] = [];
  for (let i = 0; i < startDay; i++) cells.push(`<div class="ipo-cal-cell ipo-cal-blank"></div>`);
  for (let d = 1; d <= days; d++) {
    const list = byDay.get(d) ?? [];
    const today = new Date();
    const isToday = today.getUTCFullYear() === year && today.getUTCMonth() + 1 === monthNum && today.getUTCDate() === d;
    const items = list
      .slice(0, 4)
      .map(
        (ev) =>
          `<button type="button" class="ipo-cal-ev ipo-ev-${ev.status}${ev.deal.id === selectedDeal ? " is-on" : ""}" data-ipo-deal="${esc(ev.deal.id)}" title="${esc(ev.deal.name)} · ${esc(ev.label)}">${esc(ev.label.slice(0, 10))} · ${esc(ev.deal.ticker || ev.deal.name.slice(0, 14))}</button>`,
      )
      .join("");
    const more = list.length > 4 ? `<span class="ipo-cal-more">+${list.length - 4} more</span>` : "";
    cells.push(`<div class="ipo-cal-cell${isToday ? " is-today" : ""}"><span class="ipo-cal-day">${d}</span>${items}${more}</div>`);
  }
  return `<div class="ipo-cal">
    <div class="ipo-cal-head">${["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((d) => `<span>${d}</span>`).join("")}</div>
    <div class="ipo-cal-grid">${cells.join("")}</div>
  </div>`;
}

function performanceOf(deal: IpoDeal, px: IpoPrice | undefined) {
  if (!px || px.status !== "connected" || !px.series || !px.series.length) return null;
  const offer = deal.priceLow;
  const series = px.series;
  const listing = px.listing && px.listing.length ? px.listing : series.slice(0, 1);
  const listingDate = deal.pricedDate || listing[0].t;
  const day = listing.find((b) => b.t >= listingDate) ?? listing[0];
  const latest = series[series.length - 1];
  const current = px.regularMarketPrice ?? latest.c;
  const listingClose = day.c;
  const listingOpen = day.o;
  const pctOf = (from: number | null, to: number | null) => (from !== null && to !== null && from > 0 ? ((to - from) / from) * 100 : null);
  const high = Math.max(...listing.map((b) => b.h ?? b.c), ...series.map((b) => b.h ?? b.c));
  const low = Math.min(...listing.map((b) => b.l ?? b.c), ...series.map((b) => b.l ?? b.c));
  const lastDate = Date.parse(`${latest.t}T00:00:00Z`);
  const closeOnOrBefore = (targetMs: number): number | null => {
    let found: number | null = null;
    for (const b of series) {
      if (Date.parse(`${b.t}T00:00:00Z`) <= targetMs) found = b.c;
      else break;
    }
    return found;
  };
  const periods: { label: string; pct: number | null }[] = [
    { label: "1 DAY", pct: pctOf(listingClose, current) },
    { label: "1 WEEK", pct: pctOf(closeOnOrBefore(lastDate - 7 * 86_400_000), current) },
    { label: "1 MONTH", pct: pctOf(closeOnOrBefore(lastDate - 30 * 86_400_000), current) },
    { label: "3 MONTHS", pct: pctOf(closeOnOrBefore(lastDate - 91 * 86_400_000), current) },
    { label: "6 MONTHS", pct: pctOf(closeOnOrBefore(lastDate - 182 * 86_400_000), current) },
    { label: "1 YEAR", pct: pctOf(closeOnOrBefore(lastDate - 365 * 86_400_000), current) },
    { label: "ALL AVAILABLE", pct: pctOf(listingClose, current) },
  ];
  return {
    offer,
    listingOpen,
    listingClose,
    current,
    listingDayReturn: pctOf(offer, listingClose),
    sinceOfferReturn: pctOf(offer, current),
    high,
    low,
    volume: day.v,
    dayDate: day.t,
    periods,
  };
}

function priceSparkline(px: IpoPrice | undefined): string {
  if (!px || px.status !== "connected" || !px.series || px.series.length < 3) return "";
  const bars = px.series;
  const W = 420;
  const H = 110;
  const closes = bars.map((b) => b.c);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const span = max - min || 1;
  const pts = closes
    .map((c, i) => `${((i / (closes.length - 1)) * W).toFixed(1)},${(H - 8 - ((c - min) / span) * (H - 16)).toFixed(1)}`)
    .join(" ");
  return `<div class="ipo-spark">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Daily closing price since listing">
      <polyline points="${pts}" fill="none" stroke="#00E676" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
      <line x1="0" x2="${W}" y1="${H - 8}" y2="${H - 8}" stroke="rgba(191,197,202,0.18)" stroke-width="1" />
    </svg>
    <div class="ipo-spark-meta"><span>${fmtDate(bars[0].t)}</span><span>${bars.length} daily closes · low ${min.toFixed(2)} · high ${max.toFixed(2)}</span><span>${fmtDate(bars[bars.length - 1].t)}</span></div>
  </div>`;
}

export function ipoMarkup(): string {
  return `
  <div class="ipo-shell" data-ipo-shell hidden>
    <div class="ipo-brand">
      <div class="eyebrow">GLOBAL IPO TRACKER</div>
      <div class="ipo-title">NEW LISTINGS, <em>TRACKED TO THE SOURCE</em></div>
    </div>
    <div class="ipo-find">
      <div class="ipo-find-row">
        <input id="ipo-search" type="search" data-ipo-search autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="ipo-results" aria-label="Search IPOs"
          placeholder="Search company, ticker, country, exchange or year…" />
        <button class="ipo-btn" type="button" data-ipo-search-clear>RESET</button>
      </div>
      <div class="ipo-results" id="ipo-results" data-ipo-results hidden></div>
    </div>
    <div class="ipo-viewtoggle" role="group" aria-label="IPO tracker period">
      <button class="ipo-btn" type="button" data-ipo-view="present" aria-pressed="true">PRESENT IPOs</button>
      <button class="ipo-btn" type="button" data-ipo-view="history" aria-pressed="false">HISTORY 1999 →</button>
    </div>
    <button class="ipo-present" type="button" data-ipo-present>PRESENT MODE</button>
    <div class="ipo-stats" data-ipo-stats><span class="ipo-muted">LOADING VERIFIED IPO DATA…</span></div>
  </div>

  <aside class="ipo-controls glob-col" data-ipo-controls hidden aria-label="IPO filters">
    <div class="glob-panel-title">IPO FILTERS</div>
    <label class="ipo-label" for="ipo-f-status">STATUS</label>
    <select class="glob-select ipo-full" id="ipo-f-status" data-ipo-filter="status">
      <option value="all">All statuses</option>
      <option value="listed">Listed / priced</option>
      <option value="open">Open subscription</option>
      <option value="upcoming">Upcoming</option>
      <option value="filed">Filed</option>
      <option value="withdrawn">Withdrawn</option>
    </select>
    <label class="ipo-label" for="ipo-f-country">COUNTRY</label>
    <select class="glob-select ipo-full" id="ipo-f-country" data-ipo-filter="country">
      <option value="all">All covered countries</option>
      <option value="USA">🇺🇸 United States</option>
      <option value="IND">🇮🇳 India</option>
    </select>
    <label class="ipo-label" for="ipo-f-exchange">EXCHANGE</label>
    <select class="glob-select ipo-full" id="ipo-f-exchange" data-ipo-filter="exchange">
      <option value="all">All exchanges</option>
    </select>
    <div class="glob-panel-title ipo-gap">DATE</div>
    <div data-ipo-date></div>
    <div class="glob-panel-title ipo-gap">EARTH LAYER</div>
    <div class="ipo-earth-note" data-ipo-earth-note>
      <span><i class="ipo-dot ipo-dot-us"></i>UNITED STATES · IPOs on the Nasdaq calendar</span>
      <span><i class="ipo-dot ipo-dot-in"></i>INDIA · NSE open and forthcoming issues</span>
      <span><i class="ipo-dot ipo-dot-grey"></i>GREY · no live deal feed connected</span>
    </div>
    <div class="glob-panel-title ipo-gap">COVERAGE</div>
    <p class="ipo-fine" data-ipo-coverage>Loading coverage…</p>
    <div class="glob-panel-title ipo-gap">DATA FRESHNESS</div>
    <p class="ipo-fine" data-ipo-freshness>Waiting for the first sync…</p>
  </aside>

  <aside class="ipo-side glob-col" data-ipo-side hidden aria-label="IPO details"></aside>

  <div class="ipo-tooltip" data-ipo-tooltip hidden></div>

  <div class="ipo-bottom" data-ipo-bottom hidden>
    <div class="ipo-bottom-head">
      <div class="ipo-tabs" role="tablist" aria-label="IPO tracker views">
        <button class="ipo-tab" type="button" role="tab" data-ipo-tab="calendar" aria-selected="true">CALENDAR</button>
        <button class="ipo-tab" type="button" role="tab" data-ipo-tab="deals" aria-selected="false">DEALS</button>
        <button class="ipo-tab" type="button" role="tab" data-ipo-tab="news" aria-selected="false">IPO NEWS</button>
        <button class="ipo-tab" type="button" role="tab" data-ipo-tab="compare" aria-selected="false">COMPARE</button>
      </div>
      <div class="ipo-statusbar" data-ipo-statusbar></div>
    </div>
    <div class="ipo-bottom-body" data-ipo-bottom-body></div>
  </div>`;
}

type IpoSyncInfo = {
  status: string;
  db?: boolean;
  cron?: { lastRun?: string; stage?: string; summary?: string[] } | null;
  counts?: { deals?: number; events?: number; news?: number; logs?: number };
};

export type IpoController = {
  activate: () => void;
  deactivate: () => void;
  isActive: () => boolean;
  selectCountry: (iso3: string, name?: string) => void;
  setHover: (id: string | null, name?: string) => void;
  onGlobeReady: () => void;
  destroy: () => void;
};

type IpoDeps = {
  section: HTMLElement;
  getGlobe: () => GlobeHandle | null;
  onPresent: () => void;
};

export function createIpo(opts: IpoDeps): IpoController {
  const shell = opts.section.querySelector<HTMLElement>("[data-ipo-shell]");
  const controls = opts.section.querySelector<HTMLElement>("[data-ipo-controls]");
  const side = opts.section.querySelector<HTMLElement>("[data-ipo-side]");
  const bottom = opts.section.querySelector<HTMLElement>("[data-ipo-bottom]");
  const tooltip = opts.section.querySelector<HTMLElement>("[data-ipo-tooltip]");
  const stats = opts.section.querySelector<HTMLElement>("[data-ipo-stats]");
  const dateHost = opts.section.querySelector<HTMLElement>("[data-ipo-date]");
  const coverageEl = opts.section.querySelector<HTMLElement>("[data-ipo-coverage]");
  const freshnessEl = opts.section.querySelector<HTMLElement>("[data-ipo-freshness]");
  const statusbar = opts.section.querySelector<HTMLElement>("[data-ipo-statusbar]");
  const bottomBody = opts.section.querySelector<HTMLElement>("[data-ipo-bottom-body]");
  const search = opts.section.querySelector<HTMLInputElement>("[data-ipo-search]");
  const results = opts.section.querySelector<HTMLElement>("[data-ipo-results]");

  const now = new Date();
  const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const currentYear = now.getUTCFullYear();
  const FIRST_ARCHIVE_YEAR = 2000;

  let active = false;
  let disposed = false;
  let view: IpoView = "present";
  let month = currentMonth;
  let histYear = currentYear;
  let tab: IpoTab = "calendar";
  let selectedDealId: string | null = null;
  let selectedCountry: { iso3: string; name: string; iso2: string } | null = null;
  const countryMeta = new Map<string, { name: string; iso2: string }>();
  let countryMetaLoading = false;
  let filterStatus = "all";
  let filterCountry = "all";
  let filterExchange = "all";
  let query = "";
  let compare: string[] = [];
  let autoTimer = 0;

  const months = new Map<string, IpoMonth>();
  const loadingMonths = new Set<string>();
  const loadedYears = new Set<number>();
  let india: IpoIndia | null = null;
  let indiaLoading = false;
  let overview: IpoOverview | null = null;
  let syncInfo: IpoSyncInfo | null = null;
  let syncLoading = false;
  let overviewLoading = false;
  let news: IpoNewsBundle | null = null;
  let newsLoading = false;
  let yearProgress = "";
  const pxCache = new Map<string, IpoPrice>();
  const pxLoading = new Set<string>();
  const pxError = new Set<string>();
  const secCache = new Map<string, IpoSec>();
  const secLoading = new Set<string>();
  const secError = new Set<string>();

  /* ---------------- data loading ---------------- */

  async function loadMonth(key: string, force = false): Promise<void> {
    if (loadingMonths.has(key)) return;
    if (!force && months.has(key)) return;
    loadingMonths.add(key);
    try {
      const data = await getIpoJson<IpoMonth>(`view=calendar&month=${key}`);
      if (disposed) return;
      months.set(key, data);
    } catch {
      if (!months.has(key)) {
        months.set(key, {
          status: "unavailable",
          month: key,
          fetchedAt: new Date().toISOString(),
          source: "Nasdaq IPO calendar (EDGAR Online data)",
          sourceUrl: "https://www.nasdaq.com/market-activity/ipos",
          message: "The request failed before it reached the provider.",
          counts: { listed: 0, filed: 0, withdrawn: 0, upcoming: 0 },
          deals: [],
        });
      }
    } finally {
      loadingMonths.delete(key);
      overview = buildLocalOverview();
      if (active) paintAll();
    }
  }

  async function loadIndia(force = false): Promise<void> {
    if (indiaLoading) return;
    if (india && !force) return;
    indiaLoading = true;
    try {
      const data = await getIpoJson<IpoIndia>("view=india");
      if (disposed) return;
      india = data;
    } catch {
      if (!india) {
        india = { status: "unavailable", fetchedAt: new Date().toISOString(), source: "NSE India — current and forthcoming IPO issues", sourceUrl: "https://www.nseindia.com/market-data/all-upcoming-issues-ipo", message: "NSE request failed.", deals: [] };
      }
    } finally {
      indiaLoading = false;
      overview = buildLocalOverview();
      if (active) {
        applyGlobe();
        paintAll();
      }
    }
  }

  function ytdMonths(): string[] {
    const out: string[] = [];
    for (let m = 1; m <= now.getUTCMonth() + 1; m++) out.push(`${currentYear}-${String(m).padStart(2, "0")}`);
    return out;
  }

  /** The year-to-date overview is aggregated in the browser from the monthly
   *  calendar responses. One request per month keeps every worker call small,
   *  and a month that fails is shown as partial instead of being counted. */
  function buildLocalOverview(): IpoOverview | null {
    const keys = ytdMonths();
    const totals = { listed: 0, filed: 0, withdrawn: 0, upcoming: 0, listedValue: 0, listedWithValue: 0, listedWithoutPrice: 0 };
    const byMonth: IpoOverview["byMonth"] = [];
    const byExchange: IpoOverview["byExchange"] = {};
    const seen = new Set<string>();
    const failedMonths: string[] = [];
    let answered = 0;
    let fetchedAt = "";
    for (const key of keys) {
      const r = months.get(key);
      if (!r) {
        failedMonths.push(key);
        continue;
      }
      if (r.status !== "connected") {
        failedMonths.push(key);
        continue;
      }
      answered += 1;
      if (r.fetchedAt > fetchedAt) fetchedAt = r.fetchedAt;
      const row = { month: key, listed: 0, filed: 0, withdrawn: 0, upcoming: 0, listedValue: 0 };
      for (const d of r.deals) {
        const dk = `${d.status}:${d.id}`;
        if (seen.has(dk)) continue;
        seen.add(dk);
        if (d.status === "listed") {
          row.listed += 1;
          totals.listed += 1;
          if (d.offerValue !== null) {
            row.listedValue += d.offerValue;
            totals.listedValue += d.offerValue;
            totals.listedWithValue += 1;
          } else {
            totals.listedWithoutPrice += 1;
          }
          const ex = d.exchange || "Other";
          if (!byExchange[ex]) byExchange[ex] = { listed: 0, listedValue: 0 };
          byExchange[ex].listed += 1;
          if (d.offerValue !== null) byExchange[ex].listedValue += d.offerValue;
        } else if (d.status === "filed") {
          row.filed += 1;
          totals.filed += 1;
        } else if (d.status === "withdrawn") {
          row.withdrawn += 1;
          totals.withdrawn += 1;
        } else if (d.status === "upcoming") {
          row.upcoming += 1;
          totals.upcoming += 1;
        }
      }
      byMonth.push(row);
    }
    if (!Object.keys(months).length && !india) return null;
    const partial = failedMonths.length > 0 || months.size < keys.length;
    const byCountry: IpoOverview["byCountry"] = {
      USA: {
        country: "United States",
        iso3: "USA",
        iso2: "US",
        currency: "USD",
        listed: totals.listed,
        filed: totals.filed,
        withdrawn: totals.withdrawn,
        upcoming: totals.upcoming,
        listedValue: totals.listedValue,
        note: "Nasdaq IPO calendar. Listed value is the sum of deals with a disclosed offer amount.",
      },
      IND: {
        country: "India",
        iso3: "IND",
        iso2: "IN",
        currency: "INR",
        open: (india?.deals ?? []).filter((d) => d.status === "open").length,
        upcoming: (india?.deals ?? []).filter((d) => d.status === "upcoming").length,
        listed: 0,
        note: "NSE current and forthcoming issues only. Priced and listed Indian IPOs are not covered by this feed.",
      },
    };
    return {
      status: answered || india ? "connected" : "unavailable",
      fetchedAt: fetchedAt || india?.fetchedAt || new Date().toISOString(),
      year: currentYear,
      monthsLoaded: answered,
      failedMonths,
      partial,
      source: "Nasdaq IPO calendar (EDGAR Online data); NSE India — current and forthcoming IPO issues",
      coverage:
        "Live deal data covers United States listings and open or forthcoming NSE India issues. Other markets appear in the news feed only." +
        (partial ? ` ${failedMonths.length || 1} month(s) did not answer yet, so the year-to-date totals exclude them.` : ""),
      totals,
      byMonth,
      byExchange,
      byCountry,
    };
  }

  async function loadOverview(force = false): Promise<void> {
    if (overviewLoading) return;
    const pending = ytdMonths().filter((k) => {
      const m = months.get(k);
      return !m || m.status !== "connected";
    });
    void force;
    if (!pending.length) {
      overview = buildLocalOverview();
      if (active) paintAll();
      return;
    }
    overviewLoading = true;
    try {
      for (let i = 0; i < pending.length; i += 2) {
        await Promise.all(pending.slice(i, i + 2).map((k) => loadMonth(k, force)));
        if (disposed) return;
        overview = buildLocalOverview();
        if (active) {
          applyGlobe();
          paintAll();
        }
        await new Promise((resolve) => window.setTimeout(resolve, 150));
      }
    } finally {
      overviewLoading = false;
      overview = buildLocalOverview();
      if (active) {
        applyGlobe();
        paintAll();
      }
    }
  }

  async function loadNews(force = false): Promise<void> {
    if (newsLoading) return;
    if (news && !force) return;
    newsLoading = true;
    try {
      const data = await getIpoJson<IpoNewsBundle>("view=news");
      if (disposed) return;
      news = data;
    } catch {
      if (!news) {
        news = { status: "unavailable", fetchedAt: new Date().toISOString(), source: "IPO news feed", items: [] };
      }
    } finally {
      newsLoading = false;
      if (active) paintAll();
    }
  }

  async function loadYear(year: number, force = false): Promise<void> {
    if (loadedYears.has(year) && !force) return;
    const keys = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
    const pending = keys.filter((k) => force || !months.has(k) || months.get(k)?.status !== "connected");
    if (!pending.length) {
      loadedYears.add(year);
      return;
    }
    loadedYears.add(year);
    let done = 0;
    yearProgress = `Loading ${year} archive · 0 / ${pending.length} months`;
    if (active) paintControls();
    for (let i = 0; i < pending.length; i += 3) {
      await Promise.all(pending.slice(i, i + 3).map((k) => loadMonth(k, force)));
      done += Math.min(3, pending.length - i);
      yearProgress = `Loading ${year} archive · ${Math.min(done, pending.length)} / ${pending.length} months`;
      if (active) paintControls();
    }
    yearProgress = "";
    if (active) paintAll();
  }

  async function ensurePx(deal: IpoDeal): Promise<void> {
    if (!deal.ticker || pxCache.has(deal.ticker) || pxLoading.has(deal.ticker)) return;
    if (deal.status !== "listed") return;
    pxLoading.add(deal.ticker);
    pxError.delete(deal.ticker);
    try {
      const from = deal.pricedDate || "";
      const data = await getIpoJson<IpoPrice>(`view=px&symbol=${encodeURIComponent(deal.ticker)}&from=${encodeURIComponent(from)}`);
      if (disposed) return;
      pxCache.set(deal.ticker, data);
    } catch {
      pxError.add(deal.ticker);
    } finally {
      pxLoading.delete(deal.ticker);
      if (active) paintSide();
      if (active && tab === "compare") paintBottom();
    }
  }

  async function ensureSec(deal: IpoDeal): Promise<void> {
    if (!deal.ticker || secCache.has(deal.ticker) || secLoading.has(deal.ticker)) return;
    if (deal.countryIso !== "USA") return;
    secLoading.add(deal.ticker);
    secError.delete(deal.ticker);
    try {
      const data = await getIpoJson<IpoSec>(`view=sec&ticker=${encodeURIComponent(deal.ticker)}`);
      if (disposed) return;
      secCache.set(deal.ticker, data);
    } catch {
      secError.add(deal.ticker);
    } finally {
      secLoading.delete(deal.ticker);
      if (active) paintSide();
    }
  }

  /* ---------------- derived lists ---------------- */

  function allLoadedDeals(): IpoDeal[] {
    const out: IpoDeal[] = [];
    const seen = new Set<string>();
    const push = (d: IpoDeal) => {
      if (seen.has(d.id)) return;
      seen.add(d.id);
      out.push(d);
    };
    for (const m of months.values()) m.deals.forEach(push);
    if (view === "present") india?.deals.forEach(push);
    else if (india && month === currentMonth) india.deals.forEach(push);
    return out;
  }

  function dealsForCurrentView(): IpoDeal[] {
    let list: IpoDeal[] = [];
    if (view === "history") {
      for (let m = 1; m <= 12; m++) {
        const key = `${histYear}-${String(m).padStart(2, "0")}`;
        const holder = months.get(key);
        if (holder) list.push(...holder.deals);
      }
    } else {
      const holder = months.get(month);
      if (holder) list.push(...holder.deals);
      if (month === currentMonth) list.push(...(india?.deals ?? []));
    }
    const q = query.trim().toLowerCase();
    list = list.filter((d) => {
      if (filterStatus !== "all" && d.status !== filterStatus) return false;
      if (filterCountry !== "all" && d.countryIso !== filterCountry) return false;
      if (filterExchange !== "all" && d.exchange !== filterExchange) return false;
      if (q) {
        const hay = `${d.name} ${d.ticker} ${d.exchange} ${d.country} ${d.status} ${dealDate(d)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return list.sort((a, b) => dealDate(b).localeCompare(dealDate(a)));
  }

  function selectedDeal(): IpoDeal | null {
    if (!selectedDealId) return null;
    return allLoadedDeals().find((d) => d.id === selectedDealId) ?? null;
  }

  function findDeal(id: string): IpoDeal | null {
    return allLoadedDeals().find((d) => d.id === id) ?? null;
  }

  /** Country names and flags for every country on the Earth (World Bank metadata). */
  function ensureCountryMeta(): void {
    if (countryMeta.size || countryMetaLoading) return;
    countryMetaLoading = true;
    loadWbCountries()
      .then((res) => {
        if (disposed) return;
        for (const c of res.countries) {
          if (c.iso3) countryMeta.set(c.iso3, { name: c.name, iso2: c.iso2 || "" });
        }
        if (selectedCountry) {
          const meta = countryMeta.get(selectedCountry.iso3);
          if (meta) selectedCountry = { ...selectedCountry, name: meta.name, iso2: meta.iso2 };
          if (active) paintAll();
        }
      })
      .catch(() => {
        /* keep the ISO code as the label when metadata is unavailable */
      })
      .finally(() => {
        countryMetaLoading = false;
      });
  }

  function ensureCountryDeals(iso3: string): void {
    if (iso3 === "IND") {
      void loadIndia();
      return;
    }
    if (iso3 === "USA") {
      // The overview months and the visible month are already requested on activation.
      if (view === "present") void loadMonth(month);
    }
  }

  /* ---------------- Earth ---------------- */

  function heatColors(): Record<string, string | null> | null {
    const usa = allLoadedDeals().filter((d) => d.countryIso === "USA" && d.status === "listed").length;
    const colors: Record<string, string | null> = {};
    if (overview?.status === "connected" || month) {
      colors.USA = usa > 0 ? "#00E676" : "#2f5a4b";
      colors.IND = india?.deals.length ? "#0f8f58" : "#2f5a4b";
    }
    return colors;
  }

  function applyGlobe(): void {
    const g = opts.getGlobe();
    if (!g) return;
    g.setMode("ipo");
    g.setHistory(true);
    g.setSelectedCountry(selectedCountry?.iso3 ?? null);
    g.setHeatColors(heatColors());
  }

  async function loadSyncInfo(): Promise<void> {
    if (syncLoading) return;
    syncLoading = true;
    try {
      const data = await getIpoJson<IpoSyncInfo>("view=sync");
      if (disposed) return;
      syncInfo = data;
    } catch {
      /* background sync status is optional */
    } finally {
      syncLoading = false;
      if (active) paintAll();
    }
  }

  function activate(): void {
    active = true;
    opts.section.classList.add("ipo-mode");
    if (shell) shell.hidden = false;
    if (controls) controls.hidden = false;
    if (side) side.hidden = false;
    if (bottom) bottom.hidden = false;
    applyGlobe();
    ensureCountryMeta();
    paintAll();
    void loadOverview();
    void loadIndia();
    void loadNews();
    void loadSyncInfo();
    if (view === "history") void loadYear(histYear);
    else void loadMonth(month);
    window.clearInterval(autoTimer);
    autoTimer = window.setInterval(() => {
      if (!active || document.hidden) return;
      void refreshLive();
    }, 120_000);
  }

  function deactivate(): void {
    active = false;
    opts.section.classList.remove("ipo-mode");
    if (shell) shell.hidden = true;
    if (controls) controls.hidden = true;
    if (side) side.hidden = true;
    if (bottom) bottom.hidden = true;
    if (tooltip) tooltip.hidden = true;
    window.clearInterval(autoTimer);
    const g = opts.getGlobe();
    g?.setHistory(false);
    g?.setSelectedCountry(null);
    g?.setHeatColors(null);
  }

  async function refreshLive(): Promise<void> {
    if (!active) return;
    if (view === "present") await loadMonth(month, true);
    await loadIndia(true);
    await loadNews(true);
    await loadOverview(true);
  }

  /* ---------------- painting ---------------- */

  function paintStats(): void {
    if (!stats) return;
    const ov = overview;
    const us = ov?.byCountry?.USA;
    const ind = india?.deals ?? [];
    const chips: string[] = [];
    if (us) {
      chips.push(`<span class="ipo-stat"><b>${us.listed}</b><i>US IPOs PRICED ${ov?.year ?? currentYear} YTD</i></span>`);
      chips.push(`<span class="ipo-stat"><b>${money(us.listedValue)}</b><i>US OFFER VALUE, DEALS WITH DISCLOSED AMOUNT</i></span>`);
      chips.push(`<span class="ipo-stat"><b>${us.upcoming ?? 0}</b><i>US EXPECTED PRICINGS · THIS MONTH</i></span>`);
      chips.push(`<span class="ipo-stat"><b>${us.withdrawn ?? 0}</b><i>US WITHDRAWN ${ov?.year ?? currentYear} YTD</i></span>`);
    }
    chips.push(`<span class="ipo-stat"><b>${ind.filter((d) => d.status === "open").length}</b><i>INDIA OPEN NOW (NSE)</i></span>`);
    chips.push(`<span class="ipo-stat"><b>${ind.filter((d) => d.status === "upcoming").length}</b><i>INDIA FORTHCOMING (NSE)</i></span>`);
    const dtLine = view === "history"
      ? `US ARCHIVE · ${histYear} · ${dealsForCurrentView().length} deals loaded`
      : `VIEWING ${monthLabel(month).toUpperCase()}`;
    const partial = overview?.partial
      ? `<span class="ipo-stats-caption ipo-warn">PARTIAL DATA · ${esc(String((overview.failedMonths ?? []).length))} MONTH(S) DID NOT ANSWER · TOTALS EXCLUDE THEM · REFRESH TO RETRY</span>`
      : "";
    stats.innerHTML = `<span class="ipo-stats-caption">${esc(dtLine)}</span>${chips.join("")}${partial}`;
  }

  function paintControls(): void {
    if (!controls) return;
    const statusSel = controls.querySelector<HTMLSelectElement>('[data-ipo-filter="status"]');
    if (statusSel) statusSel.value = filterStatus;
    const countrySel = controls.querySelector<HTMLSelectElement>('[data-ipo-filter="country"]');
    if (countrySel) countrySel.value = filterCountry;
    const exSel = controls.querySelector<HTMLSelectElement>('[data-ipo-filter="exchange"]');
    if (exSel) {
      const exchanges = Array.from(new Set(allLoadedDeals().map((d) => d.exchange).filter(Boolean))).sort();
      const opts2 = ["all", ...exchanges];
      exSel.innerHTML = opts2.map((e) => `<option value="${esc(e)}">${e === "all" ? "All exchanges" : esc(e)}</option>`).join("");
      exSel.value = opts2.includes(filterExchange) ? filterExchange : "all";
      if (filterExchange !== exSel.value) filterExchange = exSel.value;
    }
    if (dateHost) {
      if (view === "present") {
        dateHost.innerHTML = `
          <div class="ipo-month-nav">
            <button class="ipo-btn" type="button" data-ipo-month="-1" aria-label="Previous month">←</button>
            <b>${esc(monthLabel(month))}</b>
            <button class="ipo-btn" type="button" data-ipo-month="1" aria-label="Next month">→</button>
          </div>
          <button class="ipo-btn ipo-full-btn" type="button" data-ipo-jump-month>JUMP TO ${esc(monthLabel(currentMonth))}</button>
          <p class="ipo-fine">Open and forthcoming NSE India issues appear under ${esc(monthLabel(currentMonth))}.</p>`;
      } else {
        const years: number[] = [];
        for (let y = currentYear; y >= FIRST_ARCHIVE_YEAR; y--) years.push(y);
        const monthOpts = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"))
          .map((mm) => `<option value="${mm}"${`${histYear}-${mm}` === month ? " selected" : ""}>${esc(monthShort(`${histYear}-${mm}`))}</option>`)
          .join("");
        dateHost.innerHTML = `
          <label class="ipo-label" for="ipo-year">ARCHIVE YEAR (US CALENDAR)</label>
          <select class="glob-select ipo-full" id="ipo-year" data-ipo-year>
            ${years.map((y) => `<option value="${y}"${y === histYear ? " selected" : ""}>${y}</option>`).join("")}
          </select>
          <label class="ipo-label" for="ipo-month">MONTH</label>
          <select class="glob-select ipo-full" id="ipo-month" data-ipo-month-select>${monthOpts}</select>
          <p class="ipo-fine">${esc(yearProgress || `Archived US IPO calendar for ${histYear}. Choose any year back to ${FIRST_ARCHIVE_YEAR}.`)}</p>`;
      }
    }
    if (coverageEl) {
      if (overview) {
        coverageEl.innerHTML = `${esc(overview.coverage)}<br /><br />India: ${esc(india?.coverage ?? "NSE current and forthcoming issues.")}<br /><br />No deal feed is connected for other countries. Their news still appears in the feed.`;
      } else {
        coverageEl.textContent = "Loading coverage notes…";
      }
    }
    if (freshnessEl) {
      const cal = months.get(month) ?? months.get(currentMonth);
      const lines: string[] = [];
      if (overview) lines.push(`Overview built: ${esc(fmtStamp(overview.fetchedAt))}`);
      if (cal) lines.push(`Calendar ${esc(cal.month)}: ${cal.status === "connected" ? esc(fmtStamp(cal.fetchedAt)) : "UNAVAILABLE"}${cal.stale ? ` · STALE (last verified ${esc(fmtStamp(cal.fetchedAt))})` : ""}`);
      if (overview?.partial) lines.push(`Overview: ${overview.monthsLoaded} months loaded, ${(overview.failedMonths ?? []).length} failed`);
      if (india) lines.push(`NSE India: ${india.status === "connected" ? esc(fmtStamp(india.fetchedAt)) : "UNAVAILABLE"}`);
      if (news) lines.push(`News: ${news.status === "connected" ? esc(fmtStamp(news.fetchedAt)) : "UNAVAILABLE"}${news.stale ? " · STALE (media feeds did not answer)" : ""}`);
      if (syncInfo && syncInfo.db) {
        const c = syncInfo.counts ?? {};
        const stored = `stored copy: ${c.deals ?? 0} deals, ${c.events ?? 0} calendar events, ${c.news ?? 0} headlines`;
        lines.push(syncInfo.cron?.lastRun ? `Background sync: ${esc(fmtStamp(syncInfo.cron.lastRun))} · ${stored}` : `Background sync: no scheduled run yet · ${stored}`);
      }
      lines.push("Auto-refresh: every 2 minutes while this page is open.");
      freshnessEl.innerHTML = lines.join("<br />");
    }
  }

  function statusTag(d: IpoDeal): string {
    return `<span class="ipo-st ipo-st-${d.status}">${esc(STATUS_LABEL[d.status] ?? d.status)}</span>`;
  }

  function sourceLink(d: IpoDeal): string {
    return `<a class="ipo-link" href="${esc(d.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(d.source)} ↗</a>`;
  }

  function paintSide(): void {
    if (!side) return;
    if (selectedCountry && !selectedDeal()) {
      paintCountrySide();
      return;
    }
    const d = selectedDeal();
    if (!d) {
      const ov = overview;
      side.innerHTML = `
        <div class="glob-panel-title">IPO PROFILE</div>
        <div class="ipo-empty">
          <b>SELECT A COMPANY OR A COUNTRY</b>
          <p>Pick an IPO in the calendar or the deals list, search above, or click a country on the Earth. The profile shows the offering record, listing performance and official filings.</p>
          ${ov ? `<p class="ipo-fine">${esc(ov.coverage)}</p>` : ""}
        </div>`;
      return;
    }
    const px = pxCache.get(d.ticker);
    const sec = secCache.get(d.ticker);
    const perf = performanceOf(d, px);
    if (d.status === "listed" && d.ticker && !px && !pxError.has(d.ticker)) void ensurePx(d);
    if (d.countryIso === "USA" && d.ticker && !sec && !secError.has(d.ticker)) void ensureSec(d);

    const steps = lifecycle(d)
      .map((s) => `<span class="ipo-step${s.done ? " is-done" : ""}">${esc(s.label)}</span>`)
      .join(`<i class="ipo-step-sep">→</i>`);

    const facts: [string, string][] = [
      ["Country", `${flag(d.countryIso2)} ${esc(d.country)}`],
      ["Exchange", esc(d.exchange || "Not assigned")],
      ["Ticker", d.ticker ? `<b>${esc(d.ticker)}</b>` : "Not yet assigned"],
      ["IPO type", esc(d.issueType || "Not supplied by this feed")],
      ["Price band / final price", esc(d.priceText)],
      ["Shares offered", num(d.shares)],
      ["Offer size", `${money(d.offerValue, d.currency)}${d.offerValueEstimated ? ` <i class="ipo-est">estimated at upper band</i>` : ""}`],
      ["Reporting currency", esc(d.currency)],
      ["Listing / priced date", d.pricedDate ? esc(fmtDate(d.pricedDate)) : "—"],
      ["Filed date", d.filedDate ? esc(fmtDate(d.filedDate)) : "—"],
      ["Subscription opens", d.openDate ? esc(fmtDate(d.openDate)) : "—"],
      ["Subscription closes", d.closeDate ? esc(fmtDate(d.closeDate)) : "—"],
      ["Expected pricing", d.expectedDate ? esc(fmtDate(d.expectedDate)) : "—"],
      ["Withdrawn", d.withdrawDate ? esc(fmtDate(d.withdrawDate)) : "—"],
      ["Total subscription", d.subscription !== undefined && d.subscription !== null ? `${d.subscription.toFixed(2)}×` : "—"],
      ["Date status", d.confirmed ? "Confirmed in source feed" : "Expected / not yet confirmed"],
    ];

    side.innerHTML = `
      <div class="ipo-profile-head">
        <div class="ipo-profile-kicker">${flag(d.countryIso2)} ${esc(d.country)} · ${esc(d.exchange || "Exchange not set")}</div>
        <h3 class="ipo-profile-name">${esc(d.name)}</h3>
        <div class="ipo-profile-tags">${statusTag(d)}${d.ticker ? `<span class="ipo-tag">${esc(d.ticker)}</span>` : ""}${selectedCountry ? `<button class="ipo-link" type="button" data-ipo-clear-country>← ${esc(selectedCountry.name)} overview</button>` : ""}</div>
        <div class="ipo-steps">${steps}</div>
      </div>
      <div class="ipo-facts">${facts.map(([k, v]) => `<div><span>${esc(k)}</span><b>${v}</b></div>`).join("")}</div>

      <div class="ipo-section-title">LISTING PERFORMANCE</div>
      ${
        d.status !== "listed"
          ? `<p class="ipo-fine">Not listed yet. Performance data appears after the listing date. No price is estimated before trading starts.</p>`
          : !d.ticker
            ? `<p class="ipo-fine">No ticker in the calendar feed. Market prices are unavailable for this deal.</p>`
            : pxError.has(d.ticker)
              ? `<p class="ipo-fine ipo-warn">MARKET DATA UNAVAILABLE · the price provider did not answer. Figures will load when it returns.</p>`
              : !px
                ? `<p class="ipo-fine">Loading daily prices for ${esc(d.ticker)}…</p>`
                : px.status !== "connected" || !perf
                  ? `<p class="ipo-fine ipo-warn">MARKET DATA UNAVAILABLE · ${esc(px.message || "no daily prices returned")}. The offer price stays visible above. Nothing is estimated.</p>`
                  : `<div class="ipo-perf">
                      <div class="ipo-perf-grid">
                        <div><span>Offer price</span><b>${d.priceLow !== null ? `${esc(d.currency)} ${d.priceLow.toFixed(2)}` : "Not in feed"}</b></div>
                        <div><span>Listing day open</span><b>${perf.listingOpen !== null ? perf.listingOpen.toFixed(2) : "—"}</b></div>
                        <div><span>Listing day close</span><b>${perf.listingClose.toFixed(2)}</b></div>
                        <div><span>Latest price</span><b>${perf.current.toFixed(2)}</b></div>
                        <div><span>Listing-day return</span><b class="${perf.listingDayReturn !== null && perf.listingDayReturn < 0 ? "down" : "up"}">${pct(perf.listingDayReturn)}</b></div>
                        <div><span>Return from offer</span><b class="${perf.sinceOfferReturn !== null && perf.sinceOfferReturn < 0 ? "down" : "up"}">${pct(perf.sinceOfferReturn)}</b></div>
                        <div><span>High since listing</span><b>${perf.high.toFixed(2)}</b></div>
                        <div><span>Low since listing</span><b>${perf.low.toFixed(2)}</b></div>
                        <div><span>Listing-day volume</span><b>${num(perf.volume)}</b></div>
                      </div>
                      ${priceSparkline(px)}
                      <div class="ipo-periods">${perf.periods.map((p) => `<div><span>${esc(p.label)}</span><b class="${p.pct !== null && p.pct < 0 ? "down" : "up"}">${pct(p.pct)}</b></div>`).join("")}</div>
                      <p class="ipo-fine">Source: ${esc(px.source)} · market timestamp ${esc(fmtStamp(px.regularMarketTime || px.fetchedAt))} · ${esc(px.currency || d.currency)} · may be delayed. Period values show the change in market price from the start of each period. “All available” starts at the listing-day close. ${px.truncated ? "Daily history is trimmed to the listing window and the latest 400 sessions; high, low and period returns use that available data. " : ""}Yahoo prices are split-adjusted; the offer price is not adjusted for bonus shares or splits, so returns from offer are indicative.</p>
                    </div>`
      }

      <div class="ipo-section-title">OFFICIAL DOCUMENTS</div>
      ${
        d.countryIso !== "USA"
          ? `<p class="ipo-fine">SEC EDGAR covers United States registrants only. For this deal open the exchange source: ${sourceLink(d)}</p>`
          : !d.ticker
            ? `<p class="ipo-fine">No ticker in the calendar feed, so no EDGAR search key is available.</p>`
            : secError.has(d.ticker)
              ? `<p class="ipo-fine ipo-warn">SEC EDGAR did not answer. Try again shortly.</p>`
              : !sec
                ? `<p class="ipo-fine">Searching SEC EDGAR for ${esc(d.ticker)}…</p>`
                : sec.status === "not-found"
                  ? `<p class="ipo-fine">No SEC registrant matches ticker ${esc(d.ticker)}. The ticker may be new, or the company may not file with the SEC.</p>`
                  : sec.status !== "connected"
                    ? `<p class="ipo-fine ipo-warn">SEC EDGAR unavailable · ${esc(sec.message || "no response")}.</p>`
                    : `<p class="ipo-fine">CIK ${esc(sec.cik ?? "")}${sec.sic ? ` · ${esc(sec.sic)}` : ""} · prospectus and listing filings from SEC EDGAR.</p>
                       ${
                         sec.filings && sec.filings.length
                           ? `<ul class="ipo-filings">${sec.filings
                               .slice(0, 10)
                               .map((f) => `<li><a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(f.form)}</b><span>${esc(f.title || "")}</span></a><i>${esc(f.date)}</i></li>`)
                               .join("")}</ul>
                             <p class="ipo-fine">${sec.filings.length > 10 ? `Showing 10 of ${sec.filings.length} recent IPO-related filings. ` : ""}<a class="ipo-link" href="${esc(sec.sourceUrl ?? "")}" target="_blank" rel="noopener noreferrer">ALL FILINGS ON SEC EDGAR ↗</a></p>`
                           : `<p class="ipo-fine">No S-1, F-1, 424B or 8-A listing filings are in this company's recent EDGAR history. <a class="ipo-link" href="${esc(sec.sourceUrl ?? "")}" target="_blank" rel="noopener noreferrer">OPEN EDGAR ↗</a></p>`
                       }`
      }

      <div class="ipo-section-title">COMPANY RESEARCH</div>
      <p class="ipo-fine">Business description, financial statements, risk factors and management are not in the connected feeds. They are not estimated here. Read them in the official prospectus and filings linked above${d.countryIso === "USA" ? "" : " or at the exchange"}.</p>

      <div class="ipo-profile-actions">
        <button class="ipo-btn${compare.includes(d.id) ? " ipo-btn-on" : ""}" type="button" data-ipo-compare-add="${esc(d.id)}">${compare.includes(d.id) ? "REMOVE FROM COMPARE" : "ADD TO COMPARE"}</button>
        <button class="ipo-btn" type="button" data-ipo-clear-deal>CLOSE PROFILE</button>
      </div>
      <p class="ipo-fine">Source: ${sourceLink(d)} · fetched ${esc(fmtStamp(d.status === "open" || d.status === "upcoming" ? india?.fetchedAt ?? "" : months.get(monthOf(dealDate(d)))?.fetchedAt ?? ""))}.</p>`;
  }

  function paintCountrySide(): void {
    if (!side || !selectedCountry) return;
    const iso = selectedCountry.iso3;
    let deals = allLoadedDeals().filter((d) => d.countryIso === iso);
    if (iso === "IND") {
      const extra = india?.deals ?? [];
      deals = [...extra, ...deals.filter((d) => !extra.some((x) => x.id === d.id))];
    }
    const ov = overview?.byCountry?.[iso];
    const countryNews = (news?.items ?? []).filter((n) => newsMatchesCountry(n, iso, selectedCountry?.name)).slice(0, 6);
    let summary = "";
    if (iso === "USA" && ov) {
      summary = `<div class="ipo-country-stats">
        <div><b>${ov.listed ?? 0}</b><span>PRICED ${overview?.year ?? currentYear} YTD</span></div>
        <div><b>${money(ov.listedValue ?? 0)}</b><span>OFFER VALUE DISCLOSED</span></div>
        <div><b>${ov.upcoming ?? 0}</b><span>EXPECTED PRICINGS</span></div>
        <div><b>${ov.withdrawn ?? 0}</b><span>WITHDRAWN</span></div>
      </div>`;
    } else if (iso === "IND" && ov) {
      summary = `<div class="ipo-country-stats">
        <div><b>${ov.open ?? 0}</b><span>OPEN NOW (NSE)</span></div>
        <div><b>${ov.upcoming ?? 0}</b><span>FORTHCOMING (NSE)</span></div>
      </div>`;
    } else {
      summary = `<p class="ipo-fine ipo-warn">No live IPO deal feed is connected for ${esc(selectedCountry.name)}. Related IPO news is shown below when available.</p>`;
    }
    const rows = deals.length
      ? `<ul class="ipo-mini-list">${deals
          .slice(0, 14)
          .map((d) => `<li><button type="button" data-ipo-deal="${esc(d.id)}"><b>${esc(d.ticker || d.name.slice(0, 18))}</b><span>${esc(d.name)}</span><i>${dealDate(d) ? esc(fmtDate(dealDate(d))) : "date not set"} · ${esc(STATUS_LABEL[d.status] ?? d.status)}</i></button></li>`)
          .join("")}</ul>${deals.length > 14 ? `<p class="ipo-fine">Showing 14 of ${deals.length} loaded deals.</p>` : ""}`
      : `<p class="ipo-fine">No deals in the loaded period for ${esc(selectedCountry.name)}.</p>`;
    side.innerHTML = `
      <div class="ipo-profile-head">
        <div class="ipo-profile-kicker">SELECTED COUNTRY</div>
        <h3 class="ipo-profile-name">${flag(selectedCountry.iso2)} ${esc(selectedCountry.name)}</h3>
        <div class="ipo-profile-tags"><button class="ipo-link" type="button" data-ipo-clear-country>← GLOBAL VIEW</button></div>
      </div>
      ${summary}
      <div class="ipo-section-title">LIVE DEALS IN VIEW</div>
      ${rows}
      <div class="ipo-section-title">RELATED IPO NEWS</div>
      ${
        countryNews.length
          ? `<ul class="ipo-news-mini">${countryNews.map((n) => `<li><a href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a><span>${esc(n.publisher)} · ${esc(relTime(n.published))}${n.official ? " · OFFICIAL" : ""}</span></li>`).join("")}</ul>`
          : `<p class="ipo-fine">${news ? "No recent IPO headlines for this country in the feed." : "Loading IPO news…"}</p>`
      }
      <p class="ipo-fine">${esc(ov?.note ?? "Coverage depends on the connected feeds.")} Select a deal to open its full profile, documents and listing performance.</p>`;
  }

  function paintCalendarTab(): void {
    if (!bottomBody) return;
    const [y, m] = month.split("-").map(Number);
    const holder = months.get(month);
    const indiaHere = view === "present" && month === currentMonth ? india?.deals ?? [] : [];
    const deals = [...(holder?.deals ?? []), ...indiaHere].filter((d) => {
      if (filterStatus !== "all" && d.status !== filterStatus) return false;
      if (filterCountry !== "all" && d.countryIso !== filterCountry) return false;
      if (filterExchange !== "all" && d.exchange !== filterExchange) return false;
      return true;
    });
    const events = ipoEventList(deals, month);
    const yearStrip =
      view === "history"
        ? `<div class="ipo-year-strip">${Array.from({ length: 12 }, (_, i) => {
            const key = `${histYear}-${String(i + 1).padStart(2, "0")}`;
            const mm = months.get(key);
            const count = mm ? mm.deals.filter((d) => d.status === "listed").length : null;
            return `<button type="button" class="ipo-ym${key === month ? " is-on" : ""}" data-ipo-jump-month-key="${key}"><b>${esc(monthShort(key))}</b><span>${mm ? (mm.status === "connected" ? `${count ?? 0} priced` : "n/a") : "…"}</span></button>`;
          }).join("")}</div>`
        : "";
    const undisclosed = deals.filter((d) => d.status === "listed" && d.offerValue === null).length;
    bottomBody.innerHTML = `
      ${yearStrip}
      <div class="ipo-cal-wrap">
        <div class="ipo-cal-col">
          ${calendarSvg(y, m, events, selectedDealId)}
        </div>
        <div class="ipo-cal-side">
          <div class="ipo-cal-side-head">
            <b>${esc(monthLabel(month))}</b>
            <span>${holder ? (holder.status === "connected" ? `${deals.length} DEALS IN VIEW · ${events.length} DATED EVENTS` : "CALENDAR UNAVAILABLE") : "LOADING…"}</span>
          </div>
          ${
            holder?.warning
              ? `<p class="ipo-fine ipo-warn">${esc(holder.warning)}</p>`
              : !holder || holder.status !== "connected"
              ? `<p class="ipo-fine ipo-warn">The Nasdaq calendar did not answer for this month. No deals are shown.</p>`
              : events.length
                ? `<ul class="ipo-events">${events
                    .slice(0, 18)
                    .map((ev) => `<li><button type="button" data-ipo-deal="${esc(ev.deal.id)}"><i>${esc(fmtDate(ev.date).slice(0, 6))}</i><span><b>${esc(ev.label)}</b> · ${esc(ev.deal.name)}${ev.deal.ticker ? ` (${esc(ev.deal.ticker)})` : ""}</span></button></li>`)
                    .join("")}</ul>${events.length > 18 ? `<p class="ipo-fine">Showing 18 of ${events.length} events. Use the DEALS tab for the full list.</p>` : ""}`
                : `<p class="ipo-fine">${holder || loadingMonths.has(month) ? "No dated IPO events in this month for the active filters." : "Loading…"}</p>`
          }
          <p class="ipo-fine">Dates come from the source feed. Priced dates are confirmed; expected dates are not. ${undisclosed ? `${undisclosed} priced deal${undisclosed === 1 ? "" : "s"} in view ${undisclosed === 1 ? "has" : "have"} no disclosed offer amount, so the value total excludes ${undisclosed === 1 ? "it" : "them"}.` : ""}</p>
        </div>
      </div>`;
  }

  function paintDealsTab(): void {
    if (!bottomBody) return;
    const list = dealsForCurrentView();
    if (!list.length) {
      const loading = view === "history" ? yearProgress || (months.get(month) ? "" : "Loading…") : loadingMonths.has(month) ? "Loading…" : "";
      bottomBody.innerHTML = `<div class="ipo-empty"><b>NO IPOS MATCH THE ACTIVE FILTERS</b><p>${loading ? esc(loading) : "Change the filters, clear the search, or pick another month or year. Coverage is limited to the United States (Nasdaq calendar) and NSE India open and forthcoming issues."}</p></div>`;
      return;
    }
    bottomBody.innerHTML = `<div class="ipo-table-wrap"><table class="ipo-table">
      <thead><tr><th>Company</th><th>Exchange</th><th>Country</th><th>Status</th><th>Key date</th><th>Price</th><th>Shares</th><th>Offer value</th><th>Source</th></tr></thead>
      <tbody>${list
        .slice(0, 300)
        .map((d) => {
          const date = dealDate(d);
          return `<tr class="${d.id === selectedDealId ? "is-on" : ""}" data-ipo-deal="${esc(d.id)}" tabindex="0">
            <td data-l="COMPANY"><b>${esc(d.name)}</b><span>${esc(d.ticker || "—")}</span></td>
            <td data-l="EXCHANGE">${esc(d.exchange || "—")}</td>
            <td data-l="COUNTRY">${flag(d.countryIso2)} ${esc(d.country)}</td>
            <td data-l="STATUS">${statusTag(d)}</td>
            <td data-l="DATE">${date ? `${esc(fmtDate(date))}<span>${esc(d.status === "listed" ? "priced" : d.status === "open" ? "opens" : d.status === "withdrawn" ? "withdrawn" : d.status === "upcoming" ? "expected" : "filed")}</span>` : "—"}</td>
            <td data-l="PRICE">${esc(d.priceText)}</td>
            <td data-l="SHARES">${num(d.shares)}</td>
            <td data-l="OFFER VALUE">${money(d.offerValue, d.currency)}${d.offerValueEstimated ? "*" : ""}</td>
            <td data-l="SOURCE"><a class="ipo-link" href="${esc(d.sourceUrl)}" target="_blank" rel="noopener noreferrer" data-stop>OPEN ↗</a></td>
          </tr>`;
        })
        .join("")}</tbody></table></div>
      <p class="ipo-fine">${list.length > 300 ? `Showing the first 300 of ${list.length} deals in view. ` : ""}* Estimated at the upper price band. Offer value is the value disclosed by the source. An em dash means the source does not provide that field. Click a row for the full profile.</p>`;
  }

  function paintNewsTab(): void {
    if (!bottomBody) return;
    const q = query.trim().toLowerCase();
    let items = news?.items ?? [];
    if (selectedCountry) {
      const iso = selectedCountry.iso3;
      const filtered = items.filter((n) => newsMatchesCountry(n, iso, selectedCountry?.name));
      if (filtered.length) items = filtered;
    }
    if (q) items = items.filter((n) => `${n.title} ${n.publisher} ${n.country}`.toLowerCase().includes(q));
    const stamp = news ? `${news.status === "connected" ? `UPDATED ${fmtStamp(news.fetchedAt)}` : "FEED UNAVAILABLE"} · ${news.source}` : "LOADING…";
    if (!items.length) {
      bottomBody.innerHTML = `<div class="ipo-empty"><b>${news && news.status !== "connected" ? "IPO NEWS UNAVAILABLE" : "NO IPO HEADLINES MATCH"}</b><p>${news && news.status !== "connected" ? "The news provider did not answer. Headlines will appear after the next successful sync." : "Clear the search or country filter to see more IPO headlines."}</p><p class="ipo-fine">${esc(stamp)}</p></div>`;
      return;
    }
    bottomBody.innerHTML = `<div class="ipo-news-stamp">${esc(stamp)} · ${items.length} ITEMS${selectedCountry ? ` · FILTERED TO ${esc(selectedCountry.name.toUpperCase())}` : ""}</div>
      ${news?.warning ? `<p class="ipo-fine ipo-warn">${esc(news.warning)}</p>` : ""}
      <ul class="ipo-news-list">${items
        .slice(0, 60)
        .map(
          (n) => `<li>
            <div class="ipo-news-top">
              <span class="ipo-news-type ${n.official ? "is-official" : "is-media"}">${n.official ? "OFFICIAL" : "MEDIA"}</span>
              <span class="ipo-news-cat">${esc(NEWS_CAT[n.category] ?? "IPO NEWS")}</span>
              <span class="ipo-news-geo">${flag(n.countryIso2)} ${esc(n.country)}</span>
              <span class="ipo-news-time" title="${esc(fmtStamp(n.published))}">${esc(relTime(n.published))}</span>
            </div>
            <a class="ipo-news-title" href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>
            ${n.summary && !n.summary.toLowerCase().slice(0, 32).includes(n.title.toLowerCase().slice(0, 32)) ? `<p class="ipo-news-sum">${esc(n.summary)}</p>` : ""}
            <div class="ipo-news-pub">${esc(n.publisher)} · ${esc(fmtStamp(n.published))}${n.official ? "" : n.link.includes("news.google.com") ? " · via Google News" : " · publisher link"}</div>
          </li>`,
        )
        .join("")}</ul>
      <p class="ipo-fine">${esc(news?.note ?? "")} Headlines and links are stored as supplied. This feed covers recent IPO news and does not claim complete historical news coverage.</p>`;
  }

  function paintCompareTab(): void {
    if (!bottomBody) return;
    const picked = compare.map((id) => findDeal(id)).filter((d): d is IpoDeal => !!d);
    const slots = Array.from({ length: 3 }, (_, i) => picked[i] ?? null);
    for (const d of picked) if (d.status === "listed" && d.ticker) void ensurePx(d);
    const row = (label: string, fn: (d: IpoDeal) => string) => `<tr><th>${esc(label)}</th>${slots.map((d) => `<td>${d ? fn(d) : "—"}</td>`).join("")}</tr>`;
    const perfRow = (label: string, fn: (p: NonNullable<ReturnType<typeof performanceOf>>) => string) =>
      `<tr><th>${esc(label)}</th>${slots
        .map((d) => {
          if (!d) return `<td>—</td>`;
          const p = d.ticker ? performanceOf(d, pxCache.get(d.ticker)) : null;
          return `<td>${p ? fn(p) : d.status === "listed" ? `<span class="ipo-muted">loading / unavailable</span>` : "—"}</td>`;
        })
        .join("")}</tr>`;
    bottomBody.innerHTML = `
      <div class="ipo-compare-head">
        <p class="ipo-fine">Add up to three IPOs from a company profile. Compare only like-for-like measures; offer values stay in each deal's reporting currency.</p>
        ${compare.length ? `<button class="ipo-btn" type="button" data-ipo-compare-clear>CLEAR COMPARE</button>` : ""}
      </div>
      ${
        picked.length
          ? `<div class="ipo-table-wrap"><table class="ipo-compare">
              <thead><tr><th>MEASURE</th>${slots.map((d) => `<th>${d ? `<button type="button" class="ipo-link" data-ipo-deal="${esc(d.id)}">${esc(d.ticker || d.name)} ↗</button>` : `<span class="ipo-muted">EMPTY SLOT</span>`}</th>`).join("")}</tr></thead>
              <tbody>
                ${row("Company", (d) => esc(d.name))}
                ${row("Country", (d) => `${flag(d.countryIso2)} ${esc(d.country)}`)}
                ${row("Exchange", (d) => esc(d.exchange || "—"))}
                ${row("Status", (d) => `${esc(STATUS_LABEL[d.status])}<span class="ipo-cell-sub">${dealDate(d) ? esc(fmtDate(dealDate(d))) : ""}</span>`)}
                ${row("Currency", (d) => esc(d.currency))}
                ${row("Offer price", (d) => esc(d.priceText))}
                ${row("Shares offered", (d) => num(d.shares))}
                ${row("Offer value", (d) => `${money(d.offerValue, d.currency)}${d.offerValueEstimated ? " *" : ""}`)}
                ${row("Sector", () => `<span class="ipo-muted">not supplied by feed</span>`)}
                ${perfRow("Listing-day return", (p) => `<b class="${p.listingDayReturn !== null && p.listingDayReturn < 0 ? "down" : "up"}">${pct(p.listingDayReturn)}</b>`)}
                ${perfRow("Return from offer", (p) => `<b class="${p.sinceOfferReturn !== null && p.sinceOfferReturn < 0 ? "down" : "up"}">${pct(p.sinceOfferReturn)}</b>`)}
                ${perfRow("Latest price", (p) => p.current.toFixed(2))}
                ${perfRow("High / low since listing", (p) => `${p.high.toFixed(2)} / ${p.low.toFixed(2)}`)}
              </tbody>
            </table></div>
            <p class="ipo-fine">* Estimated at the upper band. Sector, debt, revenue and profitability are not in the connected feeds, so they are left blank instead of estimated. Listing performance uses Yahoo Finance daily data and may be delayed. No ratings or recommendations are produced.</p>`
          : `<div class="ipo-empty"><b>NO IPOS IN THE COMPARISON</b><p>Open a listed company profile and choose ADD TO COMPARE. You can compare up to three companies side by side.</p></div>`
      }`;
  }

  function paintBottom(): void {
    if (!bottom) return;
    bottom.querySelectorAll<HTMLElement>("[data-ipo-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.ipoTab === tab)));
    if (statusbar) {
      const cal = months.get(month);
      const parts = [`TAB: ${tab.toUpperCase()}`];
      parts.push(cal ? `CALENDAR ${cal.month}: ${cal.status === "connected" ? fmtStamp(cal.fetchedAt) : "UNAVAILABLE"}` : "CALENDAR: LOADING");
      if (news) parts.push(`NEWS: ${news.status === "connected" ? fmtStamp(news.fetchedAt) : "UNAVAILABLE"}`);
      if (view === "history") parts.push(`ARCHIVE ${histYear}`);
      statusbar.textContent = parts.join(" · ");
    }
    if (tab === "calendar") paintCalendarTab();
    else if (tab === "deals") paintDealsTab();
    else if (tab === "news") paintNewsTab();
    else paintCompareTab();
  }

  function paintAll(): void {
    if (!active) return;
    paintStats();
    paintControls();
    paintSide();
    paintBottom();
  }

  /* ---------------- actions ---------------- */

  function setView(next: IpoView): void {
    view = next;
    if (view === "history") {
      histYear = Math.min(currentYear, Math.max(FIRST_ARCHIVE_YEAR, Number(month.slice(0, 4)) || currentYear));
      month = `${histYear}-${month.slice(5, 7)}`;
      void loadYear(histYear);
    } else {
      month = currentMonth;
      void loadMonth(month);
    }
    paintAll();
  }

  function selectDeal(id: string): void {
    const d = findDeal(id);
    if (!d) return;
    selectedDealId = id;
    selectedCountry = { iso3: d.countryIso, name: d.country, iso2: d.countryIso2 };
    opts.getGlobe()?.setSelectedCountry(d.countryIso);
    paintAll();
  }

  function clearDeal(): void {
    selectedDealId = null;
    if (selectedCountry) opts.getGlobe()?.setSelectedCountry(selectedCountry.iso3);
    paintAll();
  }

  function clearCountry(): void {
    selectedDealId = null;
    selectedCountry = null;
    opts.getGlobe()?.setSelectedCountry(null);
    paintAll();
  }

  function selectCountry(iso3: string, name?: string): void {
    const found = COUNTRY_LIST.find((c) => c.iso3 === iso3);
    const meta = countryMeta.get(iso3);
    selectedDealId = null;
    selectedCountry = { iso3, name: name || meta?.name || found?.name || iso3, iso2: meta?.iso2 || "" };
    opts.getGlobe()?.setSelectedCountry(iso3);
    ensureCountryDeals(iso3);
    ensureCountryMeta();
    paintAll();
  }

  function clearSearch(): void {
    query = "";
    if (search) search.value = "";
    if (results) results.hidden = true;
    search?.setAttribute("aria-expanded", "false");
    paintAll();
  }

  /* ---------------- search suggestions ---------------- */

  function renderResults(q: string): void {
    if (!results) return;
    const needle = q.trim().toLowerCase();
    if (!needle) {
      results.hidden = true;
      results.innerHTML = "";
      search?.setAttribute("aria-expanded", "false");
      return;
    }
    const deals = allLoadedDeals();
    const seen = new Set<string>();
    const rows: string[] = [];
    for (const d of deals) {
      if (seen.has(d.id)) continue;
      const hay = `${d.name} ${d.ticker} ${d.exchange} ${d.country} ${d.status}`.toLowerCase();
      if (!hay.includes(needle)) continue;
      seen.add(d.id);
      rows.push(
        `<button type="button" data-ipo-pick="${esc(d.id)}"><span>${esc(d.name)}</span><i>${flag(d.countryIso2)} ${esc(d.ticker || "—")} · ${esc(d.exchange || "—")} · ${esc(STATUS_LABEL[d.status] ?? d.status)}${dealDate(d) ? ` · ${esc(dealDate(d))}` : ""}</i></button>`,
      );
      if (rows.length >= 8) break;
    }
    if (rows.length < 8 && /^\d{4}$/.test(needle) && Number(needle) >= FIRST_ARCHIVE_YEAR && Number(needle) <= currentYear) {
      rows.push(`<button type="button" data-ipo-pick-year="${needle}"><span>Open the ${needle} US IPO archive</span><i>12 months · Nasdaq calendar</i></button>`);
    }
    if (rows.length < 8) {
      for (const c of COUNTRY_LIST) {
        if (!c.name.toLowerCase().includes(needle) && !c.iso3.toLowerCase().includes(needle)) continue;
        rows.push(`<button type="button" data-ipo-pick-country="${c.iso3}"><span>${esc(c.name)} — IPO overview</span><i>country filter</i></button>`);
      }
    }
    results.hidden = false;
    search?.setAttribute("aria-expanded", "true");
    results.innerHTML = rows.length ? rows.join("") : `<div class="ipo-noresult">NO MATCH IN LOADED IPOS. TRY A TICKER, COMPANY NAME, COUNTRY OR YEAR.</div>`;
  }

  function setHover(id: string | null, name?: string): void {
    if (!tooltip || !active) return;
    if (!id) {
      tooltip.hidden = true;
      return;
    }
    const c = COUNTRY_LIST.find((x) => x.iso3 === id);
    const meta = countryMeta.get(id);
    const label = name || meta?.name || c?.name || id;
    const iso2 = meta?.iso2 || (id === "USA" ? "US" : id === "IND" ? "IN" : "");
    const hasDeals = id === "USA" || id === "IND";
    tooltip.innerHTML = `<b>${flag(iso2)} ${esc(label)}</b><span>${hasDeals ? "IPO deal feed connected · click for the country overview" : "No live IPO deal feed · click for news"}</span>`;
    tooltip.hidden = false;
  }

  /* ---------------- events ---------------- */

  const onClick = (e: MouseEvent): void => {
    if (!active) return;
    const t = e.target as HTMLElement;
    const viewBtn = t.closest<HTMLElement>("[data-ipo-view]");
    if (viewBtn?.dataset.ipoView) {
      setView(viewBtn.dataset.ipoView as IpoView);
      return;
    }
    if (t.closest("[data-ipo-present]")) {
      opts.onPresent();
      return;
    }
    if (t.closest("[data-ipo-search-clear]")) {
      clearSearch();
      return;
    }
    if (t.closest("[data-ipo-clear-country]")) {
      clearCountry();
      return;
    }
    if (t.closest("[data-ipo-clear-deal]")) {
      clearDeal();
      return;
    }
    if (t.closest("[data-ipo-jump-month]")) {
      month = currentMonth;
      void loadMonth(month);
      paintAll();
      return;
    }
    if (t.closest("[data-ipo-compare-clear]")) {
      compare = [];
      paintAll();
      return;
    }
    const mBtn = t.closest<HTMLElement>("[data-ipo-month]");
    if (mBtn?.dataset.ipoMonth) {
      const delta = Number(mBtn.dataset.ipoMonth);
      month = shiftMonth(month, delta);
      if (view === "history") {
        histYear = Number(month.slice(0, 4));
        if (histYear > currentYear) {
          histYear = currentYear;
          month = currentMonth;
        }
      }
      void loadMonth(month);
      paintAll();
      return;
    }
    const jm = t.closest<HTMLElement>("[data-ipo-jump-month-key]");
    if (jm?.dataset.ipoJumpMonthKey) {
      month = jm.dataset.ipoJumpMonthKey;
      paintAll();
      return;
    }
    const tabBtn = t.closest<HTMLElement>("[data-ipo-tab]");
    if (tabBtn?.dataset.ipoTab) {
      tab = tabBtn.dataset.ipoTab as IpoTab;
      if (tab === "deals" && view === "history") void loadYear(histYear);
      paintBottom();
      return;
    }
    const cmpBtn = t.closest<HTMLElement>("[data-ipo-compare-add]");
    if (cmpBtn?.dataset.ipoCompareAdd) {
      const id = cmpBtn.dataset.ipoCompareAdd;
      if (compare.includes(id)) compare = compare.filter((x) => x !== id);
      else if (compare.length < 3) compare = [...compare, id];
      paintSide();
      if (tab === "compare") paintBottom();
      return;
    }
    const pick = t.closest<HTMLElement>("[data-ipo-pick]");
    if (pick?.dataset.ipoPick) {
      selectDeal(pick.dataset.ipoPick);
      if (results) results.hidden = true;
      return;
    }
    const pickYear = t.closest<HTMLElement>("[data-ipo-pick-year]");
    if (pickYear?.dataset.ipoPickYear) {
      histYear = Number(pickYear.dataset.ipoPickYear);
      month = `${histYear}-01`;
      view = "history";
      if (results) results.hidden = true;
      void loadYear(histYear);
      paintAll();
      return;
    }
    const pickCountry = t.closest<HTMLElement>("[data-ipo-pick-country]");
    if (pickCountry?.dataset.ipoPickCountry) {
      if (results) results.hidden = true;
      selectCountry(pickCountry.dataset.ipoPickCountry);
      return;
    }
    const dealBtn = t.closest<HTMLElement>("[data-ipo-deal]");
    if (dealBtn?.dataset.ipoDeal) {
      if (t.closest("a")) return;
      selectDeal(dealBtn.dataset.ipoDeal);
      return;
    }
  };

  const onInput = (e: Event): void => {
    if (!active) return;
    const t = e.target as HTMLInputElement;
    if (t.matches("[data-ipo-search]")) {
      query = t.value;
      renderResults(t.value);
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => {
        if (active && tab !== "news") paintBottom();
      }, 180);
    }
  };

  let searchTimer = 0;

  const onChange = (e: Event): void => {
    if (!active) return;
    const t = e.target as HTMLSelectElement;
    if (t.matches('[data-ipo-filter="status"]')) {
      filterStatus = t.value;
      paintAll();
    } else if (t.matches('[data-ipo-filter="country"]')) {
      filterCountry = t.value;
      paintAll();
    } else if (t.matches('[data-ipo-filter="exchange"]')) {
      filterExchange = t.value;
      paintAll();
    } else if (t.matches("[data-ipo-year]")) {
      const y = Number(t.value);
      if (Number.isFinite(y)) {
        histYear = y;
        month = `${y}-${month.slice(5, 7)}`;
        void loadYear(y);
        paintAll();
      }
    } else if (t.matches("[data-ipo-month-select]")) {
      month = `${histYear}-${t.value}`;
      paintAll();
    }
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    const t = e.target as HTMLElement;
    if (t.matches("[data-ipo-search]") && e.key === "Escape") {
      if (results) results.hidden = true;
      search?.setAttribute("aria-expanded", "false");
      return;
    }
    if (t.matches("[data-ipo-search]") && e.key === "Enter") {
      const first = results?.querySelector<HTMLElement>("[data-ipo-pick]");
      if (first?.dataset.ipoPick) {
        e.preventDefault();
        selectDeal(first.dataset.ipoPick);
        if (results) results.hidden = true;
      }
      return;
    }
    if (t.matches("tr[data-ipo-deal]") && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      selectDeal((t as HTMLElement).dataset.ipoDeal ?? "");
    }
  };

  const onDocClick = (e: MouseEvent): void => {
    const t = e.target as Node;
    if (t === search || results?.contains(t)) return;
    if (results) results.hidden = true;
    search?.setAttribute("aria-expanded", "false");
  };

  opts.section.addEventListener("click", onClick);
  opts.section.addEventListener("input", onInput);
  opts.section.addEventListener("change", onChange);
  opts.section.addEventListener("keydown", onKeyDown);
  document.addEventListener("click", onDocClick);

  return {
    activate,
    deactivate,
    isActive: () => active,
    selectCountry,
    setHover,
    onGlobeReady() {
      if (active) applyGlobe();
    },
    destroy() {
      disposed = true;
      window.clearInterval(autoTimer);
      window.clearTimeout(searchTimer);
      opts.section.removeEventListener("click", onClick);
      opts.section.removeEventListener("input", onInput);
      opts.section.removeEventListener("change", onChange);
      opts.section.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onDocClick);
    },
  };
}
