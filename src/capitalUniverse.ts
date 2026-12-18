/**
 * AKVERSE GLOBAL CAPITAL FLOW UNIVERSE — Section 10 (/capital-flow-universe).
 *
 * Interactive 2D world map of reported international capital movements,
 * country intelligence, capital-flow explorer, historical timeline, global
 * analytics, relationship network, research insights and a retrieval-based
 * AI research assistant.
 *
 * Data: World Bank WDI via DBnomics, IMF PIP and DIP, UN Comtrade.
 * All values are latest reported statistics, not real-time transfers.
 * Missing data is labelled unavailable and never estimated.
 */
import "./capitalUniverse.css";

function esc(s: unknown): string {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
function fmtUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(Number(v))) return "Unavailable";
  const n = Number(v);
  const abs = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}
function fmtPct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(Number(v))) return "—";
  return `${Number(v) >= 0 ? "+" : ""}${Number(v).toFixed(1)}%`;
}
function fmtTime(iso: string | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
}
function flagEmoji(iso2: string): string {
  const s = String(iso2 || "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(s)) return "";
  return String.fromCodePoint(...[...s].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
function safeUrl(u: string): string {
  return /^https?:\/\//i.test(u || "") ? u : "";
}

async function apiGet(path: string): Promise<any> {
  const res = await fetch(path, { headers: { accept: "application/json" } });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.message) || `Request failed (${res.status})`);
  if (!data) throw new Error("Empty response");
  return data;
}

type GeoFeature = {
  id: string;
  name: string;
  label: [number, number] | null;
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] };
};
type CountryMeta = { iso3: string; iso2: string; name: string; region: string; lat: number; lon: number };
type Pair = { from: string; to: string; value: number };
type Snapshot = {
  generatedAt: string;
  period: number;
  basis: string;
  sources: { name: string; url: string; use: string }[];
  methodology: string;
  limitations: string[];
  portfolio: { total: Pair[]; equity: Pair[]; debt: Pair[] };
  direct: { inward: Pair[]; outward: Pair[] };
};

const W = 1000;
const H = 500;

const CATEGORIES = [
  { id: "fdi", label: "FDI", help: "Foreign direct investment: reported annual net flows and bilateral direct investment positions." },
  { id: "fpi", label: "FPI", help: "Foreign portfolio investment: reported portfolio equity flows and bilateral portfolio positions." },
  { id: "equity", label: "EQUITY", help: "Cross-border equity: reported portfolio equity flows and equity securities positions." },
  { id: "bonds", label: "BONDS", help: "Cross-border bond positions: reported long-term debt securities holdings." },
  { id: "reserves", label: "FX & RESERVES", help: "Official reserve assets. Reserve changes are not capital transfers." },
  { id: "commodities", label: "COMMODITIES", help: "Physical commodity trade. Not a financial investment flow." },
] as const;
type CategoryId = (typeof CATEGORIES)[number]["id"];

const TABS = [
  { id: "explorer", label: "CAPITAL FLOW EXPLORER" },
  { id: "timeline", label: "HISTORICAL TIMELINE" },
  { id: "network", label: "RELATIONSHIP NETWORK" },
  { id: "insights", label: "RESEARCH INSIGHTS" },
  { id: "ai", label: "AI RESEARCH ASSISTANT" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const AI_SUGGESTIONS = [
  "Where is global capital moving?",
  "Which countries received the most FDI?",
  "Compare India's FDI inflows with Singapore.",
  "How have foreign portfolio flows changed?",
  "Which regions attract the most international investment?",
  "Explain the difference between FDI and FPI.",
];

function project(lon: number, lat: number): [number, number] {
  return [((lon + 180) / 360) * W, ((90 - lat) / 180) * H];
}
function ringPath(ring: number[][]): string {
  let out = "";
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    if (!Array.isArray(p) || p.length < 2) continue;
    const [x, y] = project(Number(p[0]), Number(p[1]));
    out += `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
  }
  return out ? out + "Z" : "";
}
function featurePath(f: GeoFeature): string {
  const g = f.geometry;
  if (!g) return "";
  const polygons = g.type === "Polygon" ? [g.coordinates as number[][][]] : (g.coordinates as number[][][][]);
  let d = "";
  for (const poly of polygons) {
    if (!Array.isArray(poly)) continue;
    for (const ring of poly) if (Array.isArray(ring)) d += ringPath(ring as number[][]);
  }
  return d;
}

function lineChart(points: { year: number; value: number | null }[], color = "#00e676", label = ""): string {
  const pts = points.filter((p) => p.value !== null && Number.isFinite(Number(p.value))) as { year: number; value: number }[];
  if (pts.length < 2) return `<div class="cap-empty-inline">Not enough reported years for a trend chart.</div>`;
  const w = 560;
  const h = 150;
  const pad = { l: 46, r: 12, t: 12, b: 24 };
  const ys = pts.map((p) => p.value);
  let min = Math.min(...ys);
  let max = Math.max(...ys);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const x = (i: number) => pad.l + (i / (pts.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (h - pad.t - pad.b);
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const zeroY = y(0);
  const grid = [0, 0.5, 1].map((t) => {
    const yy = pad.t + t * (h - pad.t - pad.b);
    return `<line x1="${pad.l}" y1="${yy.toFixed(1)}" x2="${w - pad.r}" y2="${yy.toFixed(1)}" stroke="rgba(191,197,202,0.12)" stroke-width="0.6"/>`;
  }).join("");
  const dots = pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="2.4" fill="${color}"><title>${p.year}: ${fmtUsd(p.value)}</title></circle>`).join("");
  const labels = pts.map((p, i) => (i === 0 || i === pts.length - 1 || i === Math.floor(pts.length / 2) ? `<text x="${x(i).toFixed(1)}" y="${h - 6}" fill="#8b9298" font-size="8" text-anchor="middle">${p.year}</text>` : "")).join("");
  return `<svg class="cap-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label || "Trend chart")}">
    ${grid}
    ${min < 0 && max > 0 ? `<line x1="${pad.l}" y1="${zeroY.toFixed(1)}" x2="${w - pad.r}" y2="${zeroY.toFixed(1)}" stroke="rgba(191,197,202,0.35)" stroke-width="0.8" stroke-dasharray="3 3"/>` : ""}
    <path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}${labels}
    <text x="4" y="${pad.t + 8}" fill="#8b9298" font-size="8">${esc(fmtUsd(max))}</text>
    <text x="4" y="${h - pad.b}" fill="#8b9298" font-size="8">${esc(fmtUsd(min))}</text>
  </svg>`;
}

export function capitalUniverseMarkup(): string {
  return `
  <section class="section capital-section" id="capital-flow-universe" data-idx="10" data-route="/capital-flow-universe" aria-labelledby="capital-title">
    <div class="section-inner">
      <div class="panel capital-panel" data-cap-root>
        <div class="capital-head">
          <div>
            <div class="eyebrow">10 / GLOBAL CAPITAL FLOW UNIVERSE</div>
            <h2 class="section-title" id="capital-title">Follow the Movement of <em>Global Capital.</em></h2>
            <p class="capital-lede">Explore reported international capital movements, financial connections and changes in global asset allocation on an interactive 2D world map. Sources: World Bank WDI, IMF PIP and DIP, UN Comtrade. Latest reported statistics, not real-time transfers. Missing data is labelled, never invented.</p>
          </div>
          <div class="capital-headmeta">
            <span class="tag green">LATEST REPORTED DATA</span>
            <span class="tag amber">RESEARCH ONLY · NOT INVESTMENT ADVICE</span>
          </div>
        </div>

        <div class="capital-toolbar">
          <div class="capital-search">
            <input type="search" data-cap-search placeholder="Search a country…" aria-label="Search country" autocomplete="off" maxlength="60" />
            <div class="capital-search-results" data-cap-search-results hidden></div>
          </div>
          <label class="capital-field"><span>YEAR</span><select data-cap-year aria-label="Reporting year"></select></label>
          <div class="capital-cats" role="group" aria-label="Capital flow category">
            ${CATEGORIES.map((c, i) => `<button type="button" class="capital-cat" data-cap-cat="${c.id}" aria-pressed="${i === 0 ? "true" : "false"}" title="${esc(c.help)}">${esc(c.label)}</button>`).join("")}
          </div>
          <span class="capital-fresh" data-cap-fresh>LOADING…</span>
        </div>

        <div class="capital-map-wrap">
          <div class="capital-stage" data-cap-stage>
            <svg class="capital-map" data-cap-map viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="application" aria-label="Interactive 2D world map of reported global capital flows. Select a country to open its intelligence panel. Drag to pan and scroll to zoom.">
              <defs>
                <radialGradient id="cap-ocean" cx="50%" cy="45%" r="75%"><stop offset="0%" stop-color="#0b0f11"/><stop offset="100%" stop-color="#050505"/></radialGradient>
                <pattern id="cap-grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="rgba(191,197,202,0.04)" stroke-width="0.5"/></pattern>
                <marker id="cap-arrow-green" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 Z" fill="#00e676"/></marker>
                <marker id="cap-arrow-silver" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 Z" fill="#bfc5ca"/></marker>
              </defs>
              <rect x="0" y="0" width="${W}" height="${H}" fill="url(#cap-ocean)"/>
              <rect x="0" y="0" width="${W}" height="${H}" fill="url(#cap-grid)"/>
              <g data-cap-viewport>
                <g data-cap-countries></g>
                <g data-cap-flows></g>
                <g data-cap-labels></g>
              </g>
            </svg>
            <div class="capital-loading" data-cap-loading>LOADING WORLD MAP AND CAPITAL DATA…</div>
            <div class="capital-tooltip" data-cap-tooltip hidden></div>
            <div class="capital-legend" data-cap-legend></div>
            <div class="capital-map-controls" role="group" aria-label="Map zoom controls">
              <button type="button" data-cap-zoom-in aria-label="Zoom in">+</button>
              <button type="button" data-cap-zoom-out aria-label="Zoom out">−</button>
              <button type="button" data-cap-reset aria-label="Reset map view">RESET</button>
            </div>
          </div>
          <div class="capital-status" data-cap-status><span>CONNECTING TO SOURCES…</span></div>
          <div class="capital-flow-detail" data-cap-flow-detail hidden></div>
        </div>

        <div class="capital-country" data-cap-country aria-live="polite"></div>
        <div class="capital-analytics" data-cap-analytics></div>

        <nav class="capital-tabs" role="tablist" aria-label="Capital flow research tools">
          ${TABS.map((t, i) => `<button type="button" role="tab" class="capital-tab" data-cap-tab="${t.id}" aria-selected="${i === 0 ? "true" : "false"}">${esc(t.label)}</button>`).join("")}
        </nav>
        <div class="capital-pane" data-cap-pane="explorer"></div>
        <div class="capital-pane" data-cap-pane="timeline" hidden></div>
        <div class="capital-pane" data-cap-pane="network" hidden></div>
        <div class="capital-pane" data-cap-pane="insights" hidden></div>
        <div class="capital-pane" data-cap-pane="ai" hidden></div>

        <p class="capital-footnote">GLOBAL CAPITAL FLOW UNIVERSE · Reported statistics only. Bilateral values are positions (stocks), not transaction flows. Reserve changes are not capital transfers. Commodity figures are physical trade, not financial flows. Nothing here is investment advice.</p>
      </div>
    </div>
  </section>`;
}

export function mountCapitalUniverse(root: ParentNode): void {
  const section = root.querySelector<HTMLElement>("#capital-flow-universe");
  if (!section) return;
  const sec = section;
  const $ = <T extends Element>(sel: string): T => sec.querySelector(sel) as T;
  const $$ = <T extends Element>(sel: string): T[] => Array.from(section.querySelectorAll<T>(sel));

  const svg = $<SVGSVGElement>("[data-cap-map]");
  const viewport = $<SVGGElement>("[data-cap-viewport]");
  const countriesLayer = $<SVGGElement>("[data-cap-countries]");
  const flowsLayer = $<SVGGElement>("[data-cap-flows]");
  const labelsLayer = $<SVGGElement>("[data-cap-labels]");
  const stage = $<HTMLElement>("[data-cap-stage]");
  const loading = $<HTMLElement>("[data-cap-loading]");
  const tooltip = $<HTMLElement>("[data-cap-tooltip]");
  const legend = $<HTMLElement>("[data-cap-legend]");
  const statusbar = $<HTMLElement>("[data-cap-status]");
  const flowDetail = $<HTMLElement>("[data-cap-flow-detail]");
  const countryHost = $<HTMLElement>("[data-cap-country]");
  const analyticsHost = $<HTMLElement>("[data-cap-analytics]");
  const yearSelect = $<HTMLSelectElement>("[data-cap-year]");
  const searchInput = $<HTMLInputElement>("[data-cap-search]");
  const searchResults = $<HTMLElement>("[data-cap-search-results]");
  const freshEl = $<HTMLElement>("[data-cap-fresh]");
  const pane = (id: TabId): HTMLElement => $<HTMLElement>(`[data-cap-pane="${id}"]`);

  let geo: GeoFeature[] = [];
  let meta: Record<string, CountryMeta> = {};
  let snapshot: Snapshot | null = null;
  let overview: any = null;
  let insights: any = null;
  let category: CategoryId = "fdi";
  let year = 2024;
  let selectedIso = "";
  let countryData: any = null;
  let countryLoading = false;
  let countryError = "";
  let commoditiesData: any = null;
  let commoditiesLoading = false;
  let activeTab: TabId = "explorer";
  let mapView = { k: 1, tx: 0, ty: 0 };
  let flowIndex: { from: string; to: string; value: number; label: string; basis: string; source: string; period: number | null }[] = [];
  let networkMode: "all" | "direct" | "portfolio" = "all";
  let networkExpanded = false;
  let timelineDragging = false;
  let explorerResult: any = null;
  let explorerError = "";
  let explorerLoading = false;
  let explorerA = "IND";
  let explorerB = "USA";
  let aiResult: any = null;
  let aiLoading = false;
  let aiError = "";
  let aiQuestion = "";
  let disposed = false;

  const overviewCache = new Map<number, any>();
  const countryCache = new Map<string, any>();
  const insightsCache = new Map<number, any>();

  const countryName = (iso: string): string => meta[iso]?.name || iso;
  const countryFlag = (iso: string): string => flagEmoji(meta[iso]?.iso2 || "");

  function setStatus(text: string): void {
    statusbar.innerHTML = `<span>${esc(text)}</span>`;
  }

  function updateTransform(): void {
    mapView.tx = Math.max(W - W * mapView.k, Math.min(0, mapView.tx));
    mapView.ty = Math.max(H - H * mapView.k, Math.min(0, mapView.ty));
    viewport.setAttribute("transform", `translate(${mapView.tx.toFixed(2)} ${mapView.ty.toFixed(2)}) scale(${mapView.k.toFixed(4)})`);
  }
  function zoomAt(factor: number, cx = W / 2, cy = H / 2): void {
    const next = Math.max(1, Math.min(12, mapView.k * factor));
    if (next === mapView.k) return;
    const wx = (cx - mapView.tx) / mapView.k;
    const wy = (cy - mapView.ty) / mapView.k;
    mapView.k = next;
    mapView.tx = cx - wx * mapView.k;
    mapView.ty = cy - wy * mapView.k;
    updateTransform();
  }
  function resetMap(): void {
    mapView = { k: 1, tx: 0, ty: 0 };
    updateTransform();
  }
  function clientToWorld(clientX: number, clientY: number): [number, number] {
    const r = svg.getBoundingClientRect();
    const scale = Math.min(r.width / W, r.height / H) || 1;
    const offX = (r.width - W * scale) / 2;
    const offY = (r.height - H * scale) / 2;
    return [(clientX - r.left - offX) / scale, (clientY - r.top - offY) / scale];
  }
  function showTooltip(html: string, clientX: number, clientY: number): void {
    const r = stage.getBoundingClientRect();
    tooltip.innerHTML = html;
    tooltip.hidden = false;
    const x = Math.max(8, Math.min(r.width - 250, clientX - r.left + 14));
    const y = Math.max(8, Math.min(r.height - 110, clientY - r.top + 14));
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
  }
  function hideTooltip(): void {
    tooltip.hidden = true;
  }

  /* ---------------- data ---------------- */

  function metricValue(iso: string, cat: CategoryId, y: number): number | null {
    if (!overview) return null;
    const c = overview.countries && overview.countries[iso];
    if (!c) return null;
    const pick = (key: string): number | null => {
      const s = c[key];
      return s && typeof s[y] === "number" ? s[y] : null;
    };
    if (cat === "fdi") return pick("fdiIn");
    if (cat === "fpi" || cat === "equity") return pick("eqIn");
    if (cat === "reserves") return pick("reserves");
    if (cat === "bonds") {
      if (!snapshot) return null;
      let sum = 0;
      let any = false;
      for (const p of snapshot.portfolio.debt) {
        if (p.to === iso) {
          sum += p.value;
          any = true;
        }
      }
      return any ? sum : null;
    }
    return null;
  }

  function metricLabel(cat: CategoryId): string {
    if (cat === "fdi") return "FDI net inflows";
    if (cat === "fpi") return "Portfolio equity net inflows";
    if (cat === "equity") return "Portfolio equity net inflows";
    if (cat === "bonds") return "Reported debt securities held by non-residents (snapshot)";
    if (cat === "reserves") return "Total reserves (includes gold)";
    return "Physical commodity trade";
  }

  function fillFor(value: number | null, maxAbs: number): string {
    if (value === null || !Number.isFinite(value)) return "#0d1113";
    const t = maxAbs > 0 ? Math.min(1, Math.log10(1 + Math.abs(value)) / Math.log10(1 + maxAbs)) : 0;
    if (value < 0) return `rgba(191,197,202,${(0.08 + t * 0.42).toFixed(3)})`;
    return `rgba(0,230,118,${(0.07 + t * 0.5).toFixed(3)})`;
  }

  function currentFlows(): { from: string; to: string; value: number; label: string; basis: string; source: string; period: number | null }[] {
    const out: { from: string; to: string; value: number; label: string; basis: string; source: string; period: number | null }[] = [];
    if (category === "reserves" || category === "commodities") return out;
    if (selectedIso && countryData && countryData.iso === selectedIso) {
      const add = (partners: any[], dir: "in" | "out", source: string, period: number | null) => {
        for (const p of partners || []) {
          if (!p || !p.iso || !(p.value > 0)) continue;
          out.push({
            from: dir === "in" ? p.iso : selectedIso,
            to: dir === "in" ? selectedIso : p.iso,
            value: p.value,
            label: dir === "in" ? `${countryName(p.iso)} → ${countryName(selectedIso)}` : `${countryName(selectedIso)} → ${countryName(p.iso)}`,
            basis: "Reported position (stock), not a transaction flow",
            source,
            period,
          });
        }
      };
      if (category === "fdi") {
        add(countryData.direct?.inward?.partners, "in", "IMF DIP", countryData.direct?.inward?.period ?? null);
        add(countryData.direct?.outward?.partners, "out", "IMF DIP", countryData.direct?.outward?.period ?? null);
      } else if (category === "fpi") {
        add(countryData.portfolio?.inward?.total?.partners, "in", "IMF PIP", countryData.portfolio?.inward?.total?.period ?? null);
        add(countryData.portfolio?.outward?.total?.partners, "out", "IMF PIP", countryData.portfolio?.outward?.total?.period ?? null);
      } else if (category === "equity") {
        add(countryData.portfolio?.inward?.equity?.partners, "in", "IMF PIP", countryData.portfolio?.inward?.equity?.period ?? null);
        add(countryData.portfolio?.outward?.equity?.partners, "out", "IMF PIP", countryData.portfolio?.outward?.equity?.period ?? null);
      } else if (category === "bonds") {
        add(countryData.portfolio?.inward?.debt?.partners, "in", "IMF PIP", countryData.portfolio?.inward?.debt?.period ?? null);
        add(countryData.portfolio?.outward?.debt?.partners, "out", "IMF PIP", countryData.portfolio?.outward?.debt?.period ?? null);
      }
      return out.slice(0, 28);
    }
    if (!snapshot) return out;
    let pairs: Pair[] = [];
    let source = "IMF PIP";
    if (category === "fdi") {
      pairs = snapshot.direct.inward;
      source = "IMF DIP";
    } else if (category === "fpi") {
      pairs = snapshot.portfolio.total;
      source = "IMF PIP";
    } else if (category === "equity") {
      pairs = snapshot.portfolio.equity;
      source = "IMF PIP";
    } else if (category === "bonds") {
      pairs = snapshot.portfolio.debt;
      source = "IMF PIP";
    }
    for (const p of pairs.slice(0, 70)) {
      out.push({
        from: p.from,
        to: p.to,
        value: p.value,
        label: `${countryName(p.from)} → ${countryName(p.to)}`,
        basis: "Reported position (stock), not a transaction flow",
        source,
        period: snapshot.period,
      });
    }
    return out;
  }

  /* ---------------- map rendering ---------------- */

  function renderBaseMap(): void {
    countriesLayer.innerHTML = geo
      .map((f) => `<path class="cap-country" data-iso="${esc(f.id)}" d="${featurePath(f)}" fill-rule="evenodd"><title>${esc(f.name)}</title></path>`)
      .join("");
  }

  function renderMapStyles(): void {
    const flows = currentFlows();
    const partnerSet = new Set<string>();
    for (const f of flows) {
      partnerSet.add(f.from);
      partnerSet.add(f.to);
    }
    const values: number[] = [];
    for (const f of geo) {
      const v = metricValue(f.id, category, year);
      if (v !== null) values.push(Math.abs(v));
    }
    const maxAbs = values.length ? Math.max(...values) : 0;
    $$<SVGPathElement>(".cap-country").forEach((path) => {
      const iso = path.dataset.iso || "";
      const v = metricValue(iso, category, year);
      let fill = fillFor(v, maxAbs);
      if (iso === selectedIso) fill = "rgba(0,230,118,0.62)";
      else if (partnerSet.has(iso)) fill = "rgba(0,230,118,0.28)";
      path.setAttribute("fill", fill);
      path.classList.toggle("is-selected", iso === selectedIso);
      path.classList.toggle("is-partner", partnerSet.has(iso) && iso !== selectedIso);
    });
  }

  function renderFlows(): void {
    const flows = currentFlows();
    flowIndex = flows;
    if (!flows.length) {
      flowsLayer.innerHTML = "";
      labelsLayer.innerHTML = "";
      return;
    }
    const maxValue = Math.max(...flows.map((f) => f.value), 1);
    let paths = "";
    let labels = "";
    const labelled = new Set<string>();
    flows.forEach((f, i) => {
      const a = meta[f.from];
      const b = meta[f.to];
      if (!a || !b) return;
      const [sx, sy] = project(a.lon, a.lat);
      const [px, py] = project(b.lon, b.lat);
      const dx = px - sx;
      const dy = py - sy;
      const dist = Math.hypot(dx, dy) || 1;
      const bend = Math.min(52, dist * 0.18);
      const mx = (sx + px) / 2 + (-dy / dist) * bend;
      const my = (sy + py) / 2 + (dx / dist) * bend;
      const d = `M${sx.toFixed(2)},${sy.toFixed(2)} Q${mx.toFixed(2)},${my.toFixed(2)} ${px.toFixed(2)},${py.toFixed(2)}`;
      const t = Math.log10(1 + f.value) / Math.log10(1 + maxValue);
      const sw = 0.8 + t * 3.2;
      const incoming = selectedIso && f.to === selectedIso;
      const color = incoming ? "#00e676" : category === "fdi" || category === "equity" ? "#00e676" : "#bfc5ca";
      const marker = color === "#00e676" ? "url(#cap-arrow-green)" : "url(#cap-arrow-silver)";
      paths += `<g class="cap-flow"><path class="cap-flow-hit" data-flow-hit="${i}" d="${d}" fill="none" stroke="transparent" stroke-width="24"/>`;
      paths += `<path class="cap-flow-line" data-flow-hit="${i}" d="${d}" fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-opacity="${incoming ? "0.9" : "0.62"}" marker-end="${marker}"/>`;
      paths += `<circle cx="${sx.toFixed(2)}" cy="${sy.toFixed(2)}" r="${(1.8 + sw * 0.4).toFixed(2)}" fill="${color}" opacity="0.85"/></g>`;
      if (selectedIso && labelled.size < 16 && !labelled.has(f.from)) {
        labelled.add(f.from);
        labels += `<text class="cap-label" x="${(sx + 4).toFixed(2)}" y="${(sy - 4).toFixed(2)}">${esc(countryName(f.from))}</text>`;
      }
      if (selectedIso && labelled.size < 16 && !labelled.has(f.to)) {
        labelled.add(f.to);
        labels += `<text class="cap-label" x="${(px + 4).toFixed(2)}" y="${(py - 4).toFixed(2)}">${esc(countryName(f.to))}</text>`;
      }
    });
    if (selectedIso && meta[selectedIso]) {
      const [sx, sy] = project(meta[selectedIso].lon, meta[selectedIso].lat);
      labels += `<text class="cap-label cap-label-selected" x="${(sx + 5).toFixed(2)}" y="${(sy - 5).toFixed(2)}">${esc(countryName(selectedIso))}</text>`;
    }
    flowsLayer.innerHTML = paths;
    labelsLayer.innerHTML = labels;
  }

  function renderLegend(): void {
    const cat = CATEGORIES.find((c) => c.id === category);
    const note =
      category === "reserves"
        ? "Country fill shows total reserves (includes gold). Reserve changes are not cross-border capital transfers, so no flow lines are drawn."
        : category === "commodities"
          ? "Select a country to load its physical commodity trade from UN Comtrade. Commodity figures are goods trade, not financial investment flows."
          : category === "bonds"
            ? "Country fill and lines show reported long-term debt securities positions from IMF PIP. Portfolio debt flow series are not connected."
            : "Country fill shows the reported country-level value for the selected year. Lines show reported bilateral positions (stocks), not transaction flows. Line width follows magnitude.";
    legend.innerHTML = `<div class="cap-legend-row"><span class="cap-swatch cap-swatch-green"></span><span>Reported inflow / positive</span><span class="cap-swatch cap-swatch-silver"></span><span>Outflow / negative or portfolio</span></div>
      <p class="cap-legend-src">${esc(cat?.help || "")} ${esc(note)}</p>`;
  }

  function renderMap(): void {
    renderMapStyles();
    renderFlows();
    renderLegend();
    const count = geo.length;
    const withData = overview ? Object.keys(overview.countries || {}).filter((iso) => metricValue(iso, category, year) !== null).length : 0;
    const periodNote = category === "bonds" && snapshot ? ` · snapshot ${snapshot.period}` : "";
    setStatus(`${countryName(selectedIso) || "GLOBAL VIEW"} · ${metricLabel(category)} · ${year}${periodNote} · ${withData} of ${count} map areas with a reported value · writes: 0`);
  }

  /* ---------------- country panel ---------------- */

  function partnerList(title: string, items: { iso: string; value: number; source: string; period: number | null }[], emptyText: string): string {
    if (!items.length) return `<div class="cap-partner-col"><b>${esc(title)}</b><p class="cap-muted">${esc(emptyText)}</p></div>`;
    return `<div class="cap-partner-col"><b>${esc(title)}</b><div class="cap-partners">${items
      .map(
        (p) =>
          `<button type="button" class="cap-partner" data-cap-partner="${esc(p.iso)}" title="Select ${esc(countryName(p.iso))}"><span class="cap-partner-name">${countryFlag(p.iso)} ${esc(countryName(p.iso))}</span><span class="cap-partner-val">${esc(fmtUsd(p.value))}</span><span class="cap-partner-src">${esc(p.source)}${p.period ? ` · ${p.period}` : ""}</span></button>`,
      )
      .join("")}</div></div>`;
  }

  function renderCountryPanel(): void {
    if (!selectedIso) {
      countryHost.innerHTML = `<div class="cap-empty"><b>SELECT A COUNTRY</b><p>Click a country on the map, or search above. The country intelligence panel shows reported inward and outward investment, FDI, portfolio positions, reserves, major capital sources and destinations, asset classes, historical trends and data sources.</p></div>`;
      return;
    }
    if (countryLoading) {
      countryHost.innerHTML = `<div class="cap-card"><div class="cap-card-head"><b>${countryFlag(selectedIso)} ${esc(countryName(selectedIso))}</b><span class="cap-tag">LOADING…</span></div><p class="cap-muted">Loading reported country data from World Bank WDI, IMF PIP and IMF DIP…</p></div>`;
      return;
    }
    if (countryError) {
      countryHost.innerHTML = `<div class="cap-card"><div class="cap-card-head"><b>${countryFlag(selectedIso)} ${esc(countryName(selectedIso))}</b><span class="cap-tag warn">UNAVAILABLE</span></div><p class="cap-err">${esc(countryError)}</p><div class="cap-actions"><button type="button" class="cap-btn" data-cap-retry-country>RETRY</button></div></div>`;
      return;
    }
    const d = countryData;
    if (!d || d.iso !== selectedIso) {
      countryHost.innerHTML = `<div class="cap-empty"><b>${countryFlag(selectedIso)} ${esc(countryName(selectedIso))}</b><p>No country data loaded yet.</p></div>`;
      return;
    }
    const latest = d.latest || {};
    const sources: { iso: string; value: number; source: string; period: number | null }[] = [];
    const dests: { iso: string; value: number; source: string; period: number | null }[] = [];
    for (const p of d.direct?.inward?.partners || []) sources.push({ iso: p.iso, value: p.value, source: "IMF DIP inward", period: d.direct?.inward?.period ?? null });
    for (const p of d.portfolio?.inward?.total?.partners || []) sources.push({ iso: p.iso, value: p.value, source: "IMF PIP holdings", period: d.portfolio?.inward?.total?.period ?? null });
    for (const p of d.direct?.outward?.partners || []) dests.push({ iso: p.iso, value: p.value, source: "IMF DIP outward", period: d.direct?.outward?.period ?? null });
    for (const p of d.portfolio?.outward?.total?.partners || []) dests.push({ iso: p.iso, value: p.value, source: "IMF PIP holdings", period: d.portfolio?.outward?.total?.period ?? null });
    const dedupe = (list: typeof sources) => {
      const m = new Map<string, { iso: string; value: number; source: string; period: number | null }>();
      for (const x of list) {
        const prev = m.get(x.iso);
        if (!prev || x.value > prev.value) m.set(x.iso, x);
      }
      return [...m.values()].sort((a, b) => b.value - a.value).slice(0, 8);
    };
    const srcTop = dedupe(sources);
    const dstTop = dedupe(dests);
    const years = Object.keys(d.series?.fdiIn || {}).map(Number).sort((a, b) => a - b);
    const fdiSeries = years.map((y) => ({ year: y, value: d.series?.fdiIn?.[y] ?? null }));
    const eqSeries = years.map((y) => ({ year: y, value: d.series?.eqIn?.[y] ?? null }));
    const portIn = d.portfolio?.inward?.total;
    const portOut = d.portfolio?.outward?.total;
    const dirIn = d.direct?.inward;
    const dirOut = d.direct?.outward;
    const assetRows = [
      { name: "Foreign direct investment", value: latest.fdiIn ? latest.fdiIn.value : null, note: latest.fdiIn ? `Net inflows, ${latest.fdiIn.year}` : "Unavailable" },
      { name: "Portfolio equity", value: latest.eqIn ? latest.eqIn.value : null, note: latest.eqIn ? `Net inflows, ${latest.eqIn.year}` : "Unavailable" },
      { name: "Portfolio securities held by non-residents", value: portIn?.total ?? null, note: portIn?.period ? `Reported position, ${portIn.period}` : "Unavailable" },
      { name: "Portfolio securities held abroad", value: portOut?.total ?? null, note: portOut?.period ? `Reported position, ${portOut.period}` : "Unavailable" },
      { name: "Direct investment liabilities", value: dirIn?.total ?? null, note: dirIn?.period ? `Reported position, ${dirIn.period}` : "Unavailable" },
      { name: "Direct investment abroad", value: dirOut?.total ?? null, note: dirOut?.period ? `Reported position, ${dirOut.period}` : "Unavailable" },
      { name: "Total reserves (includes gold)", value: latest.reserves ? latest.reserves.value : null, note: latest.reserves ? `Stock, ${latest.reserves.year}` : "Unavailable" },
    ];
    countryHost.innerHTML = `
      <div class="cap-card">
        <div class="cap-card-head">
          <div><b>${countryFlag(d.iso)} ${esc(d.name)}</b><span class="cap-sub">${esc(d.region || "Region unavailable")} · ${esc(d.iso)} · reporting year ${esc(String(d.year))}</span></div>
          <div class="cap-actions"><button type="button" class="cap-btn" data-cap-clear-country>CLEAR SELECTION</button></div>
        </div>
        <div class="cap-stats">
          <div class="cap-stat"><b>${latest.fdiIn ? esc(fmtUsd(latest.fdiIn.value)) : "—"}</b><i>FDI net inflows${latest.fdiIn ? ` · ${latest.fdiIn.year}` : ""}</i></div>
          <div class="cap-stat"><b>${latest.fdiOut ? esc(fmtUsd(latest.fdiOut.value)) : "—"}</b><i>FDI net outflows${latest.fdiOut ? ` · ${latest.fdiOut.year}` : ""}</i></div>
          <div class="cap-stat"><b>${latest.eqIn ? esc(fmtUsd(latest.eqIn.value)) : "—"}</b><i>Portfolio equity net inflows${latest.eqIn ? ` · ${latest.eqIn.year}` : ""}</i></div>
          <div class="cap-stat"><b>${latest.reserves ? esc(fmtUsd(latest.reserves.value)) : "—"}</b><i>Total reserves${latest.reserves ? ` · ${latest.reserves.year}` : ""}</i></div>
          <div class="cap-stat"><b>${portIn?.total != null ? esc(fmtUsd(portIn.total)) : "—"}</b><i>Foreign-held portfolio securities${portIn?.period ? ` · ${portIn.period}` : ""}</i></div>
          <div class="cap-stat"><b>${dirIn?.total != null ? esc(fmtUsd(dirIn.total)) : "—"}</b><i>Inward direct investment position${dirIn?.period ? ` · ${dirIn.period}` : ""}</i></div>
        </div>
        <div class="cap-partner-grid">
          ${partnerList("MAJOR CAPITAL SOURCES", srcTop, "No reported bilateral source data for this country in the selected year.")}
          ${partnerList("MAJOR CAPITAL DESTINATIONS", dstTop, "No reported bilateral destination data for this country in the selected year.")}
        </div>
        <p class="cap-muted">Partner lists combine reported direct investment positions (IMF DIP) and reported portfolio securities holdings (IMF PIP). Click a partner to highlight its connection on the map. Values are positions (stocks), not transaction flows.</p>
        <div class="cap-two">
          <div>
            <div class="cap-subhead">ASSET CLASSES · LATEST REPORTED</div>
            <table class="cap-table"><thead><tr><th>Asset class</th><th>Value</th><th>Basis</th></tr></thead><tbody>
              ${assetRows.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.value != null ? esc(fmtUsd(r.value)) : "Unavailable"}</td><td>${esc(r.note)}</td></tr>`).join("")}
            </tbody></table>
          </div>
          <div>
            <div class="cap-subhead">HISTORICAL TREND · REPORTED YEARS ONLY</div>
            <div class="cap-chart-label">FDI net inflows (USD)</div>
            ${lineChart(fdiSeries, "#00e676", `${d.name} FDI net inflows`)}
            <div class="cap-chart-label">Portfolio equity net inflows (USD)</div>
            ${lineChart(eqSeries, "#bfc5ca", `${d.name} portfolio equity net inflows`)}
          </div>
        </div>
        <div class="cap-commodities" data-cap-commodities>
          <div class="cap-subhead">COMMODITY TRADE · PHYSICAL GOODS (UN COMTRADE)</div>
          <button type="button" class="cap-btn" data-cap-load-commodities>${commoditiesLoading ? "LOADING…" : "LOAD COMMODITY TRADE"}</button>
          <div data-cap-commodities-body>${renderCommoditiesBody()}</div>
        </div>
        <details class="cap-details"><summary>DATA SOURCES, METHODOLOGY AND LIMITS</summary>
          <ul class="cap-list">${(d.sources || []).map((s: any) => `<li>${s.url ? `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>` : esc(s.name)} — ${esc(s.use || "")}</li>`).join("")}</ul>
          <div class="cap-subhead">METHODOLOGY</div>
          <ul class="cap-list">${(d.methodology || []).map((m: string) => `<li>${esc(m)}</li>`).join("")}</ul>
          <div class="cap-subhead">LIMITATIONS</div>
          <ul class="cap-list">${(d.limitations || []).map((m: string) => `<li>${esc(m)}</li>`).join("")}</ul>
          <p class="cap-muted">Fetched ${esc(fmtTime(d.fetchedAt))}. Latest reported period shown per series; missing values are not estimated.</p>
        </details>
      </div>`;
  }

  function renderCommoditiesBody(): string {
    if (!commoditiesData) return `<p class="cap-muted">Physical commodity trade for the selected country. Not a financial investment flow. Commodity fund flows are not connected.</p>`;
    if (commoditiesData.status !== "connected") return `<p class="cap-err">${esc(commoditiesData.message || "Commodity data unavailable.")}</p>`;
    return `<table class="cap-table"><thead><tr><th>Commodity</th><th>Exports</th><th>Imports</th><th>Balance</th><th>Period</th></tr></thead><tbody>
      ${(commoditiesData.groups || [])
        .map(
          (g: any) =>
            `<tr><td>${esc(g.label)} <span class="cap-dim">HS ${esc(g.hs)}</span></td><td>${g.exports != null ? esc(fmtUsd(g.exports)) : "Unavailable"}</td><td>${g.imports != null ? esc(fmtUsd(g.imports)) : "Unavailable"}</td><td>${g.balance != null ? esc(fmtUsd(g.balance)) : "—"}</td><td>${esc(String(g.period || commoditiesData.year))}</td></tr>`,
        )
        .join("")}
    </tbody></table><p class="cap-muted">${esc(commoditiesData.note || "")} Source: UN Comtrade public preview. Reporter: ${esc(commoditiesData.reporter?.name || commoditiesData.iso)}.</p>`;
  }

  /* ---------------- analytics ---------------- */

  function renderAnalytics(): void {
    if (!overview) {
      analyticsHost.innerHTML = `<div class="cap-card"><p class="cap-muted">Loading global analytics…</p></div>`;
      return;
    }
    const countries = overview.countries || {};
    const isos = Object.keys(countries);
    const val = (iso: string, key: string): number | null => {
      const s = countries[iso] && countries[iso][key];
      return s && typeof s[year] === "number" ? s[year] : null;
    };
    let fdiIn = 0;
    let fdiOut = 0;
    let eqIn = 0;
    let eqOut = 0;
    let reserves = 0;
    let nFdi = 0;
    let nEq = 0;
    let nRes = 0;
    const regionMap: Record<string, { region: string; fdiIn: number; eqIn: number; reserves: number; n: number }> = {};
    const rank = (key: string) =>
      isos
        .map((iso) => ({ iso, v: val(iso, key) }))
        .filter((x) => x.v !== null)
        .sort((a, b) => (b.v as number) - (a.v as number));
    for (const iso of isos) {
      const fi = val(iso, "fdiIn");
      const fo = val(iso, "fdiOut");
      const ei = val(iso, "eqIn");
      const eo = val(iso, "eqOut");
      const rs = val(iso, "reserves");
      if (fi !== null) {
        fdiIn += fi;
        nFdi++;
      }
      if (fo !== null) fdiOut += fo;
      if (ei !== null) {
        eqIn += ei;
        nEq++;
      }
      if (eo !== null) eqOut += eo;
      if (rs !== null) {
        reserves += rs;
        nRes++;
      }
      const reg = meta[iso]?.region || "Other";
      if (!regionMap[reg]) regionMap[reg] = { region: reg, fdiIn: 0, eqIn: 0, reserves: 0, n: 0 };
      if (fi !== null) {
        regionMap[reg].fdiIn += fi;
        regionMap[reg].n++;
      }
      if (ei !== null) regionMap[reg].eqIn += ei;
      if (rs !== null) regionMap[reg].reserves += rs;
    }
    const regions = Object.values(regionMap).sort((a, b) => b.fdiIn - a.fdiIn);
    const topFdiIn = rank("fdiIn").slice(0, 8);
    const topFdiOut = rank("fdiOut").slice(0, 8);
    const topEqIn = rank("eqIn").slice(0, 8);
    const topEqOut = rank("eqOut").slice(0, 8);
    const alloc = [
      { name: "FDI net inflows", value: fdiIn, color: "#00e676" },
      { name: "FDI net outflows", value: fdiOut, color: "#7ee2b0" },
      { name: "Portfolio equity net inflows", value: eqIn, color: "#bfc5ca" },
      { name: "Portfolio equity net outflows", value: eqOut, color: "#8b9298" },
      { name: "Total reserves (stock)", value: reserves, color: "#4a5a52" },
    ];
    const maxAlloc = Math.max(...alloc.map((a) => Math.abs(a.value)), 1);
    const rankTable = (title: string, rows: { iso: string; v: number | null }[], note: string) => `
      <div class="cap-rank"><b>${esc(title)}</b>
        <table class="cap-table"><thead><tr><th>#</th><th>Country</th><th>Value</th></tr></thead><tbody>
          ${rows.length ? rows.map((r, i) => `<tr><td>${i + 1}</td><td><button type="button" class="cap-linkbtn" data-cap-partner="${esc(r.iso)}">${countryFlag(r.iso)} ${esc(countryName(r.iso))}</button></td><td>${esc(fmtUsd(r.v))}</td></tr>`).join("") : `<tr><td colspan="3" class="cap-muted">No reported values for ${year}.</td></tr>`}
        </tbody></table>
        <p class="cap-muted">${esc(note)}</p>
      </div>`;
    analyticsHost.innerHTML = `
      <div class="cap-card">
        <div class="cap-card-head"><b>GLOBAL FLOW OVERVIEW · ${year}</b><span class="cap-sub">Sum of reported country values · latest reported statistics</span></div>
        <div class="cap-stats">
          <div class="cap-stat"><b>${esc(fmtUsd(fdiIn))}</b><i>Reported FDI net inflows · ${nFdi} economies</i></div>
          <div class="cap-stat"><b>${esc(fmtUsd(fdiOut))}</b><i>Reported FDI net outflows</i></div>
          <div class="cap-stat"><b>${esc(fmtUsd(eqIn))}</b><i>Portfolio equity net inflows · ${nEq} economies</i></div>
          <div class="cap-stat"><b>${esc(fmtUsd(eqOut))}</b><i>Portfolio equity net outflows</i></div>
          <div class="cap-stat"><b>${esc(fmtUsd(reserves))}</b><i>Total reserves (stock) · ${nRes} economies</i></div>
        </div>
        <p class="cap-muted">These are sums of reported country values for ${year}. They are not world totals: economies that did not report are excluded. Net flows are shown only where the underlying series are comparable.</p>
      </div>
      <div class="cap-two">
        <div class="cap-card">
          <div class="cap-card-head"><b>REGIONAL INTELLIGENCE · ${year}</b><span class="cap-sub">World Bank regions</span></div>
          <table class="cap-table"><thead><tr><th>Region</th><th>FDI net inflows</th><th>Portfolio equity net inflows</th><th>Reserves</th><th>Reporters</th></tr></thead><tbody>
            ${regions.map((r) => `<tr><td>${esc(r.region)}</td><td>${esc(fmtUsd(r.fdiIn))}</td><td>${esc(fmtUsd(r.eqIn))}</td><td>${esc(fmtUsd(r.reserves))}</td><td>${r.n}</td></tr>`).join("")}
          </tbody></table>
          <p class="cap-muted">Regional sums group reported country values by World Bank region. They depend on which economies reported.</p>
        </div>
        <div class="cap-card">
          <div class="cap-card-head"><b>ASSET ALLOCATION · REPORTED TOTALS</b><span class="cap-sub">${year}</span></div>
          <div class="cap-bars">
            ${alloc
              .map(
                (a) =>
                  `<div class="cap-bar-row" title="${esc(a.name)}: ${esc(fmtUsd(a.value))}"><span class="cap-bar-name">${esc(a.name)}</span><span class="cap-bar-track"><span class="cap-bar-fill" style="width:${Math.max(2, Math.min(100, (Math.abs(a.value) / maxAlloc) * 100)).toFixed(1)}%;background:${a.color}"></span></span><span class="cap-bar-val">${esc(fmtUsd(a.value))}</span></div>`,
              )
              .join("")}
          </div>
          <p class="cap-muted">Reported totals across available asset classes. FDI and portfolio equity are annual flows; reserves are a stock. They are shown together for scale only and are not directly comparable.</p>
        </div>
      </div>
      <div class="cap-card">
        <div class="cap-card-head"><b>COUNTRY RANKINGS · ${year}</b><span class="cap-sub">Same year and indicator only</span></div>
        <div class="cap-ranks">
          ${rankTable("Largest reported FDI recipients", topFdiIn, "Ranked by reported FDI net inflows for the same year.")}
          ${rankTable("Largest reported FDI sources", topFdiOut, "Ranked by reported FDI net outflows for the same year.")}
          ${rankTable("Largest portfolio equity inflows", topEqIn, "Ranked by reported portfolio equity net inflows for the same year.")}
          ${rankTable("Largest portfolio equity outflows", topEqOut, "Ranked by reported portfolio equity net outflows for the same year.")}
        </div>
      </div>`;
  }

  /* ---------------- explorer ---------------- */

  function countryOptions(selected: string): string {
    return Object.values(meta)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => `<option value="${esc(c.iso3)}"${c.iso3 === selected ? " selected" : ""}>${esc(c.name)}</option>`)
      .join("");
  }

  function renderExplorer(): void {
    const host = pane("explorer");
    const years = overview?.years || [year];
    const r = explorerResult;
    const flows = r && r.status === "connected" ? r.flows || [] : [];
    const series = r && r.status === "connected" ? r.series || {} : {};
    const yearsSeries = [...new Set([...Object.keys(series.portfolioAToB || {}), ...Object.keys(series.portfolioBToA || {})].map(Number))].sort((a, b) => a - b);
    host.innerHTML = `
      <div class="cap-card">
        <div class="cap-card-head"><b>CAPITAL FLOW EXPLORER</b><span class="cap-sub">Investigate reported capital relationships between two countries</span></div>
        <div class="cap-form">
          <label class="cap-field"><span>ORIGIN COUNTRY</span><select data-cap-exp-a>${countryOptions(explorerA)}</select></label>
          <label class="cap-field"><span>DESTINATION COUNTRY</span><select data-cap-exp-b>${countryOptions(explorerB)}</select></label>
          <label class="cap-field"><span>ASSET CLASS</span><select data-cap-exp-asset><option value="all">All reported relationships</option><option value="portfolio">Portfolio investment (IMF PIP)</option><option value="direct">Direct investment (IMF DIP)</option></select></label>
          <label class="cap-field"><span>REPORTING YEAR</span><select data-cap-exp-year>${years.map((y: number) => `<option value="${y}"${y === year ? " selected" : ""}>${y}</option>`).join("")}</select></label>
          <div class="cap-form-actions"><button type="button" class="cap-btn cap-btn-primary" data-cap-exp-run>${explorerLoading ? "LOADING…" : "INVESTIGATE"}</button><button type="button" class="cap-btn" data-cap-exp-swap>SWAP COUNTRIES</button></div>
        </div>
        ${explorerError ? `<p class="cap-err">${esc(explorerError)}</p>` : ""}
        ${
          r && r.status === "connected"
            ? `<div class="cap-result-head"><b>${esc(r.a.name)} ↔ ${esc(r.b.name)}</b><span>Reporting year ${esc(String(r.year))} · reported positions (stocks), not transaction flows</span></div>
               <table class="cap-table"><thead><tr><th>Relationship</th><th>Direction</th><th>Asset class</th><th>Value</th><th>Period</th><th>Basis</th><th>Source</th></tr></thead><tbody>
                 ${flows
                   .map(
                     (f: any) =>
                       `<tr><td>${esc(f.label)}</td><td>${esc(countryName(f.from))} → ${esc(countryName(f.to))}</td><td>${esc(f.assetClass)}</td><td>${f.value != null ? esc(fmtUsd(f.value)) : "Unavailable"}</td><td>${f.period ?? "—"}</td><td>${esc(f.basis)}</td><td>${esc(f.source)}</td></tr>`,
                   )
                   .join("")}
               </tbody></table>
               <div class="cap-two">
                 <div>
                   <div class="cap-subhead">NET POSITION</div>
                   <div class="cap-stats">
                     <div class="cap-stat"><b>${r.net?.portfolio != null ? esc(fmtUsd(r.net.portfolio)) : "—"}</b><i>Portfolio: ${esc(r.a.name)} holdings of ${esc(r.b.name)} minus reverse</i></div>
                     <div class="cap-stat"><b>${r.net?.direct != null ? esc(fmtUsd(r.net.direct)) : "—"}</b><i>Direct: ${esc(r.a.name)} abroad in ${esc(r.b.name)} minus reverse</i></div>
                   </div>
                   <p class="cap-muted">${esc(r.net?.note || "")}</p>
                   <div class="cap-subhead">PORTFOLIO BREAKDOWN · LATEST REPORTED</div>
                   <table class="cap-table"><thead><tr><th>Direction</th><th>Equity</th><th>Debt</th></tr></thead><tbody>
                     <tr><td>${esc(r.a.name)} → ${esc(r.b.name)}</td><td>${r.breakdown?.portfolioAToB?.equity != null ? esc(fmtUsd(r.breakdown.portfolioAToB.equity)) : "Unavailable"}</td><td>${r.breakdown?.portfolioAToB?.debt != null ? esc(fmtUsd(r.breakdown.portfolioAToB.debt)) : "Unavailable"}</td></tr>
                     <tr><td>${esc(r.b.name)} → ${esc(r.a.name)}</td><td>${r.breakdown?.portfolioBToA?.equity != null ? esc(fmtUsd(r.breakdown.portfolioBToA.equity)) : "Unavailable"}</td><td>${r.breakdown?.portfolioBToA?.debt != null ? esc(fmtUsd(r.breakdown.portfolioBToA.debt)) : "Unavailable"}</td></tr>
                   </tbody></table>
                 </div>
                 <div>
                   <div class="cap-subhead">HISTORICAL TREND · REPORTED YEARS ONLY</div>
                   <div class="cap-chart-label">${esc(r.a.name)} holdings of ${esc(r.b.name)} securities</div>
                   ${lineChart(yearsSeries.map((y) => ({ year: y, value: series.portfolioAToB?.[y] ?? null })), "#00e676", `${r.a.name} holdings of ${r.b.name} securities`)}
                   <div class="cap-chart-label">${esc(r.b.name)} holdings of ${esc(r.a.name)} securities</div>
                   ${lineChart(yearsSeries.map((y) => ({ year: y, value: series.portfolioBToA?.[y] ?? null })), "#bfc5ca", `${r.b.name} holdings of ${r.a.name} securities`)}
                 </div>
               </div>
               <details class="cap-details"><summary>SOURCES, METHODOLOGY AND LIMITS</summary>
                 <ul class="cap-list">${(r.sources || []).map((s: any) => `<li>${s.url ? `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>` : esc(s.name)} — ${esc(s.use || "")}</li>`).join("")}</ul>
                 <ul class="cap-list">${(r.limitations || []).map((m: string) => `<li>${esc(m)}</li>`).join("")}</ul>
               </details>`
            : `<p class="cap-muted">Choose an origin and destination country, then select INVESTIGATE. The explorer shows reported portfolio securities holdings (IMF PIP) and direct investment positions (IMF DIP) in both directions, the net position, the equity/debt split and the reported trend. Bilateral values are positions (stocks), not transaction flows.</p>`
        }
      </div>
      <div class="cap-card">
        <div class="cap-card-head"><b>COMPARE COUNTRIES · ${year}</b><span class="cap-sub">Reported country-level indicators, same year</span></div>
        <div class="cap-compare" data-cap-compare></div>
      </div>`;
    renderCompare();
  }

  function renderCompare(): void {
    const host = sec.querySelector<HTMLElement>("[data-cap-compare]");
    if (!host || !overview) return;
    const picks = [explorerA, explorerB, "CHN"];
    const uniq = [...new Set(picks)];
    const countries = overview.countries || {};
    const rows = [
      { key: "fdiIn", label: "FDI net inflows" },
      { key: "fdiOut", label: "FDI net outflows" },
      { key: "eqIn", label: "Portfolio equity net inflows" },
      { key: "eqOut", label: "Portfolio equity net outflows" },
      { key: "reserves", label: "Total reserves (stock)" },
    ];
    host.innerHTML = `<table class="cap-table"><thead><tr><th>Indicator · ${year}</th>${uniq.map((iso) => `<th>${countryFlag(iso)} ${esc(countryName(iso))}</th>`).join("")}</tr></thead><tbody>
      ${rows
        .map(
          (r) =>
            `<tr><td>${esc(r.label)}</td>${uniq
              .map((iso) => {
                const v = countries[iso]?.[r.key]?.[year];
                return `<td>${typeof v === "number" ? esc(fmtUsd(v)) : "Unavailable"}</td>`;
              })
              .join("")}</tr>`,
        )
        .join("")}
    </tbody></table><p class="cap-muted">Comparison uses the same year and indicator for each country. Missing values are shown as unavailable and are not estimated. Change the origin or destination in the explorer to update the comparison.</p>`;
  }

  /* ---------------- timeline ---------------- */

  function renderTimeline(): void {
    const host = pane("timeline");
    if (!overview) {
      host.innerHTML = `<div class="cap-card"><p class="cap-muted">Loading historical data…</p></div>`;
      return;
    }
    const years: number[] = overview.years || [year];
    const minY = years[0] || 2010;
    const maxY = years[years.length - 1] || year;
    const countries = overview.countries || {};
    const globalSeries = years.map((y) => {
      let sum = 0;
      let any = false;
      for (const iso of Object.keys(countries)) {
        const v = countries[iso]?.fdiIn?.[y];
        if (typeof v === "number") {
          sum += v;
          any = true;
        }
      }
      return { year: y, value: any ? sum : null };
    });
    const selSeries = selectedIso ? years.map((y) => ({ year: y, value: countries[selectedIso]?.fdiIn?.[y] ?? null })) : [];
    const selEq = selectedIso ? years.map((y) => ({ year: y, value: countries[selectedIso]?.eqIn?.[y] ?? null })) : [];
    host.innerHTML = `
      <div class="cap-card">
        <div class="cap-card-head"><b>HISTORICAL CAPITAL FLOW TIMELINE</b><span class="cap-sub">Reported years only · no interpolation</span></div>
        <div class="cap-timeline-control">
          <label class="cap-field"><span>SELECTED YEAR · <span data-cap-timeline-label>${year}</span></span><input type="range" data-cap-timeline min="${minY}" max="${maxY}" step="1" value="${year}" aria-label="Select reporting year" /></label>
          <div class="cap-timeline-years">${years.map((y) => `<button type="button" class="cap-year-btn${y === year ? " is-on" : ""}" data-cap-year-btn="${y}">${y}</button>`).join("")}</div>
        </div>
        <p class="cap-muted">Move the slider or choose a year to update the map and analytics. Years without a reported value stay empty; values are never interpolated.</p>
        <div class="cap-two">
          <div>
            <div class="cap-subhead">GLOBAL REPORTED FDI NET INFLOWS · SUM OF REPORTING ECONOMIES</div>
            ${lineChart(globalSeries, "#00e676", "Global reported FDI net inflows")}
          </div>
          <div>
            <div class="cap-subhead">${selectedIso ? `${esc(countryName(selectedIso))} · REPORTED FDI NET INFLOWS` : "SELECT A COUNTRY FOR ITS HISTORICAL SERIES"}</div>
            ${selectedIso ? lineChart(selSeries, "#00e676", `${countryName(selectedIso)} FDI net inflows`) : `<div class="cap-empty-inline">Select a country on the map to see its reported history.</div>`}
            ${selectedIso ? `<div class="cap-chart-label">Portfolio equity net inflows</div>${lineChart(selEq, "#bfc5ca", `${countryName(selectedIso)} portfolio equity net inflows`)}` : ""}
          </div>
        </div>
        <div class="cap-subhead">MAJOR REPORTED CHANGES · ${year}</div>
        <div data-cap-timeline-insights>${renderInsightList(insights, true)}</div>
      </div>`;
  }

  /* ---------------- network ---------------- */

  function renderNetwork(): void {
    const host = pane("network");
    if (!selectedIso) {
      host.innerHTML = `<div class="cap-card"><div class="cap-card-head"><b>CAPITAL FLOW RELATIONSHIP NETWORK</b><span class="cap-sub">Reported relationships</span></div><div class="cap-empty"><b>SELECT A COUNTRY</b><p>Select a country on the map to build its reported relationship network from IMF PIP and IMF DIP. Nodes are countries; connections are reported investment positions with a source and reporting period.</p></div></div>`;
      return;
    }
    if (!countryData || countryData.iso !== selectedIso) {
      host.innerHTML = `<div class="cap-card"><p class="cap-muted">Loading relationship network…</p></div>`;
      return;
    }
    const d = countryData;
    const edges: { iso: string; value: number; kind: "direct" | "portfolio"; dir: "in" | "out"; source: string; period: number | null }[] = [];
    const push = (partners: any[], kind: "direct" | "portfolio", dir: "in" | "out", source: string, period: number | null) => {
      for (const p of partners || []) if (p && p.iso && p.value > 0) edges.push({ iso: p.iso, value: p.value, kind, dir, source, period });
    };
    push(d.direct?.inward?.partners, "direct", "in", "IMF DIP", d.direct?.inward?.period ?? null);
    push(d.direct?.outward?.partners, "direct", "out", "IMF DIP", d.direct?.outward?.period ?? null);
    push(d.portfolio?.inward?.total?.partners, "portfolio", "in", "IMF PIP", d.portfolio?.inward?.total?.period ?? null);
    push(d.portfolio?.outward?.total?.partners, "portfolio", "out", "IMF PIP", d.portfolio?.outward?.total?.period ?? null);
    const filtered = edges.filter((e) => networkMode === "all" || e.kind === networkMode);
    const merged = new Map<string, { iso: string; value: number; kinds: Set<string>; dirs: Set<string>; sources: Set<string>; periods: Set<number> }>();
    for (const e of filtered) {
      const cur = merged.get(e.iso) || { iso: e.iso, value: 0, kinds: new Set<string>(), dirs: new Set<string>(), sources: new Set<string>(), periods: new Set<number>() };
      cur.value += e.value;
      cur.kinds.add(e.kind);
      cur.dirs.add(e.dir);
      cur.sources.add(e.source);
      if (e.period) cur.periods.add(e.period);
      merged.set(e.iso, cur);
    }
    const nodes = [...merged.values()].sort((a, b) => b.value - a.value);
    const limit = networkExpanded ? 14 : 7;
    const shown = nodes.slice(0, limit);
    // Narrow screens get a taller viewBox so nodes, labels and tap targets stay usable.
    const narrow = typeof window !== "undefined" && window.innerWidth <= 720;
    const w = narrow ? 360 : 640;
    const h = narrow ? 420 : 380;
    const cx = w / 2;
    const cy = h / 2;
    const radius = narrow ? 122 : 140;
    const maxV = Math.max(...shown.map((n) => n.value), 1);
    const centerLabel = narrow && countryName(d.iso).length > 12 ? d.iso : countryName(d.iso);
    let svgOut = `<svg class="cap-network" viewBox="0 0 ${w} ${h}" role="img" aria-label="Relationship network for ${esc(d.name)}">`;
    shown.forEach((n, i) => {
      const angle = (i / Math.max(1, shown.length)) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      const sw = 0.8 + (Math.log10(1 + n.value) / Math.log10(1 + maxV)) * 4;
      const color = n.kinds.has("direct") ? "#00e676" : "#bfc5ca";
      const dash = n.kinds.has("portfolio") && !n.kinds.has("direct") ? ` stroke-dasharray="5 3"` : "";
      const dirLabel = [...n.dirs].map((x) => (x === "in" ? "→" : "←")).join(" ");
      const nr = (narrow ? 11 : 7) + (n.value / maxV) * (narrow ? 9 : 8);
      svgOut += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-opacity="0.7"${dash}><title>${esc(countryName(d.iso))} ${dirLabel} ${esc(countryName(n.iso))}: ${esc(fmtUsd(n.value))} · ${[...n.sources].join(", ")} · ${[...n.periods].join(", ") || "period unavailable"}</title></line>`;
      svgOut += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${Math.max(nr + 10, 24).toFixed(1)}" fill="transparent" data-cap-partner="${esc(n.iso)}" aria-hidden="true"></circle>`;
      svgOut += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${nr.toFixed(1)}" fill="#101214" stroke="${color}" stroke-width="1.6" class="cap-net-node" data-cap-partner="${esc(n.iso)}"><title>${esc(countryName(n.iso))}: ${esc(fmtUsd(n.value))} · ${[...n.sources].join(", ")} · ${[...n.periods].join(", ") || "period unavailable"}</title></circle>`;
      svgOut += `<text x="${(x + Math.cos(angle) * (narrow ? 22 : 18)).toFixed(1)}" y="${(y + Math.sin(angle) * (narrow ? 22 : 18) + 3).toFixed(1)}" text-anchor="middle" class="cap-net-label">${esc(countryName(n.iso))}</text>`;
    });
    svgOut += `<circle cx="${cx}" cy="${cy}" r="${narrow ? 30 : 26}" fill="rgba(0,230,118,0.18)" stroke="#00e676" stroke-width="1.8"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" class="cap-net-center">${esc(centerLabel)}</text></svg>`;
    host.innerHTML = `
      <div class="cap-card">
        <div class="cap-card-head"><b>CAPITAL FLOW RELATIONSHIP NETWORK · ${esc(d.name)}</b><span class="cap-sub">Reported relationships with source and period</span></div>
        <div class="cap-actions">
          <button type="button" class="cap-btn${networkMode === "all" ? " is-on" : ""}" data-cap-net-mode="all">ALL</button>
          <button type="button" class="cap-btn${networkMode === "direct" ? " is-on" : ""}" data-cap-net-mode="direct">DIRECT INVESTMENT</button>
          <button type="button" class="cap-btn${networkMode === "portfolio" ? " is-on" : ""}" data-cap-net-mode="portfolio">PORTFOLIO</button>
          <button type="button" class="cap-btn" data-cap-net-expand>${networkExpanded ? "COLLAPSE" : "EXPAND"}</button>
        </div>
        ${shown.length ? svgOut : `<div class="cap-empty-inline">No reported bilateral relationships for this filter.</div>`}
        <p class="cap-muted">Nodes are countries. Solid lines are reported direct investment positions (IMF DIP); dashed lines are reported portfolio securities positions (IMF PIP). Line width follows magnitude. Hover a line or node for its value, source and reporting period. Click a node to select that country. These are reported investment relationships, not verified direct capital transfers.</p>
        <details class="cap-details"><summary>RELATIONSHIP TABLE</summary>
          <table class="cap-table"><thead><tr><th>Partner</th><th>Direction</th><th>Value</th><th>Type</th><th>Source</th><th>Period</th></tr></thead><tbody>
            ${shown
              .map(
                (n) =>
                  `<tr><td><button type="button" class="cap-linkbtn" data-cap-partner="${esc(n.iso)}">${countryFlag(n.iso)} ${esc(countryName(n.iso))}</button></td><td>${[...n.dirs].map((x) => (x === "in" ? "Into " + countryName(d.iso) : "From " + countryName(d.iso))).join("; ")}</td><td>${esc(fmtUsd(n.value))}</td><td>${[...n.kinds].join(" + ")}</td><td>${[...n.sources].join(", ")}</td><td>${[...n.periods].join(", ") || "—"}</td></tr>`,
              )
              .join("")}
          </tbody></table>
        </details>
      </div>`;
  }

  /* ---------------- insights ---------------- */

  function renderInsightList(data: any, compact = false): string {
    if (!data) return `<p class="cap-muted">Loading research insights…</p>`;
    if (data.status !== "connected") return `<p class="cap-err">${esc(data.message || "Insights unavailable.")}</p>`;
    const list = data.insights || [];
    if (!list.length) return `<div class="cap-empty-inline">No reported changes are available for ${esc(String(data.year))}.</div>`;
    return `<div class="cap-insights">${list
      .slice(0, compact ? 3 : 20)
      .map((ins: any) => {
        const mag = ins.magnitude;
        let magHtml = "";
        if (Array.isArray(mag)) {
          magHtml = `<ul class="cap-list">${mag
            .map((m: any) => `<li>${esc(m.name || m.region || m.iso)}: ${m.value != null ? esc(fmtUsd(m.value)) : m.change != null ? `${esc(fmtUsd(m.change))}${m.pct != null ? ` (${esc(fmtPct(m.pct))})` : ""}` : m.net != null ? `net ${esc(fmtUsd(m.net))}` : ""}</li>`)
            .join("")}</ul>`;
        } else if (mag && typeof mag === "object") {
          const parts: string[] = [];
          if (Array.isArray(mag.positive)) parts.push(`Positive net: ${mag.positive.map((x: any) => `${x.name} ${fmtUsd(x.net)}`).join("; ")}`);
          if (Array.isArray(mag.negative)) parts.push(`Negative net: ${mag.negative.map((x: any) => `${x.name} ${fmtUsd(x.net)}`).join("; ")}`);
          magHtml = `<p class="cap-copy">${esc(parts.join(" · "))}</p>`;
        }
        return `<div class="cap-insight">
          <div class="cap-insight-head"><b>${esc(ins.title)}</b><span class="cap-tag">${esc(ins.kind || "insight")}</span></div>
          <p class="cap-copy">${esc(ins.whatChanged)}</p>
          ${magHtml}
          <div class="cap-insight-meta">
            <span>Period: ${esc(String(ins.period ?? "—"))}${ins.comparisonPeriod ? ` vs ${esc(String(ins.comparisonPeriod))}` : ""}</span>
            <span>Asset class: ${esc(ins.assetClass || "—")}</span>
            ${ins.region ? `<span>Region: ${esc(ins.region)}</span>` : ""}
            ${Array.isArray(ins.countries) && ins.countries.length ? `<span>Countries: ${esc(ins.countries.map((c: string) => countryName(c)).join(", "))}</span>` : ""}
            <span>Source: ${esc(ins.source || "—")}</span>
          </div>
          <p class="cap-muted"><b>Confidence:</b> ${esc(ins.confidence || "—")} <b>Limits:</b> ${esc(ins.limitations || "—")}</p>
        </div>`;
      })
      .join("")}</div>`;
  }

  function renderInsights(): void {
    const host = pane("insights");
    host.innerHTML = `
      <div class="cap-card">
        <div class="cap-card-head"><b>GLOBAL CAPITAL FLOW INSIGHTS · ${year}</b><span class="cap-sub">Observed reported changes · no causal claims</span></div>
        <p class="cap-muted">Each insight compares reported values for the same indicator and period. The change is arithmetic. The module does not invent causes for financial movements. AI explanations, where shown, separate observed data from interpretation.</p>
        ${renderInsightList(insights)}
      </div>`;
  }

  /* ---------------- AI ---------------- */

  function renderAi(): void {
    const host = pane("ai");
    const r = aiResult;
    host.innerHTML = `
      <div class="cap-card">
        <div class="cap-card-head"><b>AI GLOBAL CAPITAL RESEARCH ASSISTANT</b><span class="cap-sub">Retrieval-based · answers from loaded source data only</span></div>
        <div class="cap-ai-suggest">${AI_SUGGESTIONS.map((q) => `<button type="button" class="cap-chip" data-cap-ai-suggest="${esc(q)}">${esc(q)}</button>`).join("")}</div>
        <form class="cap-ai-form" data-cap-ai-form>
          <input type="text" data-cap-ai-input placeholder="Ask about global capital flows, FDI, portfolio flows, reserves or a country…" aria-label="Ask the capital research assistant" maxlength="240" value="${esc(aiQuestion)}" />
          <button type="submit" class="cap-btn cap-btn-primary"${aiLoading ? " disabled" : ""}>${aiLoading ? "RESEARCHING…" : "ASK"}</button>
        </form>
        ${aiError ? `<p class="cap-err">${esc(aiError)}</p>` : ""}
        ${
          r && r.status === "connected"
            ? `<div class="cap-ai-answer">
                 <div class="cap-result-head"><b>ANSWER</b><span>${esc(r.mode || "retrieval-based")} · period ${esc(String(r.period ?? "—"))} · not investment advice</span></div>
                 <p class="cap-copy">${esc(r.answer)}</p>
                 ${r.facts?.length ? `<div class="cap-subhead">RETRIEVED FACTS</div><ul class="cap-list">${r.facts.map((f: string) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
                 ${r.calculations?.length ? `<div class="cap-subhead">CALCULATIONS</div><ul class="cap-list">${r.calculations.map((f: string) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
                 ${r.missing?.length ? `<div class="cap-subhead">UNAVAILABLE INFORMATION</div><ul class="cap-list">${r.missing.map((f: string) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
                 <div class="cap-subhead">SOURCES</div><ul class="cap-list">${(r.sources || []).map((s: string) => `<li>${esc(s)}</li>`).join("")}</ul>
                 <div class="cap-subhead">LIMITS AND INTERPRETATION</div>
                 <p class="cap-muted">${esc(r.interpretation || "")}</p>
                 <ul class="cap-list">${(r.limitations || []).map((m: string) => `<li>${esc(m)}</li>`).join("")}</ul>
               </div>`
            : `<p class="cap-muted">Ask a question about reported global capital flows. The assistant retrieves values from the loaded World Bank WDI overview and IMF bilateral data, shows its calculations and sources, and states what is unavailable. It is retrieval-based: no generative model is connected, and it never invents values or claims access to live data.</p>`
        }
      </div>`;
  }

  /* ---------------- tabs ---------------- */

  function setTab(id: TabId): void {
    activeTab = id;
    $$<HTMLButtonElement>("[data-cap-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.capTab === id)));
    (["explorer", "timeline", "network", "insights", "ai"] as TabId[]).forEach((t) => {
      pane(t).hidden = t !== id;
    });
    if (id === "explorer") renderExplorer();
    if (id === "timeline") renderTimeline();
    if (id === "network") renderNetwork();
    if (id === "insights") renderInsights();
    if (id === "ai") renderAi();
  }

  /* ---------------- loading ---------------- */

  async function ensureOverview(y: number): Promise<void> {
    if (overview) return;
    if (overviewCache.has(y)) {
      overview = overviewCache.get(y);
      return;
    }
    const data = await fetch("/data/capital-overview.json").then((r) => r.json());
    overviewCache.set(y, data);
    overview = data;
  }

  async function ensureInsights(y: number): Promise<void> {
    if (insightsCache.has(y)) {
      insights = insightsCache.get(y);
      return;
    }
    try {
      const data = await apiGet(`/api/capital?view=insights&year=${y}`);
      insightsCache.set(y, data);
      insights = data;
    } catch (err) {
      insights = { status: "unavailable", message: String((err as Error)?.message || err), insights: [] };
    }
  }

  async function selectCountry(iso: string): Promise<void> {
    if (!iso || !meta[iso]) return;
    selectedIso = iso;
    countryError = "";
    commoditiesData = null;
    flowDetail.hidden = true;
    renderMap();
    renderCountryPanel();
    if (!timelineDragging) renderTimeline();
    renderNetwork();
    const key = `${iso}:${year}`;
    if (countryCache.has(key)) {
      countryData = countryCache.get(key);
      renderCountryPanel();
      renderMap();
      renderNetwork();
      return;
    }
    countryLoading = true;
    renderCountryPanel();
    try {
      const data = await apiGet(`/api/capital?view=country&iso=${encodeURIComponent(iso)}&year=${year}`);
      if (disposed || selectedIso !== iso) return;
      if (data.status === "error") throw new Error(data.message || "Country data unavailable");
      countryCache.set(key, data);
      countryData = data;
    } catch (err) {
      if (disposed || selectedIso !== iso) return;
      countryError = String((err as Error)?.message || err);
      countryData = null;
    } finally {
      if (selectedIso === iso) {
        countryLoading = false;
        renderCountryPanel();
        renderMap();
        renderNetwork();
      }
    }
  }

  async function loadCommodities(): Promise<void> {
    if (!selectedIso || commoditiesLoading) return;
    commoditiesLoading = true;
    renderCountryPanel();
    try {
      const data = await apiGet(`/api/capital?view=commodities&iso=${encodeURIComponent(selectedIso)}&year=${year}`);
      commoditiesData = data;
    } catch (err) {
      commoditiesData = { status: "unavailable", message: String((err as Error)?.message || err), groups: [] };
    } finally {
      commoditiesLoading = false;
      renderCountryPanel();
    }
  }

  async function runExplorer(): Promise<void> {
    if (explorerA === explorerB) {
      explorerError = "Choose two different countries.";
      renderExplorer();
      return;
    }
    explorerLoading = true;
    explorerError = "";
    renderExplorer();
    try {
      const data = await apiGet(`/api/capital?view=bilateral&a=${encodeURIComponent(explorerA)}&b=${encodeURIComponent(explorerB)}&year=${year}`);
      if (data.status === "error") throw new Error(data.message || "Bilateral data unavailable");
      explorerResult = data;
    } catch (err) {
      explorerError = String((err as Error)?.message || err);
      explorerResult = null;
    } finally {
      explorerLoading = false;
      renderExplorer();
    }
  }

  async function askAi(q: string): Promise<void> {
    const question = q.trim();
    if (!question) return;
    aiQuestion = question;
    aiLoading = true;
    aiError = "";
    renderAi();
    try {
      const params = new URLSearchParams({ view: "ai", q: question, year: String(year) });
      if (selectedIso) params.set("iso", selectedIso);
      const data = await apiGet(`/api/capital?${params.toString()}`);
      if (data.status === "error") throw new Error(data.message || "Assistant unavailable");
      aiResult = data;
    } catch (err) {
      aiError = String((err as Error)?.message || err);
      aiResult = null;
    } finally {
      aiLoading = false;
      renderAi();
    }
  }

  async function setYear(y: number): Promise<void> {
    if (!Number.isInteger(y)) return;
    year = y;
    yearSelect.value = String(y);
    flowDetail.hidden = true;
    const skipTimeline = timelineDragging;
    try {
      await ensureOverview(y);
    } catch (err) {
      setStatus(`Overview unavailable: ${String((err as Error)?.message || err)}`);
    }
    void ensureInsights(y).then(() => {
      if (disposed) return;
      if (!timelineDragging) renderTimeline();
      renderInsights();
    });
    if (selectedIso) {
      const key = `${selectedIso}:${year}`;
      if (countryCache.has(key)) {
        countryData = countryCache.get(key);
        renderCountryPanel();
      } else {
        void selectCountry(selectedIso);
      }
    }
    renderMap();
    renderAnalytics();
    if (!skipTimeline && !timelineDragging) renderTimeline();
    renderInsights();
    renderNetwork();
    if (activeTab === "explorer") renderExplorer();
  }

  function renderAll(): void {
    renderMap();
    renderCountryPanel();
    renderAnalytics();
    setTab(activeTab);
  }

  /* ---------------- events ---------------- */

  svg.addEventListener("click", (ev) => {
    if (dragMoved) {
      dragMoved = false;
      return;
    }
    const target = ev.target as Element;
    const flowEl = target.closest<SVGElement>("[data-flow-hit]");
    let countryEl = target.closest<SVGElement>(".cap-country");
    // A flow line can overlap a country. If a country lies under the pointer, prefer the country.
    if (!countryEl && flowEl) {
      const under = document.elementsFromPoint(ev.clientX, ev.clientY).find((el) => el.classList?.contains("cap-country")) as SVGElement | undefined;
      if (under) countryEl = under;
    }
    if (countryEl && countryEl.dataset.iso) {
      void selectCountry(countryEl.dataset.iso);
      return;
    }
    // Touch tolerance: find the nearest country centroid within a screen-pixel limit.
    const nearestCountry = (clientX: number, clientY: number, pxLimit: number): string => {
      const r = svg.getBoundingClientRect();
      const scale = Math.min(r.width / W, r.height / H) || 1;
      const [wx, wy] = clientToWorld(clientX, clientY);
      let bestIso = "";
      let bestDist = pxLimit / scale;
      for (const c of Object.values(meta)) {
        if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lon)) continue;
        const [px, py] = project(c.lon, c.lat);
        const sx = px * mapView.k + mapView.tx;
        const sy = py * mapView.k + mapView.ty;
        const dist = Math.hypot(sx - wx, sy - wy);
        if (dist <= bestDist) {
          bestDist = dist;
          bestIso = c.iso3;
        }
      }
      return bestIso;
    };
    if (flowEl) {
      // A flow line near a small country: prefer the country when the tap is within 8 px of it.
      const near = nearestCountry(ev.clientX, ev.clientY, 8);
      if (near) {
        void selectCountry(near);
        return;
      }
      const idx = Number(flowEl.dataset.flowHit);
      const f = flowIndex[idx];
      if (f) {
        flowDetail.hidden = false;
        flowDetail.innerHTML = `<div class="cap-flow-card"><div><b>${esc(f.label)}</b><span class="cap-sub">${esc(f.source)} · period ${f.period ?? "—"} · ${esc(f.basis)}</span></div><div class="cap-flow-value">${esc(fmtUsd(f.value))}</div><button type="button" class="cap-btn" data-cap-close-flow aria-label="Close flow detail">CLOSE ×</button></div>`;
      }
      return;
    }
    // Tap on empty map space: select the nearest country within 22 screen px.
    const near = nearestCountry(ev.clientX, ev.clientY, 22);
    if (near) void selectCountry(near);
  });

  svg.addEventListener("mousemove", (ev) => {
    const target = ev.target as Element;
    const flowEl = target.closest<SVGElement>("[data-flow-hit]");
    if (flowEl) {
      const f = flowIndex[Number(flowEl.dataset.flowHit)];
      if (f) {
        showTooltip(`<b>${esc(f.label)}</b><span>${esc(fmtUsd(f.value))} · ${esc(f.source)} · ${f.period ?? "—"}</span><i>${esc(f.basis)} · click for detail</i>`, ev.clientX, ev.clientY);
        return;
      }
    }
    const countryEl = target.closest<SVGElement>(".cap-country");
    if (countryEl && countryEl.dataset.iso) {
      const iso = countryEl.dataset.iso;
      const v = metricValue(iso, category, year);
      showTooltip(`<b>${esc(countryName(iso))}</b><span>${esc(metricLabel(category))}: ${v !== null ? esc(fmtUsd(v)) : "Unavailable"} · ${year}</span><i>Click for country intelligence</i>`, ev.clientX, ev.clientY);
      return;
    }
    hideTooltip();
  });
  svg.addEventListener("mouseleave", hideTooltip);

  // pan and zoom
  let dragging = false;
  let dragMoved = false;
  let dragStart = { x: 0, y: 0, tx: 0, ty: 0 };
  svg.addEventListener("pointerdown", (ev) => {
    if ((ev.target as Element).closest("[data-flow-hit], .cap-country")) return;
    dragging = true;
    dragMoved = false;
    dragStart = { x: ev.clientX, y: ev.clientY, tx: mapView.tx, ty: mapView.ty };
    svg.setPointerCapture?.(ev.pointerId);
  });
  svg.addEventListener("pointermove", (ev) => {
    if (!dragging) return;
    if (Math.hypot(ev.clientX - dragStart.x, ev.clientY - dragStart.y) > 6) dragMoved = true;
    const r = svg.getBoundingClientRect();
    const scale = Math.min(r.width / W, r.height / H) || 1;
    mapView.tx = dragStart.tx + (ev.clientX - dragStart.x) / scale;
    mapView.ty = dragStart.ty + (ev.clientY - dragStart.y) / scale;
    updateTransform();
  });
  svg.addEventListener("pointerup", () => {
    dragging = false;
  });
  svg.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const [wx, wy] = clientToWorld(ev.clientX, ev.clientY);
    zoomAt(ev.deltaY < 0 ? 1.18 : 0.85, wx, wy);
  }, { passive: false });
  $<HTMLButtonElement>("[data-cap-zoom-in]").addEventListener("click", () => zoomAt(1.35));
  $<HTMLButtonElement>("[data-cap-zoom-out]").addEventListener("click", () => zoomAt(0.74));
  $<HTMLButtonElement>("[data-cap-reset]").addEventListener("click", resetMap);

  // category buttons
  $$<HTMLButtonElement>("[data-cap-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.capCat as CategoryId;
      if (!CATEGORIES.some((c) => c.id === id)) return;
      category = id;
      $$<HTMLButtonElement>("[data-cap-cat]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.capCat === id)));
      flowDetail.hidden = true;
      renderMap();
      if (category === "commodities" && selectedIso && !commoditiesData) void loadCommodities();
    });
  });

  yearSelect.addEventListener("change", () => {
    void setYear(Number(yearSelect.value));
  });

  // search
  function renderSearchResults(q: string): void {
    const query = q.trim().toLowerCase();
    if (!query) {
      searchResults.hidden = true;
      searchResults.innerHTML = "";
      return;
    }
    const matches = Object.values(meta)
      .filter((c) => c.name.toLowerCase().includes(query) || c.iso3.toLowerCase() === query || c.iso2.toLowerCase() === query)
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 10);
    searchResults.hidden = false;
    searchResults.innerHTML = matches.length
      ? matches.map((c) => `<button type="button" class="cap-search-item" data-cap-search-iso="${esc(c.iso3)}"><span>${flagEmoji(c.iso2)} ${esc(c.name)}</span><i>${esc(c.region || c.iso3)}</i></button>`).join("")
      : `<div class="cap-search-empty">No supported country matches "${esc(q)}".</div>`;
  }
  searchInput.addEventListener("input", () => renderSearchResults(searchInput.value));
  searchInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      searchResults.hidden = true;
      return;
    }
    if (ev.key === "Enter") {
      ev.preventDefault();
      const first = searchResults.querySelector<HTMLElement>("[data-cap-search-iso]");
      if (first && first.dataset.capSearchIso) {
        searchResults.hidden = true;
        searchInput.value = "";
        void selectCountry(first.dataset.capSearchIso);
      }
    }
  });
  searchResults.addEventListener("click", (ev) => {
    const btn = (ev.target as Element).closest<HTMLElement>("[data-cap-search-iso]");
    if (!btn || !btn.dataset.capSearchIso) return;
    searchResults.hidden = true;
    searchInput.value = "";
    void selectCountry(btn.dataset.capSearchIso);
  });
  document.addEventListener("click", (ev) => {
    if (!(ev.target as Element).closest(".capital-search")) searchResults.hidden = true;
  });

  // delegated clicks inside section
  section.addEventListener("click", (ev) => {
    const target = ev.target as Element;
    const partner = target.closest<HTMLElement>("[data-cap-partner]");
    if (partner && partner.dataset.capPartner) {
      void selectCountry(partner.dataset.capPartner);
      return;
    }
    if (target.closest("[data-cap-clear-country]")) {
      selectedIso = "";
      countryData = null;
      countryError = "";
      commoditiesData = null;
      flowDetail.hidden = true;
      renderMap();
      renderCountryPanel();
      renderTimeline();
      renderNetwork();
      return;
    }
    if (target.closest("[data-cap-retry-country]")) {
      if (selectedIso) void selectCountry(selectedIso);
      return;
    }
    if (target.closest("[data-cap-load-commodities]")) {
      void loadCommodities();
      return;
    }
    if (target.closest("[data-cap-close-flow]")) {
      flowDetail.hidden = true;
      return;
    }
    const tabBtn = target.closest<HTMLElement>("[data-cap-tab]");
    if (tabBtn && tabBtn.dataset.capTab) {
      setTab(tabBtn.dataset.capTab as TabId);
      return;
    }
    const yearBtn = target.closest<HTMLElement>("[data-cap-year-btn]");
    if (yearBtn && yearBtn.dataset.capYearBtn) {
      void setYear(Number(yearBtn.dataset.capYearBtn));
      return;
    }
    if (target.closest("[data-cap-exp-run]")) {
      void runExplorer();
      return;
    }
    if (target.closest("[data-cap-exp-swap]")) {
      const tmp = explorerA;
      explorerA = explorerB;
      explorerB = tmp;
      renderExplorer();
      return;
    }
    const netMode = target.closest<HTMLElement>("[data-cap-net-mode]");
    if (netMode && netMode.dataset.capNetMode) {
      networkMode = netMode.dataset.capNetMode as "all" | "direct" | "portfolio";
      renderNetwork();
      return;
    }
    if (target.closest("[data-cap-net-expand]")) {
      networkExpanded = !networkExpanded;
      renderNetwork();
      return;
    }
    const suggest = target.closest<HTMLElement>("[data-cap-ai-suggest]");
    if (suggest && suggest.dataset.capAiSuggest) {
      void askAi(suggest.dataset.capAiSuggest);
      return;
    }
  });

  section.addEventListener("change", (ev) => {
    const target = ev.target as HTMLSelectElement;
    if (target.matches("[data-cap-exp-a]")) explorerA = target.value;
    if (target.matches("[data-cap-exp-b]")) explorerB = target.value;
    if (target.matches("[data-cap-exp-year]")) {
      void setYear(Number(target.value));
    }
  });
  section.addEventListener("input", (ev) => {
    const target = ev.target as HTMLInputElement;
    if (target.matches("[data-cap-timeline]")) {
      const y = Number(target.value);
      const label = section.querySelector("[data-cap-timeline-label]");
      if (label) label.textContent = String(y);
      if (y !== year) {
        // Keep the slider element alive during a pointer drag: update the map and analytics, not the timeline pane.
        void setYear(y);
      }
    }
  });
  section.addEventListener("pointerdown", (ev) => {
    if ((ev.target as Element).matches("[data-cap-timeline]")) timelineDragging = true;
  });
  window.addEventListener("pointerup", () => {
    if (!timelineDragging) return;
    // The change handler finishes the final render; this fallback clears the flag when no change event fires.
    window.setTimeout(() => {
      if (!timelineDragging) return;
      timelineDragging = false;
      renderTimeline();
    }, 300);
  });
  section.addEventListener("change", (ev) => {
    const target = ev.target as HTMLInputElement;
    if (target.matches("[data-cap-timeline]")) {
      const y = Number(target.value);
      timelineDragging = false;
      if (y !== year) void setYear(y);
      else renderTimeline();
    }
  });
  section.addEventListener("submit", (ev) => {
    const form = (ev.target as Element).closest<HTMLFormElement>("[data-cap-ai-form]");
    if (!form) return;
    ev.preventDefault();
    const input = form.querySelector<HTMLInputElement>("[data-cap-ai-input]");
    if (input) void askAi(input.value);
  });

  /* ---------------- boot ---------------- */

  async function boot(): Promise<void> {
    try {
      const [geoRes, metaRes, snapRes, ovRes] = await Promise.all([
        fetch("/geo/countries-50m.geojson").then((r) => r.json()),
        fetch("/geo/tariff-countries.json").then((r) => r.json()),
        fetch("/data/capital-bilateral.json").then((r) => r.json()),
        fetch("/data/capital-overview.json").then((r) => r.json()),
      ]);
      if (disposed) return;
      geo = (geoRes.features || []) as GeoFeature[];
      meta = (metaRes.countries || {}) as Record<string, CountryMeta>;
      snapshot = snapRes as Snapshot;
      overview = ovRes;
      year = ovRes.year || ovRes.defaultYear || ovRes.latestYear || 2022;
      overviewCache.set(year, ovRes);
      yearSelect.innerHTML = (ovRes.years || [year]).map((y: number) => `<option value="${y}"${y === year ? " selected" : ""}>${y}</option>`).join("");
      freshEl.textContent = `LATEST REPORTED YEAR ${ovRes.latestYear || year} · RETRIEVED ${fmtTime(ovRes.fetchedAt)}`;
      renderBaseMap();
      loading.hidden = true;
      renderAll();
      void ensureInsights(year).then(() => {
        if (disposed) return;
        renderTimeline();
        renderInsights();
      });
    } catch (err) {
      loading.hidden = true;
      freshEl.textContent = "DATA UNAVAILABLE";
      setStatus(`Capital data unavailable: ${String((err as Error)?.message || err)}`);
      renderBaseMap();
      renderMap();
      renderAnalytics();
      renderCountryPanel();
      setTab(activeTab);
    }
  }

  // Route /capital-flow-universe opens this section directly.
  const openFromPath = () => {
    if (window.location.pathname.replace(/\/+$/, "") !== "/capital-flow-universe") return;
    const jump = () => {
      const el = document.getElementById("capital-flow-universe");
      if (!el) return;
      const root = document.documentElement;
      const prev = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY);
      window.requestAnimationFrame(() => {
        root.style.scrollBehavior = prev;
      });
    };
    window.setTimeout(jump, 80);
    window.setTimeout(jump, 900);
  };
  window.addEventListener("akverse:capital-route", openFromPath);
  openFromPath();

  void boot();
}
