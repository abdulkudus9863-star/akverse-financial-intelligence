/**
 * AKVERSE GLOBAL — HISTORICAL ECONOMIC EARTH interface.
 *
 * Reuses the existing 3D Earth. Country shapes are picked on the globe itself;
 * this module owns the search, year navigation, World Bank panels, charts,
 * comparison, heatmap and milestones. It never fills a missing year.
 */

import {
  COUNTRY_ALIASES,
  HEAT_INDICATORS,
  HIST_CATEGORIES,
  HIST_END_YEAR,
  HIST_INDICATOR_MAP,
  HIST_INDICATORS,
  HIST_START_YEAR,
  flag,
  fmtExact,
  fmtValue,
  heatColor,
  milestonesFor,
  type HistIndicator,
} from "./historicalData";
import {
  loadWbBundle,
  loadWbCountries,
  loadWbMap,
  loadWbSeries,
  type WbCountry,
  type WbMap,
  type WbPoint,
  type WbSeries,
} from "./providers";
import type { GlobeHandle } from "./globe";
import { createEcoIntel, ecoMiniMarkup } from "./ecoIntel";
import type { CalendarBundle } from "./providers";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

const PRESENT_YEAR = Math.min(HIST_END_YEAR, Math.max(HIST_START_YEAR, new Date().getFullYear() - 1));
const WB_IDS = HIST_INDICATORS.filter((i) => !i.derived).map((i) => i.id);

/** Coordinates used only when the country metadata has none. */
const FALLBACK_COORDS: Record<string, [number, number]> = {
  IND: [22.5, 79], USA: [39.5, -98], CHN: [35.5, 104], GBR: [54.5, -2.5],
  DEU: [51, 10.5], FRA: [46.5, 2.5], JPN: [36.5, 138], RUS: [61, 95],
  CAN: [56, -106], AUS: [-25, 134], BRA: [-10, -52], ZAF: [-29, 24],
  SGP: [1.35, 103.8], KOR: [36.5, 127.8], IDN: [-2, 118], MEX: [23.5, -102],
  SAU: [24, 45], TUR: [39, 35], EGY: [26.5, 30], NGA: [9.5, 8], ARG: [-35, -64],
  PAK: [30, 70], BGD: [24, 90], VNM: [16, 106], ITA: [42.5, 12.5], ESP: [40, -4],
  NLD: [52.2, 5.5], CHE: [46.8, 8.2], SWE: [62, 15], NOR: [61, 9], POL: [52, 19],
  UKR: [49, 32], IRN: [32, 53], ISR: [31.5, 35], ARE: [24, 54], THA: [15, 101],
  MYS: [4, 102], PHL: [12, 122], NZL: [-41, 173], CHL: [-35, -71], COL: [4, -73],
  PER: [-10, -76], KEN: [0, 37], ETH: [9, 40], GHA: [7.9, -1], MAR: [32, -6],
  XKX: [42.6, 20.9], TWN: [23.7, 121], HKG: [22.3, 114.2],
};

function normalize(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function coordsOf(c: WbCountry): [number, number] {
  if (c.lat !== null && c.lon !== null && Number.isFinite(c.lat) && Number.isFinite(c.lon)) return [c.lat, c.lon];
  return FALLBACK_COORDS[c.iso3] ?? [0, 0];
}

/** A per-country series store. Each indicator arrives on its own request. */
type SeriesState = {
  iso3: string | null;
  map: Map<string, WbSeries>;
  loading: Set<string>;
  failed: Set<string>;
  req: number;
  done: boolean;
  bulkLoading: boolean;
  lastUpdated: string;
  source: string;
};

function newSeriesState(iso3: string | null = null): SeriesState {
  return { iso3, map: new Map(), loading: new Set(), failed: new Set(), req: 0, done: false, bulkLoading: false, lastUpdated: "", source: "" };
}

function pointsFrom(state: SeriesState, id: string): WbPoint[] {
  if (id === "DERIVED.TRADE.BALANCE") {
    const exp = state.map.get("NE.EXP.GNFS.CD")?.points ?? [];
    const imp = state.map.get("NE.IMP.GNFS.CD")?.points ?? [];
    const impByYear = new Map(imp.map((p) => [p.year, p.value]));
    return exp.filter((p) => impByYear.has(p.year)).map((p) => ({ year: p.year, value: p.value - (impByYear.get(p.year) as number) }));
  }
  return state.map.get(id)?.points ?? [];
}

function latestOf(points: WbPoint[]): WbPoint | undefined {
  return points.length ? points[points.length - 1] : undefined;
}

function maxObservedYear(states: SeriesState[]): number {
  let max = 0;
  for (const st of states) {
    for (const s of st.map.values()) {
      for (const p of s.points) if (p.year > max) max = p.year;
    }
  }
  return max;
}

function newestUpdate(states: SeriesState[]): string {
  let best = "";
  for (const st of states) {
    for (const s of st.map.values()) if (s.lastUpdated > best) best = s.lastUpdated;
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Markup pieces                                                       */
/* ------------------------------------------------------------------ */

export function historicalMarkup(): string {
  return `
  <div class="hist-shell" data-hist-shell hidden>
    <div class="hist-top">
      <div class="hist-id">
        <div class="eyebrow">HISTORICAL ECONOMY</div>
        <div class="hist-title">THE WORLD ECONOMY, <em>YEAR BY YEAR</em></div>
      </div>
      <div class="hist-find">
        <div class="hist-find-row">
          <input id="hist-country-search" type="search" data-hist-search autocomplete="off" spellcheck="false"
            role="combobox" aria-expanded="false" aria-controls="hist-country-results" aria-autocomplete="list"
            placeholder="Search any country — India, Japan, Brazil…" aria-label="Search a country" />
          <button class="hist-btn" type="button" data-hist-search-go>SEARCH</button>
          <button class="hist-btn" type="button" data-hist-search-clear>RESET</button>
        </div>
        <div class="hist-results" id="hist-country-results" data-hist-results role="listbox" aria-label="Country suggestions" hidden></div>
      </div>
      <button class="hist-present" type="button" data-hist-present>PRESENT MODE</button>
    </div>

    <div class="hist-active-year">
      <span>SELECTED YEAR</span>
      <b data-hist-year>2025</b>
      <span data-hist-year-status>LATEST WORLD BANK DATA</span>
    </div>
  </div>

  <aside class="hist-controls glob-col" data-hist-controls aria-label="Historical map controls">
    <div class="glob-panel-title">HISTORICAL MAP</div>
    <p class="hist-copy">Every country on the Earth is a real, clickable geographical area. Colours show one indicator for the selected year.</p>
    <button class="hist-toggle" type="button" data-hist-heat aria-pressed="true">HEATMAP · ON</button>
    <label class="hist-label" for="hist-heat-indicator">INDICATOR</label>
    <select class="glob-select hist-full" id="hist-heat-indicator" data-hist-heat-indicator aria-label="Heatmap indicator"></select>
    <div class="hist-legend" data-hist-legend>LOADING MAP…</div>
    <p class="hist-fine">One indicator is not a measure of overall economic success. Grey means no observation for this year.</p>

    <div class="glob-panel-title hist-gap">SELECTED COUNTRY</div>
    <div class="hist-selected" data-hist-selected>
      <span>No country selected. Tap the Earth, or use search.</span>
      <button class="hist-link" type="button" data-hist-global-view>RETURN TO GLOBAL VIEW</button>
    </div>

    <div class="glob-panel-title hist-gap">COMPARE SETUP</div>
    <div class="hist-compare-setup">
      <input class="hist-compare-input" type="search" data-hist-compare-search autocomplete="off" spellcheck="false"
        placeholder="Add a second country" aria-label="Search the comparison country" />
      <div class="hist-results hist-results-inline" data-hist-compare-results hidden></div>
      <div class="hist-compare-current" data-hist-compare-current>No comparison country.</div>
    </div>

    <div class="glob-panel-title hist-gap">MILESTONES</div>
    <div class="hist-mini-milestones" data-hist-mini-milestones>
      <p class="hist-fine">Select a country to read documented economic milestones.</p>
    </div>
  </aside>

  <div class="hist-tooltip" data-hist-tooltip hidden></div>

  <div class="hist-bottom" data-hist-bottom hidden>
    <div class="hist-time">
      <div class="hist-time-head">
        <div>
          <div class="glob-panel-title">TIME NAVIGATION</div>
          <div class="hist-year-line"><b data-hist-year>2025</b><span>${HIST_START_YEAR} → PRESENT · YEAR BY YEAR</span></div>
        </div>
        <div class="hist-time-actions">
          <button class="hist-btn" type="button" data-hist-jump="1960">1960</button>
          <button class="hist-btn" type="button" data-hist-prev aria-label="Previous year">← PREV</button>
          <button class="hist-btn" type="button" data-hist-next aria-label="Next year">NEXT →</button>
          <button class="hist-btn" type="button" data-hist-latest>LATEST</button>
          <button class="hist-btn hist-btn-on" type="button" data-hist-present>PRESENT MODE</button>
        </div>
      </div>
      <input class="hist-range" type="range" min="${HIST_START_YEAR}" max="2025" step="1" value="2025" data-hist-slider aria-label="Select historical year" />
      <div class="hist-ticks"><span>${HIST_START_YEAR}</span><span>1970</span><span>1980</span><span>1990</span><span>2000</span><span>2010</span><span data-hist-latest-label>LATEST</span></div>
      <div class="hist-data-line" data-hist-data-line>Select a country to see which indicators are observed for this year.</div>
    </div>

    <div class="hist-detail">
      <div class="hist-detail-head">
        <div class="hist-tabs" role="tablist" aria-label="Historical detail">
          <button class="hist-tab" type="button" role="tab" data-hist-tab="snapshot" aria-selected="false">SNAPSHOT</button>
          <button class="hist-tab" type="button" role="tab" data-hist-tab="trend" aria-selected="true">TREND</button>
          <button class="hist-tab" type="button" role="tab" data-hist-tab="compare" aria-selected="false">COMPARE</button>
          <button class="hist-tab" type="button" role="tab" data-hist-tab="milestones" aria-selected="false">MILESTONES</button>
          <button class="hist-tab" type="button" role="tab" data-hist-tab="releases" aria-selected="false">RELEASES</button>
        </div>
        <div class="hist-detail-tools" data-hist-detail-tools></div>
      </div>
      <div class="hist-detail-body" data-hist-detail-body>
        <div class="hist-empty">Select a country to load its historical record.</div>
      </div>
      <div class="hist-attrib" data-hist-attrib>Source: World Bank Open Data · World Development Indicators. Values are published observations, not estimates from this site.</div>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Chart helpers                                                       */
/* ------------------------------------------------------------------ */

type ChartSeries = { label: string; color: string; points: WbPoint[]; ind: HistIndicator };

function chartSvg(list: ChartSeries[], year: number, latest: number): string {
  const all = list.flatMap((s) => s.points);
  if (all.length < 2) {
    return `<div class="hist-empty">Not enough observations for a chart.</div>`;
  }
  const W = 760;
  const H = 260;
  const padL = 62;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  let min = Math.min(...all.map((p) => p.value));
  let max = Math.max(...all.map((p) => p.value));
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  min -= span * 0.08;
  max += span * 0.08;
  const x = (y: number) => padL + ((y - HIST_START_YEAR) / (latest - HIST_START_YEAR || 1)) * (W - padL - padR);
  const y = (v: number) => padT + ((max - v) / (max - min)) * (H - padT - padB);
  const fmt = (v: number) => fmtValue(v, list[0].ind.fmt);

  let grid = "";
  for (let i = 0; i <= 3; i++) {
    const v = min + ((max - min) * i) / 3;
    const py = y(v);
    grid += `<line x1="${padL}" x2="${W - padR}" y1="${py.toFixed(1)}" y2="${py.toFixed(1)}" stroke="rgba(191,197,202,0.12)" stroke-width="1" />
      <text x="${padL - 8}" y="${(py + 3).toFixed(1)}" text-anchor="end" fill="#7c8783" font-size="9">${esc(fmt(v))}</text>`;
  }

  const paths = list
    .map((s) => {
      const sorted = [...s.points].sort((a, b) => a.year - b.year);
      let d = "";
      let prev: number | null = null;
      let started = false;
      for (const p of sorted) {
        if (p.year < HIST_START_YEAR || p.year > latest) continue;
        if (prev !== null && p.year - prev > 1) started = false;
        d += `${started ? "L" : "M"}${x(p.year).toFixed(1)},${y(p.value).toFixed(1)}`;
        started = true;
        prev = p.year;
      }
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" />`;
    })
    .join("");

  const dots = list
    .map((s) =>
      s.points
        .filter((p) => p.year >= HIST_START_YEAR && p.year <= latest)
        .map(
          (p) =>
            `<circle cx="${x(p.year).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="4.4" fill="transparent"><title>${esc(
              `${s.label} · ${p.year}: ${fmtExact(p.value, s.ind.fmt)} ${s.ind.unit}`,
            )}</title></circle>
             <circle cx="${x(p.year).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="1.5" fill="${s.color}" pointer-events="none" />`,
        )
        .join(""),
    )
    .join("");

  const selectedX = year >= HIST_START_YEAR && year <= latest ? x(year) : null;
  const selectedDots = selectedX
    ? list
        .map((s) => {
          const p = s.points.find((q) => q.year === year);
          return p
            ? `<circle cx="${selectedX.toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="4" fill="none" stroke="#ffffff" stroke-width="1.6" />`
            : "";
        })
        .join("")
    : "";

  const axis =
    `<text x="${padL}" y="${H - 9}" fill="#7c8783" font-size="9">${HIST_START_YEAR}</text>` +
    `<text x="${W - padR}" y="${H - 9}" text-anchor="end" fill="#7c8783" font-size="9">${latest}</text>` +
    `<text x="${(padL + W - padR) / 2}" y="${H - 9}" text-anchor="middle" fill="#7c8783" font-size="9">SELECTED ${year}</text>`;

  return `<svg class="hist-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Historical line chart, ${esc(
    list.map((s) => s.label).join(" and "),
  )}">
    ${grid}
    ${selectedX ? `<line x1="${selectedX.toFixed(1)}" x2="${selectedX.toFixed(1)}" y1="${padT}" y2="${H - padB}" stroke="rgba(255,255,255,0.36)" stroke-dasharray="3 3" />` : ""}
    ${paths}
    ${dots}
    ${selectedDots}
    ${axis}
  </svg>
  <div class="hist-chart-foot">
    <span>${esc(list[0].ind.unit)}</span>
    <span>GAPS = NO OBSERVATION</span>
    <span>${list.map((s) => `<i style="background:${s.color}"></i>${esc(s.label)}`).join(" ")}</span>
  </div>`;
}

function sparkSvg(points: WbPoint[], year: number): string {
  if (points.length < 2) return `<span class="hist-nospark">—</span>`;
  const W = 120;
  const H = 22;
  const years = points.map((p) => p.year);
  const lo = Math.min(...years);
  const hi = Math.max(...years);
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const x = (yr: number) => (hi === lo ? 0 : ((yr - lo) / (hi - lo)) * (W - 2)) + 1;
  const y = (v: number) => H - 3 - ((v - min) / span) * (H - 6);
  let d = "";
  let prev: number | null = null;
  let started = false;
  for (const p of points) {
    if (prev !== null && p.year - prev > 1) started = false;
    d += `${started ? "L" : "M"}${x(p.year).toFixed(1)},${y(p.value).toFixed(1)}`;
    started = true;
    prev = p.year;
  }
  const sel = points.find((p) => p.year === year);
  return `<svg class="hist-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${d}" fill="none" stroke="#00e676" stroke-width="1.2" vector-effect="non-scaling-stroke" />
    ${sel ? `<circle cx="${x(sel.year).toFixed(1)}" cy="${y(sel.value).toFixed(1)}" r="2" fill="#fff" />` : ""}
  </svg>`;
}

/* ------------------------------------------------------------------ */
/* Controller                                                          */
/* ------------------------------------------------------------------ */

export type HistoricalHandle = {
  activate(): void;
  deactivate(): void;
  isActive(): boolean;
  selectCountry(iso3: string | null): void;
  setHover(id: string | null, name?: string): void;
  setCalendar(bundle: CalendarBundle | null, loading?: boolean, error?: boolean): void;
  onGlobeReady(): void;
  destroy(): void;
};

export function createHistorical(opts: {
  section: HTMLElement;
  getGlobe: () => GlobeHandle | null;
  openSheet: () => void;
  onPresent: () => void;
  onRefreshCalendar: (force: boolean) => void;
  getNextRefresh: () => number;
}): HistoricalHandle {
  const shell = opts.section.querySelector<HTMLElement>("[data-hist-shell]");
  const controls = opts.section.querySelector<HTMLElement>("[data-hist-controls]");
  const bottom = opts.section.querySelector<HTMLElement>("[data-hist-bottom]");
  const panel = opts.section.querySelector<HTMLElement>("[data-panel]");
  const search = opts.section.querySelector<HTMLInputElement>("[data-hist-search]");
  const searchResults = opts.section.querySelector<HTMLElement>("[data-hist-results]");
  const compareSearch = opts.section.querySelector<HTMLInputElement>("[data-hist-compare-search]");
  const compareResults = opts.section.querySelector<HTMLElement>("[data-hist-compare-results]");
  const detailBody = opts.section.querySelector<HTMLElement>("[data-hist-detail-body]");
  const detailTools = opts.section.querySelector<HTMLElement>("[data-hist-detail-tools]");
  const attrib = opts.section.querySelector<HTMLElement>("[data-hist-attrib]");
  const tooltip = opts.section.querySelector<HTMLElement>("[data-hist-tooltip]");
  const stage = opts.section.querySelector<HTMLElement>(".glob-stage");
  if (stage && tooltip && tooltip.parentElement !== stage) stage.appendChild(tooltip);

  let active = false;
  let countries: WbCountry[] = [];
  let countryByIso = new Map<string, WbCountry>();
  let countriesError = false;
  let selected: WbCountry | null = null;
  let main = newSeriesState();
  let compare = newSeriesState();
  let compareCountry: WbCountry | null = null;
  let year = PRESENT_YEAR;
  let latestYear = PRESENT_YEAR;
  let heatOn = true;
  let heatIndicator = HEAT_INDICATORS[0].id;
  let heatData: WbMap | null = null;
  let heatLoading = false;
  let heatError = false;
  let heatReq = 0;
  let tab: "snapshot" | "trend" | "compare" | "milestones" | "releases" = "trend";
  let trendIndicator = "NY.GDP.MKTP.CD";
  let compareIndicator = "NY.GDP.PCAP.CD";
  let activeIndex = -1;
  let suggestions: WbCountry[] = [];
  let pendingIso3: string | null = null;
  let heatTimer = 0;
  let panelTimer = 0;
  let disposed = false;
  let calendarBundle: CalendarBundle | null = null;
  let calendarLoading = false;

  const ecoHist = createEcoIntel({
    mode: "history",
    nextRefreshAt: opts.getNextRefresh,
    onRefresh: () => opts.onRefreshCalendar(true),
  });

  /* ---------------- search ---------------- */

  function score(c: WbCountry, needle: string): number {
    const name = normalize(c.name);
    if (name === needle) return 0;
    if (c.iso3.toLowerCase() === needle || c.iso2.toLowerCase() === needle) return 0;
    if (name.startsWith(needle)) return 1;
    const aliases = (COUNTRY_ALIASES[c.iso3] ?? []).map(normalize);
    if (aliases.some((a) => a === needle)) return 1;
    if (aliases.some((a) => a.startsWith(needle))) return 2;
    if (name.includes(needle)) return 3;
    if (aliases.some((a) => a.includes(needle))) return 4;
    if (normalize(c.region).includes(needle) || normalize(c.capital).includes(needle)) return 6;
    return 99;
  }

  function findCountries(q: string): WbCountry[] {
    const needle = normalize(q.trim());
    if (!needle) return [];
    return countries
      .map((c) => ({ c, s: score(c, needle) }))
      .filter((r) => r.s < 99)
      .sort((a, b) => a.s - b.s || a.c.name.localeCompare(b.c.name))
      .slice(0, 8)
      .map((r) => r.c);
  }

  function resultMarkup(c: WbCountry, kind: "main" | "compare"): string {
    return `<button type="button" class="hist-result" role="option" id="hist-opt-${esc(c.iso3)}-${kind}" data-hist-pick="${esc(c.iso3)}" data-hist-pick-kind="${kind}">
      <span class="hist-flag">${flag(c.iso2)}</span>
      <span class="hist-result-name">${esc(c.name)}<i>${esc(c.iso3)} · ${esc(c.region || "Region not supplied")}</i></span>
      <span class="hist-result-income">${esc(c.income || "")}</span>
    </button>`;
  }

  function renderSearch(input: HTMLInputElement | null, host: HTMLElement | null, list: WbCountry[], kind: "main" | "compare"): void {
    if (!input || !host) return;
    const q = input.value.trim();
    if (!q) {
      host.hidden = true;
      host.innerHTML = "";
      if (kind === "main") {
        suggestions = [];
        activeIndex = -1;
        input.setAttribute("aria-expanded", "false");
      }
      return;
    }
    if (countriesError) {
      host.hidden = false;
      host.innerHTML = `<div class="hist-noresult">COUNTRY LIST UNAVAILABLE. The metadata request failed. Try again shortly.</div>`;
      return;
    }
    if (!countries.length) {
      host.hidden = false;
      host.innerHTML = `<div class="hist-noresult">LOADING COUNTRIES…</div>`;
      return;
    }
    host.hidden = false;
    if (!list.length) {
      host.innerHTML = `<div class="hist-noresult">NO COUNTRY MATCHES “${esc(q)}”. Check the spelling, or try an official alternative name.</div>`;
      if (kind === "main") {
        suggestions = [];
        activeIndex = -1;
        input.setAttribute("aria-expanded", "false");
      }
      return;
    }
    if (kind === "main") suggestions = list;
    host.innerHTML = list.map((c) => resultMarkup(c, kind)).join("");
    if (kind === "main") {
      activeIndex = -1;
      input.setAttribute("aria-expanded", "true");
    }
  }

  /* ---------------- per-indicator loading ---------------- */

  function loadSeries(state: SeriesState, id: string): Promise<void> {
    if (state.map.has(id) || state.loading.has(id)) return Promise.resolve();
    state.loading.add(id);
    state.failed.delete(id);
    const token = state.req;
    return loadWbSeries(state.iso3 as string, id)
      .then((series) => {
        if (state.req !== token) return;
        if (series.status === "connected") {
          state.map.set(id, series);
          if (series.lastUpdated > state.lastUpdated) state.lastUpdated = series.lastUpdated;
        } else {
          state.failed.add(id);
        }
      })
      .catch(() => {
        if (state.req === token) state.failed.add(id);
      })
      .finally(() => {
        if (state.req === token) state.loading.delete(id);
      });
  }

  function loadCountryAll(state: SeriesState): void {
    state.req++;
    state.done = false;
    state.bulkLoading = true;
    const token = state.req;
    const iso3 = state.iso3 as string;
    loadWbBundle(iso3)
      .then((bundle) => {
        if (state.req !== token) return;
        const entries = Object.entries(bundle.series ?? {});
        if (!entries.length) throw new Error("empty bundle");
        state.source = bundle.source || "World Bank Open Data · World Development Indicators";
        for (const [id, series] of entries) {
          if (!state.map.has(id)) state.map.set(id, series);
        }
        if (bundle.lastUpdated > state.lastUpdated) state.lastUpdated = bundle.lastUpdated;
        for (const id of WB_IDS) if (!state.map.has(id)) state.failed.add(id);
        state.done = true;
        state.bulkLoading = false;
        updateLatestFromStores();
        renderPanel();
        renderYears();
        renderDetail();
      })
      .catch(() => {
        if (state.req !== token) return;
        state.bulkLoading = false;
        // The bulk request failed. Fall back to one request per indicator.
        loadAllSeries(state);
      });
  }

  function loadAllSeries(state: SeriesState): void {
    state.req++;
    state.done = false;
    const token = state.req;
    void (async () => {
      // One request at a time: the World Bank limits bursts, and a single
      // failure then stays isolated instead of blocking a whole bundle.
      for (let pass = 0; pass < 2; pass++) {
        for (const id of WB_IDS) {
          if (state.req !== token) return;
          if (state.map.has(id)) continue;
          await loadSeries(state, id);
          updateLatestFromStores();
          schedulePanel();
          renderDetail();
          await new Promise((resolve) => setTimeout(resolve, 70));
        }
        if (!state.failed.size || state.map.size === 0) break;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      if (state.req !== token) return;
      state.done = true;
      updateLatestFromStores();
      renderPanel();
      renderYears();
      renderDetail();
    })();
  }

  function ensureSeries(state: SeriesState, id: string): void {
    if (state.map.has(id) || state.loading.has(id)) return;
    if (id === "DERIVED.TRADE.BALANCE") {
      void loadSeries(state, "NE.EXP.GNFS.CD").then(() => renderDetail());
      void loadSeries(state, "NE.IMP.GNFS.CD").then(() => renderDetail());
      return;
    }
    void loadSeries(state, id).then(() => {
      updateLatestFromStores();
      renderDetail();
    });
  }

  function updateLatestFromStores(): void {
    const max = maxObservedYear([main, compare]);
    if (!max) return;
    const wasPresent = year === latestYear;
    latestYear = Math.min(Math.max(latestYear, max), PRESENT_YEAR);
    if (wasPresent || year > latestYear) year = latestYear;
  }

  function schedulePanel(): void {
    window.clearTimeout(panelTimer);
    panelTimer = window.setTimeout(() => {
      if (!active || !selected) return;
      renderPanel();
      renderYears();
    }, 350);
  }

  /* ---------------- panel ---------------- */

  function renderPanel(): void {
    if (!panel) return;
    panel.innerHTML = panelMarkup();
    const selHost = opts.section.querySelector<HTMLElement>("[data-hist-selected]");
    if (selHost) {
      selHost.innerHTML = selected
        ? `<b>${flag(selected.iso2)} ${esc(selected.name)}</b><span>${esc(selected.region)} · selected year ${year}</span>
           <button class="hist-link" type="button" data-hist-global-view>RETURN TO GLOBAL VIEW</button>`
        : `<span>No country selected. Tap the Earth, or use search.</span>
           <button class="hist-link" type="button" data-hist-global-view>RETURN TO GLOBAL VIEW</button>`;
    }
    const mini = opts.section.querySelector<HTMLElement>("[data-hist-mini-milestones]");
    if (mini) {
      const list = milestonesFor(selected?.iso3 ?? null).slice(0, 3);
      mini.innerHTML = list.length
        ? list
            .map((m) => `<a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer"><b>${m.year}</b><span>${esc(m.title)}<i>${esc(m.country)} · ${esc(m.source)}</i></span></a>`)
            .join("")
        : `<p class="hist-fine">No documented milestone is listed for this country yet. Global events are in the Milestones tab.</p>`;
    }
  }

  function panelMarkup(): string {
    if (!selected) {
      return `<div class="hist-panel-empty">
        <b>HISTORICAL ECONOMY</b>
        <p>Click any country on the Earth, or search by name. The panel shows its record for ${year}.</p>
        <p>The world map shows ${esc(HEAT_INDICATORS.find((h) => h.id === heatIndicator)?.label ?? "one indicator")} for ${year}. Countries in grey have no observation for that year.</p>
        <p class="hist-fine">Start in 1960 and move year by year. Data availability changes a lot across countries and decades.</p>
      </div>`;
    }
    const head = `<div class="hist-country-head">
      <span class="hist-flag big">${flag(selected.iso2)}</span>
      <div>
        <div class="hist-country-name">${esc(selected.name)}</div>
        <div class="hist-country-sub">${esc(selected.region || "Region not supplied")} · ${esc(selected.income || "Income group not supplied")}</div>
      </div>
    </div>
    <div class="hist-facts">
      <span><i>CAPITAL</i>${esc(selected.capital || "Not supplied")}</span>
      <span><i>ISO 3</i>${esc(selected.iso3)}</span>
      <span><i>YEAR</i>${year}</span>
    </div>
    ${ecoMiniMarkup({ iso3: selected.iso3, name: selected.name }, calendarBundle, calendarLoading)}`;

    const total = WB_IDS.length;
    const loaded = main.map.size;
    if (main.bulkLoading && loaded === 0) {
      return `${head}<div class="hist-loading">LOADING ${total} WORLD BANK SERIES FOR ${esc(selected.name.toUpperCase())}…<i>One request. No value is estimated while it loads.</i></div>`;
    }
    if (main.done && loaded === 0) {
      return `${head}<div class="hist-error"><b>WORLD BANK DATA UNAVAILABLE</b><p>The request failed. No value is estimated. Try another country or reload later.</p></div>`;
    }

    const progress = !main.done
      ? `<div class="hist-progress">${loaded} OF ${total} WORLD BANK SERIES LOADED · values appear as each series arrives</div>`
      : "";

    const cats = HIST_CATEGORIES.map((cat) => {
      const rows = cat.indicators
        .map((ind) => {
          const points = pointsFrom(main, ind.id);
          const isDerived = !!ind.derived;
          const at = points.find((p) => p.year === year);
          const latest = latestOf(points);
          const failed = main.failed.has(ind.id) || (isDerived && ind.id === "DERIVED.TRADE.BALANCE" && (main.failed.has("NE.EXP.GNFS.CD") || main.failed.has("NE.IMP.GNFS.CD")));
          const loading = !isDerived && !main.map.has(ind.id) && !failed;
          const status = at ? `OBSERVED ${year}` : loading ? "LOADING…" : latest ? `NO ${year} VALUE · LATEST ${latest.year}` : failed ? "DATA UNAVAILABLE" : "NO OBSERVATIONS";
          return `<details class="hist-ind${at ? " has-value" : ""}">
            <summary>
              <span class="hist-ind-label">${esc(ind.label)}${ind.derived ? ` <i>DERIVED</i>` : ""}</span>
              <span class="hist-ind-value">${at ? fmtValue(at.value, ind.fmt) : "—"}</span>
              <span class="hist-ind-unit">${esc(ind.unit)}</span>
              <span class="hist-ind-status">${esc(status)}</span>
              ${points.length ? sparkSvg(points, year) : `<span class="hist-nospark">—</span>`}
            </summary>
            <div class="hist-ind-body">
              <p>${esc(ind.note)}</p>
              <dl>
                <div><dt>SELECTED YEAR</dt><dd>${year} · ${at ? fmtExact(at.value, ind.fmt) : "no observation"}</dd></div>
                <div><dt>OBSERVATION PERIOD</dt><dd>${points.length ? `${points[0].year}–${points[points.length - 1].year} (${points.length} years)` : "no observations"}</dd></div>
                <div><dt>DATA SOURCE</dt><dd>World Bank WDI · ${esc(ind.id)}</dd></div>
                <div><dt>UNIT</dt><dd>${esc(ind.unit)}</dd></div>
                <div><dt>AVAILABILITY</dt><dd>${esc(status)}${at?.obs ? ` · PROVIDER STATUS ${esc(at.obs)}` : ""}</dd></div>
              </dl>
            </div>
          </details>`;
        })
        .join("");
      const count = cat.indicators.filter((i) => pointsFrom(main, i.id).some((p) => p.year === year)).length;
      return `<details class="hist-cat" ${cat.id === "growth" ? "open" : ""}>
        <summary><span>${esc(cat.label)}</span><i>${count}/${cat.indicators.length} FOR ${year}</i></summary>
        ${rows}
      </details>`;
    }).join("");

    const miles = milestonesFor(selected.iso3).slice(0, 4);
    const milestoneBlock = miles.length
      ? `<div class="hist-panel-title hist-gap">MILESTONES <button class="hist-link" type="button" data-hist-tab="milestones">ALL →</button></div>
         <div class="hist-mini-milestones">${miles
           .map((m) => `<a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer"><b>${m.year}</b><span>${esc(m.title)}<i>${esc(m.source)}</i></span></a>`)
           .join("")}</div>`
      : "";

    return `${head}
      ${progress}
      <div class="hist-data-note">${year} values below are actual observations. A dash means the provider has no value for that year — nothing is filled in.</div>
      ${cats}
      ${milestoneBlock}
      <div class="hist-source">${esc(main.source || "World Bank Open Data · WDI")} · provider last updated ${esc(main.lastUpdated || "not supplied")} · ${loaded}/${total} series loaded${main.failed.size ? ` · ${main.failed.size} unavailable` : ""}</div>`;
  }

  /* ---------------- year ---------------- */

  function renderYears(): void {
    opts.section.querySelectorAll<HTMLElement>("[data-hist-year]").forEach((el) => (el.textContent = String(year)));
    const slider = opts.section.querySelector<HTMLInputElement>("[data-hist-slider]");
    if (slider) {
      slider.max = String(latestYear);
      slider.value = String(year);
    }
    const latestLabel = opts.section.querySelector<HTMLElement>("[data-hist-latest-label]");
    if (latestLabel) latestLabel.textContent = String(latestYear);
    const status = opts.section.querySelector<HTMLElement>("[data-hist-year-status]");
    if (status) status.textContent = year === latestYear ? "PRESENT · LATEST AVAILABLE DATA" : `HISTORICAL · ${latestYear - year} YEAR${latestYear - year === 1 ? "" : "S"} BEFORE PRESENT`;
    const line = opts.section.querySelector<HTMLElement>("[data-hist-data-line]");
    if (line) {
      if (!selected) line.textContent = "Select a country to see which indicators are observed for this year.";
      else {
        const observed = HIST_INDICATORS.filter((i) => pointsFrom(main, i.id).some((p) => p.year === year)).length;
        line.textContent = `${selected.name} · ${observed} of ${HIST_INDICATORS.length} indicators have an observation in ${year}. Others are shown as unavailable, not filled.${main.done ? "" : " Series still loading."}`;
      }
    }
    opts.section.querySelectorAll<HTMLButtonElement>("[data-hist-prev]").forEach((b) => (b.disabled = year <= HIST_START_YEAR));
    opts.section.querySelectorAll<HTMLButtonElement>("[data-hist-next]").forEach((b) => (b.disabled = year >= latestYear));
  }

  function scheduleHeat(): void {
    if (!heatOn) return;
    window.clearTimeout(heatTimer);
    heatTimer = window.setTimeout(() => void refreshHeat(), 320);
  }

  function setYear(next: number): void {
    const clamped = Math.max(HIST_START_YEAR, Math.min(latestYear, Math.round(next)));
    if (clamped === year) return;
    year = clamped;
    renderYears();
    if (active && selected) renderPanel();
    renderDetail();
    scheduleHeat();
  }

  /* ---------------- heat map ---------------- */

  function heatDef() {
    return HEAT_INDICATORS.find((h) => h.id === heatIndicator) ?? HEAT_INDICATORS[0];
  }

  async function refreshHeat(): Promise<void> {
    const def = heatDef();
    const req = ++heatReq;
    heatLoading = true;
    heatError = false;
    const legend = opts.section.querySelector<HTMLElement>("[data-hist-legend]");
    if (legend) legend.innerHTML = `<span>LOADING ${esc(def.label.toUpperCase())} FOR ${year}…</span>`;
    try {
      const data = await loadWbMap(def.id, year);
      if (disposed || req !== heatReq || !active) return;
      heatData = data;
      const colors: Record<string, string | null> = {};
      for (const c of countries) colors[c.iso3] = heatColor(def, data.values[c.iso3]);
      opts.getGlobe()?.setHeatColors(colors);
      heatLoading = false;
      renderLegend();
    } catch {
      if (disposed || req !== heatReq || !active) return;
      heatLoading = false;
      heatError = true;
      heatData = null;
      opts.getGlobe()?.setHeatColors({});
      renderLegend();
    }
  }

  function renderLegend(): void {
    const legend = opts.section.querySelector<HTMLElement>("[data-hist-legend]");
    if (!legend) return;
    const def = heatDef();
    if (!heatOn) {
      legend.innerHTML = `<span>HEATMAP OFF. The Earth still selects every country.</span>`;
      return;
    }
    if (heatLoading) {
      legend.innerHTML = `<span>LOADING ${esc(def.label.toUpperCase())} FOR ${year}…</span>`;
      return;
    }
    if (heatError || !heatData) {
      legend.innerHTML = `<b>MAP DATA UNAVAILABLE FOR ${year}</b><span>No value is estimated. Try another year.</span>`;
      return;
    }
    const count = Object.keys(heatData.values).length;
    const fmt = def.id.includes("PCAP.CD") ? "usd" : "pct";
    const mid = def.mode === "div" ? 0 : (def.min + def.max) / 2;
    const gradient = def.mode === "div"
      ? `linear-gradient(90deg, ${heatColor(def, def.min)} 0%, #1b2622 50%, ${heatColor(def, def.max)} 100%)`
      : `linear-gradient(90deg, ${heatColor(def, def.min)} 0%, ${heatColor(def, (def.min + def.max) / 2)} 55%, ${heatColor(def, def.max)} 100%)`;
    legend.innerHTML = `<div class="hist-legend-title"><b>${esc(def.label.toUpperCase())}</b><span>${year} · ${count} COUNTRIES WITH DATA</span></div>
      <div class="hist-gradient" style="background:${gradient}"></div>
      <div class="hist-legend-scale"><span>${esc(fmtValue(def.min, fmt))}</span><span>${esc(fmtValue(mid, fmt))}</span><span>${esc(fmtValue(def.max, fmt))}</span></div>
      <p class="hist-fine">${esc(def.note)}</p>
      <p class="hist-fine">${esc(heatData.source)} · updated ${esc(heatData.lastUpdated || "not supplied")} · ${esc(def.unit)}</p>`;
  }

  /* ---------------- detail views ---------------- */

  function trendView(): string {
    if (!selected) return `<div class="hist-empty">Select a country to draw its historical chart.</div>`;
    const ind = HIST_INDICATOR_MAP.get(trendIndicator) ?? HIST_INDICATORS[0];
    const points = pointsFrom(main, ind.id);
    const failed = main.failed.has(ind.id);
    if (!points.length && !failed && (main.loading.has(ind.id) || !main.done || main.bulkLoading)) {
      return `<div class="hist-empty">LOADING ${esc(ind.label.toUpperCase())}…</div>`;
    }
    if (!points.length) return `<div class="hist-empty">No ${esc(ind.label.toLowerCase())} observations are available for ${esc(selected.name)}. No value is estimated.</div>`;
    return `<div class="hist-chart-wrap">
      ${chartSvg([{ label: selected.name, color: "#00e676", points, ind }], year, latestYear)}
    </div>
    <div class="hist-chart-meta">
      <div><b>${esc(ind.label)}</b><span>${esc(ind.note)}</span></div>
      <div><span>OBSERVATIONS</span><b>${points.length ? `${points[0].year}–${points[points.length - 1].year}` : "none"}</b></div>
      <div><span>SELECTED YEAR</span><b>${points.some((p) => p.year === year) ? "OBSERVED" : "NO VALUE"}</b></div>
      <div><span>SOURCE</span><b>World Bank WDI</b></div>
    </div>`;
  }

  function snapshotView(): string {
    if (!selected) return `<div class="hist-empty">Select a country to see the single-year snapshot.</div>`;
    if (!main.map.size) return `<div class="hist-empty">${main.done ? "World Bank data unavailable." : "Loading historical series…"}</div>`;
    return `<div class="hist-snapshot">
      <div class="hist-snapshot-head"><b>${esc(selected.name)} · ${year}</b><span>${HIST_INDICATORS.length} indicators</span></div>
      ${HIST_CATEGORIES.map((cat) => `<div class="hist-snap-cat"><h4>${esc(cat.label)}</h4>
        ${cat.indicators
          .map((ind) => {
            const points = pointsFrom(main, ind.id);
            const at = points.find((p) => p.year === year);
            const latest = latestOf(points);
            const loading = !main.map.has(ind.id) && !main.failed.has(ind.id);
            return `<div class="hist-snap-row">
              <span>${esc(ind.label)}</span>
              <b>${at ? fmtValue(at.value, ind.fmt) : "—"}</b>
              <i>${esc(ind.unit)}</i>
              <em>${at ? "OBSERVED" : loading ? "LOADING" : latest ? `LATEST ${latest.year}` : "NO DATA"}</em>
            </div>`;
          })
          .join("")}
      </div>`).join("")}
    </div>`;
  }

  function compareView(): string {
    if (!selected) return `<div class="hist-empty">Select a first country, then add a second country to compare.</div>`;
    if (!compareCountry) return `<div class="hist-empty">Use “ADD A SECOND COUNTRY” on the left to compare ${esc(selected.name)} with another economy.</div>`;
    const ind = HIST_INDICATOR_MAP.get(compareIndicator) ?? HIST_INDICATORS[0];
    const a = pointsFrom(main, ind.id);
    const b = pointsFrom(compare, ind.id);
    const loading = main.loading.has(ind.id) || compare.loading.has(ind.id) || !main.done || main.bulkLoading || compare.bulkLoading || !compare.done;
    if ((!a.length || !b.length) && loading) return `<div class="hist-empty">LOADING BOTH HISTORICAL SERIES…</div>`;
    if (!a.length || !b.length) {
      return `<div class="hist-empty">One country has no ${esc(ind.label.toLowerCase())} series. No comparison is drawn from estimates.</div>`;
    }
    return `<div class="hist-chart-wrap">
      ${chartSvg(
        [
          { label: selected.name, color: "#00e676", points: a, ind },
          { label: compareCountry.name, color: "#ffb347", points: b, ind },
        ],
        year,
        latestYear,
      )}
    </div>
    <div class="hist-chart-meta">
      <div><b>${esc(ind.label)}</b><span>${esc(ind.note)}</span></div>
      <div><span>${esc(selected.name)}</span><b>${a.length ? `${a[0].year}–${a[a.length - 1].year}` : "no data"}</b></div>
      <div><span>${esc(compareCountry.name)}</span><b>${b.length ? `${b[0].year}–${b[b.length - 1].year}` : "no data"}</b></div>
      <div><span>COMPARABILITY</span><b>SAME UNIT</b></div>
    </div>
    <p class="hist-fine">Both lines use the same indicator and unit. Different statistical definitions still apply between countries.</p>`;
  }

  function milestoneView(): string {
    const own = milestonesFor(selected?.iso3 ?? null);
    const global = selected ? milestonesFor(null) : [];
    const list = [...own, ...global];
    const title = selected ? `${selected.name} and the world` : "World milestones";
    return `<div class="hist-milestones">
      <div class="hist-milestone-head"><b>${esc(title)}</b><span>Documented events only · source links open the original publisher</span></div>
      ${list.length
        ? list
            .map(
              (m) => `<article class="hist-milestone">
                <div class="hist-mile-year">${m.year}</div>
                <div>
                  <h4>${esc(m.title)}</h4>
                  <p>${esc(m.text)}</p>
                  <a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${esc(m.source)} ↗</a>
                </div>
              </article>`,
            )
            .join("")
        : `<div class="hist-empty">No documented milestone is listed for this country in this release.</div>`}
    </div>`;
  }

  function renderDetail(): void {
    if (!detailBody) return;
    if (detailTools) {
      detailTools.innerHTML =
        tab === "trend" && selected
          ? `<label class="hist-tool-label">INDICATOR
               <select class="glob-select" data-hist-trend-indicator aria-label="Trend indicator">
                 ${HIST_INDICATORS.map((i) => `<option value="${esc(i.id)}"${i.id === trendIndicator ? " selected" : ""}>${esc(i.label)}</option>`).join("")}
               </select>
             </label>`
          : tab === "compare" && selected
            ? `<label class="hist-tool-label">INDICATOR
                 <select class="glob-select" data-hist-compare-indicator aria-label="Comparison indicator">
                   ${HIST_INDICATORS.map((i) => `<option value="${esc(i.id)}"${i.id === compareIndicator ? " selected" : ""}>${esc(i.label)}</option>`).join("")}
                 </select>
               </label>`
            : "";
    }
    detailBody.innerHTML =
      tab === "trend"
        ? trendView()
        : tab === "snapshot"
          ? snapshotView()
          : tab === "compare"
            ? compareView()
            : tab === "releases"
              ? `<div class="eco-hist" data-eco-hist></div>`
              : milestoneView();
    if (tab === "releases") {
      ecoHist.mount(detailBody.querySelector<HTMLElement>("[data-eco-hist]"));
      if (attrib) {
        attrib.textContent =
          "Source: the connected live calendar feed for scheduled releases and published actual figures. World Bank annual values are separate. Missing figures are gaps, never estimates.";
      }
    } else if (attrib) {
      const updated = newestUpdate([main, compare]);
      attrib.textContent = selected
        ? `Source: ${main.source || "World Bank Open Data · WDI"} · ${updated ? `provider last updated ${updated}` : "last update not supplied"} · values are published observations; missing years are gaps.`
        : "Source: World Bank Open Data · World Development Indicators. Values are published observations, not estimates from this site.";
    }
    opts.section.querySelectorAll<HTMLElement>("[data-hist-tab]").forEach((b) => {
      if (b.closest(".hist-tabs")) b.setAttribute("aria-selected", String(b.dataset.histTab === tab));
    });
  }

  /* ---------------- selection ---------------- */

  function selectCountry(iso3: string | null): void {
    if (!iso3) {
      selected = null;
      main.req++;
      main = newSeriesState();
      ecoHist.setSelection(null);
      opts.getGlobe()?.setSelectedCountry(null);
      renderPanel();
      renderDetail();
      renderYears();
      return;
    }
    const c = countryByIso.get(iso3);
    if (!c) {
      if (!countries.length && !countriesError) {
        pendingIso3 = iso3;
        ensureCountries();
      }
      return;
    }
    selected = c;
    ecoHist.setSelection({ iso3: c.iso3, name: c.name });
    main.req++;
    main = newSeriesState(iso3);
    const [lat, lon] = coordsOf(c);
    const globe = opts.getGlobe();
    globe?.setSelectedCountry(iso3);
    globe?.focusLatLon(lat, lon);
    if (search) search.value = c.name;
    if (search) search.setAttribute("aria-expanded", "false");
    if (searchResults) searchResults.hidden = true;
    renderPanel();
    renderYears();
    renderDetail();
    opts.openSheet();
    loadCountryAll(main);
    if (tab === "compare" && compareCountry) loadCountryAll(compare);
  }

  function selectCompare(iso3: string): void {
    const c = countryByIso.get(iso3);
    if (!c) return;
    compareCountry = c;
    compare.req++;
    compare = newSeriesState(iso3);
    loadCountryAll(compare);
    if (compareSearch) compareSearch.value = "";
    if (compareResults) compareResults.hidden = true;
    const host = opts.section.querySelector<HTMLElement>("[data-hist-compare-current]");
    if (host) host.innerHTML = `<b>${flag(c.iso2)} ${esc(c.name)}</b><button class="hist-link" type="button" data-hist-compare-clear>CLEAR</button>`;
    if (tab === "compare") renderDetail();
  }

  function resetGlobalView(): void {
    selectCountry(null);
    if (search) search.value = "";
    if (searchResults) searchResults.hidden = true;
    opts.getGlobe()?.setSelectedCountry(null);
    opts.getGlobe()?.reset();
    opts.getGlobe()?.setAutoRotate(false);
    if (heatOn) void refreshHeat();
    renderDetail();
  }

  /* ---------------- lifecycle ---------------- */

  function ensureCountries(): void {
    if (countries.length || countriesError) return;
    void loadWbCountries()
      .then((data) => {
        if (disposed) return;
        if (data.status !== "connected" || !data.countries.length) throw new Error("empty");
        countries = data.countries;
        countryByIso = new Map(countries.map((c) => [c.iso3, c]));
        if (search) search.placeholder = `Search ${countries.length} countries — India, Japan, Brazil…`;
        if (pendingIso3) {
          const iso = pendingIso3;
          pendingIso3 = null;
          selectCountry(iso);
        } else if (selected) {
          const again = countryByIso.get(selected.iso3);
          if (again) selected = again;
        }
        // A query typed while the list was loading must resolve now.
        if (search && search.value.trim()) renderSearch(search, searchResults, findCountries(search.value), "main");
        if (compareSearch && compareSearch.value.trim()) {
          renderSearch(compareSearch, compareResults, findCountries(compareSearch.value), "compare");
        }
      })
      .catch(() => {
        if (disposed) return;
        countriesError = true;
        if (search) search.placeholder = "Country list unavailable — try again shortly";
        if (search && search.value.trim()) renderSearch(search, searchResults, [], "main");
      });
  }

  function activate(): void {
    active = true;
    opts.section.classList.add("hist-mode");
    if (shell) shell.hidden = false;
    if (controls) controls.hidden = false;
    if (bottom) bottom.hidden = false;
    ensureCountries();
    renderYears();
    renderPanel();
    renderDetail();
    const globe = opts.getGlobe();
    globe?.setMode("history");
    globe?.setHistory(true);
    if (heatOn) void refreshHeat();
    else renderLegend();
  }

  function deactivate(): void {
    active = false;
    opts.section.classList.remove("hist-mode");
    if (shell) shell.hidden = true;
    if (controls) controls.hidden = true;
    if (bottom) bottom.hidden = true;
    if (tooltip) tooltip.hidden = true;
    const globe = opts.getGlobe();
    globe?.setHistory(false);
    globe?.setSelectedCountry(null);
    globe?.setHeatColors(null);
    heatReq++;
    main.req++;
    compare.req++;
  }

  function setHover(id: string | null, name?: string): void {
    if (!tooltip || !active) return;
    if (!id) {
      tooltip.hidden = true;
      return;
    }
    const c = countryByIso.get(id);
    const label = c?.name ?? name ?? id;
    tooltip.innerHTML = `<b>${flag(c?.iso2 ?? "")} ${esc(label)}</b><span>${c ? `${esc(c.region)} · ${esc(c.iso3)}` : "No World Bank profile in this release"}</span>`;
    tooltip.hidden = false;
  }

  /* ---------------- events ---------------- */

  const onClick = (e: MouseEvent): void => {
    const t = e.target as HTMLElement;
    const pick = t.closest<HTMLElement>("[data-hist-pick]");
    if (pick?.dataset.histPick) {
      if (pick.dataset.histPickKind === "compare") selectCompare(pick.dataset.histPick);
      else selectCountry(pick.dataset.histPick);
      return;
    }
    if (t.closest("[data-hist-search-go]")) {
      const first = suggestions[0] ?? findCountries(search?.value ?? "")[0];
      if (first) selectCountry(first.iso3);
      else renderSearch(search, searchResults, findCountries(search?.value ?? ""), "main");
      return;
    }
    if (t.closest("[data-hist-search-clear]")) {
      if (search) search.value = "";
      if (searchResults) searchResults.hidden = true;
      selectCountry(null);
      return;
    }
    if (t.closest("[data-hist-global-view]")) {
      resetGlobalView();
      return;
    }
    if (t.closest("[data-hist-present]")) {
      opts.onPresent();
      return;
    }
    if (t.closest("[data-hist-latest]")) {
      setYear(latestYear);
      return;
    }
    const jump = t.closest<HTMLElement>("[data-hist-jump]");
    if (jump?.dataset.histJump) {
      setYear(Number(jump.dataset.histJump));
      return;
    }
    if (t.closest("[data-hist-prev]")) {
      setYear(year - 1);
      return;
    }
    if (t.closest("[data-hist-next]")) {
      setYear(year + 1);
      return;
    }
    if (t.closest("[data-hist-heat]")) {
      heatOn = !heatOn;
      const btn = opts.section.querySelector<HTMLElement>("[data-hist-heat]");
      if (btn) {
        btn.textContent = `HEATMAP · ${heatOn ? "ON" : "OFF"}`;
        btn.setAttribute("aria-pressed", String(heatOn));
      }
      if (heatOn) void refreshHeat();
      else {
        opts.getGlobe()?.setHeatColors(null);
        renderLegend();
      }
      return;
    }
    const tabBtn = t.closest<HTMLElement>("[data-hist-tab]");
    if (tabBtn?.dataset.histTab) {
      tab = tabBtn.dataset.histTab as typeof tab;
      renderDetail();
      const body = opts.section.querySelector<HTMLElement>("[data-hist-bottom]");
      if (body) body.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (t.closest("[data-hist-compare-clear]")) {
      compareCountry = null;
      compare.req++;
      compare = newSeriesState();
      const host = opts.section.querySelector<HTMLElement>("[data-hist-compare-current]");
      if (host) host.textContent = "No comparison country.";
      renderDetail();
      return;
    }
  };

  const onInput = (e: Event): void => {
    const t = e.target as HTMLElement;
    if (t === search) {
      renderSearch(search, searchResults, findCountries(search?.value ?? ""), "main");
      return;
    }
    if (t === compareSearch) {
      renderSearch(compareSearch, compareResults, findCountries(compareSearch?.value ?? ""), "compare");
    }
  };

  const onChange = (e: Event): void => {
    const t = e.target as HTMLInputElement;
    if (t.matches("[data-hist-slider]")) {
      setYear(Number(t.value));
      return;
    }
    if (t.matches("[data-hist-heat-indicator]")) {
      heatIndicator = t.value;
      if (heatOn) void refreshHeat();
      return;
    }
    if (t.matches("[data-hist-trend-indicator]")) {
      trendIndicator = t.value;
      ensureSeries(main, trendIndicator);
      renderDetail();
      return;
    }
    if (t.matches("[data-hist-compare-indicator]")) {
      compareIndicator = t.value;
      ensureSeries(compare, compareIndicator);
      ensureSeries(main, compareIndicator);
      renderDetail();
    }
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    const t = e.target as HTMLElement;
    if (t !== search || !search) return;
    if (!suggestions.length && e.key !== "Escape" && e.key !== "Enter") return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIndex = Math.min(suggestions.length - 1, activeIndex + 1);
      paintActive();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIndex = Math.max(0, activeIndex - 1);
      paintActive();
    } else if (e.key === "Enter") {
      const pick = suggestions[activeIndex >= 0 ? activeIndex : 0];
      if (pick) {
        e.preventDefault();
        selectCountry(pick.iso3);
      }
    } else if (e.key === "Escape") {
      if (searchResults) searchResults.hidden = true;
      search.setAttribute("aria-expanded", "false");
      activeIndex = -1;
    }
  };

  function paintActive(): void {
    if (!searchResults) return;
    searchResults.querySelectorAll<HTMLElement>("[data-hist-pick]").forEach((el, i) => {
      el.classList.toggle("is-active", i === activeIndex);
      if (i === activeIndex) el.scrollIntoView({ block: "nearest" });
    });
    const current = suggestions[activeIndex];
    if (search && current) search.setAttribute("aria-activedescendant", `hist-opt-${current.iso3}-main`);
    else search?.removeAttribute("aria-activedescendant");
  }

  const onDocClick = (e: MouseEvent): void => {
    if (!shell) return;
    const t = e.target as Node;
    if (t === search || searchResults?.contains(t) || t === compareSearch || compareResults?.contains(t)) return;
    if (searchResults) searchResults.hidden = true;
    if (compareResults) compareResults.hidden = true;
    search?.setAttribute("aria-expanded", "false");
  };

  opts.section.addEventListener("click", onClick);
  opts.section.addEventListener("input", onInput);
  opts.section.addEventListener("change", onChange);
  opts.section.addEventListener("keydown", onKeyDown);
  document.addEventListener("click", onDocClick);

  const heatSelect = opts.section.querySelector<HTMLSelectElement>("[data-hist-heat-indicator]");
  if (heatSelect) {
    heatSelect.innerHTML = HEAT_INDICATORS.map((h) => `<option value="${esc(h.id)}">${esc(h.label)} · ${esc(h.unit)}</option>`).join("");
    heatSelect.value = heatIndicator;
  }

  return {
    activate,
    deactivate,
    isActive: () => active,
    selectCountry,
    setHover,
    setCalendar(bundle, isLoading = false, _error = false) {
      calendarBundle = bundle;
      calendarLoading = isLoading;
      ecoHist.setCalendar(bundle, isLoading, _error);
      if (active) {
        renderPanel();
        if (tab === "releases") renderDetail();
      }
    },
    onGlobeReady() {
      if (active) {
        opts.getGlobe()?.setMode("history");
        opts.getGlobe()?.setHistory(true);
        if (heatOn) void refreshHeat();
      }
    },
    destroy() {
      disposed = true;
      window.clearTimeout(heatTimer);
      window.clearTimeout(panelTimer);
      ecoHist.destroy();
      opts.section.removeEventListener("click", onClick);
      opts.section.removeEventListener("input", onInput);
      opts.section.removeEventListener("change", onChange);
      opts.section.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onDocClick);
      heatReq++;
      main.req++;
      compare.req++;
    },
  };
}
