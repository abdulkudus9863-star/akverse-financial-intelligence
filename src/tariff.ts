import "./tariff.css";
import {
  TARIFF_MODES,
  TARIFF_YEARS,
  TARIFF_DEFAULT_YEAR,
  TARIFF_INDICATORS,
  TARIFF_SOURCES,
  TARIFF_LIMITATIONS,
  HS_PRODUCTS,
  TRADE_AGREEMENTS,
  flagEmoji,
  fmtUsd,
  fmtPct,
  fmtDate,
  shortName,
  searchProducts,
  productByHs,
  productByQuery,
  routeWidth,
  filterPartners,
  agreementsFor,
  dutyScenario,
  tariffColor,
  tariffLegendBins,
  type TariffMode,
  type TariffCountryMeta,
  type PartnerFlow,
  type TradeAgreement,
} from "./tariffData";

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

type GeoFeature = {
  id: string;
  name: string;
  label: [number, number] | null;
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] };
};

type Overview = {
  status: string;
  year: number;
  fetchedAt?: string;
  tariffs: Record<string, number>;
  latestTariffs: Record<string, { value: number; year: number }>;
  tariffProvider: { indicatorName?: string; unit?: string; source?: string; fetchedAt?: string; providerUpdated?: string; year?: number; stale?: boolean };
  countries?: Record<string, TariffCountryMeta>;
  reporters?: Record<string, { code: number; name: string }>;
  agreements?: TradeAgreement[];
  writes?: number;
};

type CountryResponse = {
  status: string;
  iso3: string;
  year: number;
  fetchedAt?: string;
  profile: { iso3: string; iso2: string; name: string; region: string; income?: string; reporterCode?: number | null };
  trade: null | {
    status: string;
    year: number;
    reporterCode: number;
    reportedBy: string;
    currency: string;
    exports: { value: number | null; partners: PartnerFlow[]; partnerCount: number; basis: string };
    imports: { value: number | null; partners: PartnerFlow[]; partnerCount: number; basis: string };
    balance: number | null;
    source: string;
    sourceUrl: string;
    fetchedAt: string;
  };
  tradeError?: string;
  tariff: null | { indicatorName: string; value: number; observedYear: number; unit: string; source: string; fetchedAt?: string };
  wbGoodsServices?: { exports: { value: number; year: number } | null; imports: { value: number; year: number } | null; source: string } | null;
  agreements?: TradeAgreement[];
  limitations?: string[];
  sources?: string[];
  _stale?: boolean;
};

type BilateralResponse = {
  status: string;
  year: number;
  fetchedAt?: string;
  a: { iso3: string; iso2: string; name: string; reporterCode: number | null };
  b: { iso3: string; iso2: string; name: string; reporterCode: number | null };
  flows: { key: string; label: string; from: string; reporterIso: string; partnerIso: string; value: number | null; currency: string; year: number; flow: string; basis: string; source: string; status: string }[];
  balanceFromA: { value: number | null; reporter: string; period: number; currency: string; note: string };
  tariffProfiles: { iso3: string; name: string; value: number; year: number; unit: string; indicator?: string }[];
  agreements: TradeAgreement[];
  reconciliation: string;
  limitations?: string[];
  _stale?: boolean;
};

type PolicyResponse = {
  status: string;
  fetchedAt?: string;
  source?: string;
  sourceUrl?: string;
  coverage?: string;
  note?: string;
  items: { id: string; title: string; measureType: string; affectedCountry: string; tradingPartner: string; productHs: string; previousMeasure: string; newMeasure: string; announcementDate: string; effectiveDate: string; status: string; officialSource: string; sourceUrl: string; lastVerified: string; agency?: string; documentType?: string }[];
  _stale?: boolean;
};

type ProductResponse = {
  status: string;
  year: number;
  hs: string;
  fetchedAt?: string;
  importer: { iso3: string; name: string; iso2: string; reporterCode: number | null };
  origin: { iso3: string; name: string; iso2: string; reporterCode: number | null };
  trade: { status: string; value?: number; currency?: string; year?: number; classification?: string; basis?: string; source?: string; sourceUrl?: string; message?: string };
  tariff: {
    mfnSimpleAverage: { value?: number; year?: number; unit?: string; scope?: string; source?: string; status?: string; message?: string };
    productSpecific: { status: string; message: string };
    preferential: { status: string; message: string };
    additionalDuties: { status: string; message: string };
    dutyFormat: string;
  };
  agreements: TradeAgreement[];
  limitations?: string[];
  _stale?: boolean;
};

type MapState = {
  k: number;
  tx: number;
  ty: number;
};

type DrawerKind = "policy" | "product" | "impact" | "agreements" | "sources" | null;

const W = 1000;
const H = 500;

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
    for (const ring of poly) {
      if (Array.isArray(ring)) d += ringPath(ring as number[][]);
    }
  }
  return d;
}

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`akverse:tariff:${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeCache(key: string, value: unknown): void {
  try {
    localStorage.setItem(`akverse:tariff:${key}`, JSON.stringify(value));
  } catch {
    /* storage is optional */
  }
}

async function apiGet<T extends { status?: string }>(params: Record<string, string | number>): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) qs.set(k, String(v));
  const res = await fetch(`/api/tariff?${qs.toString()}`, { headers: { accept: "application/json" } });
  const data = (await res.json()) as T;
  if (!res.ok || data.status === "error") throw new Error(String((data as { message?: string }).message || `HTTP ${res.status}`));
  return data;
}

async function cachedApi<T extends { status?: string }>(key: string, params: Record<string, string | number>): Promise<T> {
  const mem = memoryCache.get(key);
  if (mem) return mem as T;
  try {
    const data = await apiGet<T>(params);
    memoryCache.set(key, data);
    writeCache(key, data);
    return data;
  } catch (err) {
    const cached = readCache<T>(key);
    if (cached) {
      const stale = { ...cached, _stale: true, status: cached.status === "unavailable" ? "unavailable" : "stale" };
      memoryCache.set(key, stale);
      return stale as T;
    }
    throw err;
  }
}

const memoryCache = new Map<string, unknown>();

export function tariffIntelligenceMarkup(): string {
  return `
  <section class="section tariff-section" id="tariff-intelligence" data-idx="7" data-route="/tariff-intelligence" aria-labelledby="tariff-title">
    <div class="tariff-shell" data-tariff-root>
      <div class="tf-head">
        <div class="tf-head-copy">
          <div class="eyebrow">07 / TARIFF INTELLIGENCE</div>
          <h2 class="section-title" id="tariff-title">Explore the connections <em>behind global trade.</em></h2>
        </div>
        <div class="tf-head-actions" role="group" aria-label="Tariff intelligence tools">
          <button class="tf-tool" type="button" data-open-drawer="product">PRODUCT / HS SEARCH</button>
          <button class="tf-tool" type="button" data-open-drawer="policy">POLICY MONITOR</button>
          <button class="tf-tool" type="button" data-open-drawer="impact">TARIFF IMPACT LAB</button>
          <button class="tf-tool" type="button" data-open-drawer="agreements">AGREEMENTS</button>
          <button class="tf-tool" type="button" data-open-drawer="sources">SOURCES</button>
        </div>
      </div>

      <div class="tf-map-wrap">
        <div class="tf-toolbar">
          <div class="tf-modes" role="group" aria-label="Map visualization mode">
            ${TARIFF_MODES.map((m) => `<button class="tf-mode" type="button" data-mode="${m.id}" aria-pressed="${m.id === "network"}" title="${esc(m.help)}"><b>${m.code}</b>${esc(m.label)}</button>`).join("")}
          </div>
          <div class="tf-toolbar-row">
            <label class="tf-field"><span>YEAR</span><select data-year>${TARIFF_YEARS.map((y) => `<option value="${y}"${y === TARIFF_DEFAULT_YEAR ? " selected" : ""}>${y}</option>`).join("")}</select></label>
            <label class="tf-field tf-indicator-field" data-indicator-field><span>INDICATOR</span><select data-indicator>${TARIFF_INDICATORS.map((i) => `<option value="${i.id}">${esc(i.short)}${i.available ? "" : " · UNAVAILABLE"}</option>`).join("")}</select></label>
            <div class="tf-search">
              <input type="search" data-search placeholder="Search country, product, HS code, agreement…" autocomplete="off" aria-label="Global trade search" />
              <div class="tf-search-results" data-search-results hidden></div>
            </div>
            <button class="tf-tool tf-filter-toggle" type="button" data-filter-toggle aria-expanded="false">FILTERS</button>
          </div>
          <div class="tf-filters" data-filters hidden>
            <label class="tf-field"><span>REGION</span><select data-filter-region><option value="">All regions</option></select></label>
            <label class="tf-field"><span>TRADE PARTNER</span><select data-filter-partner><option value="">All partners</option></select></label>
            <label class="tf-field"><span>MIN TRADE VALUE</span><select data-filter-min><option value="0">No minimum</option><option value="100000000">$100M</option><option value="1000000000">$1B</option><option value="5000000000">$5B</option><option value="10000000000">$10B</option><option value="50000000000">$50B</option></select></label>
            <label class="tf-check"><input type="checkbox" data-toggle-labels /> Show labels</label>
            <button class="tf-tool" type="button" data-reset-view>RESET MAP</button>
          </div>
        </div>

        <div class="tf-stage" data-stage>
          <svg class="tf-map" data-map viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="application" aria-label="Interactive 2D world trade map. Select a country to explore trade connections. Drag to pan and scroll to zoom.">
            <defs>
              <radialGradient id="tf-ocean" cx="50%" cy="45%" r="75%"><stop offset="0%" stop-color="#0d1214"/><stop offset="100%" stop-color="#050505"/></radialGradient>
              <pattern id="tf-grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="rgba(191,197,202,0.045)" stroke-width="0.5"/></pattern>
              <marker id="tf-arrow-export" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 Z" fill="#00e676"/></marker>
              <marker id="tf-arrow-import" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 Z" fill="#bfc5ca"/></marker>
            </defs>
            <rect x="0" y="0" width="${W}" height="${H}" fill="url(#tf-ocean)" />
            <rect x="0" y="0" width="${W}" height="${H}" fill="url(#tf-grid)" />
            <g data-viewport>
              <g data-countries></g>
              <g data-routes></g>
              <g data-labels></g>
            </g>
          </svg>

          <div class="tf-loading" data-loading>LOADING WORLD MAP AND TRADE DATA…</div>
          <div class="tf-tooltip" data-tooltip hidden></div>

          <div class="tf-legend" data-legend></div>

          <div class="tf-map-controls" role="group" aria-label="Map zoom controls">
            <button type="button" data-zoom-in aria-label="Zoom in">+</button>
            <button type="button" data-zoom-out aria-label="Zoom out">−</button>
            <button type="button" data-reset-view aria-label="Reset to global view">RESET</button>
          </div>

          <div class="tf-statusbar" data-statusbar><span>CONNECTING TO SOURCES…</span></div>

          <aside class="tf-panel" data-panel aria-live="polite">
            <div class="tf-panel-empty">
              <b>SELECT A COUNTRY</b>
              <p>Click a country on the map, or search above. The map shows imports, exports, tariffs and trade agreements from public sources.</p>
              <p class="tf-muted">The map is the main view. Countries without tariff or trade observations show an honest unavailable state.</p>
            </div>
          </aside>
          <button class="tf-sheet-close" type="button" data-sheet-close hidden aria-label="Close country panel">CLOSE ×</button>
          <div class="tf-stage-scrim" data-sheet-scrim hidden></div>

          <div class="tf-drawer" data-drawer hidden>
            <div class="tf-drawer-head">
              <div data-drawer-title></div>
              <button class="tf-tool" type="button" data-close-drawer aria-label="Close panel">CLOSE ×</button>
            </div>
            <div class="tf-drawer-body" data-drawer-body></div>
          </div>
        </div>
      </div>
      <p class="tf-footnote">TARIFF INTELLIGENCE · Map-first global trade atlas. Real observations only. A scenario in the Tariff Impact Lab is not a forecast. Nothing here is trade, legal or investment advice.</p>
    </div>
  </section>`;
}

export function mountTariffIntelligence(root: ParentNode): () => void {
  const section = root.querySelector<HTMLElement>("#tariff-intelligence");
  if (!section) return () => {};

  const $ = <T extends Element>(sel: string) => section.querySelector<T>(sel) as T;
  const $$ = <T extends Element>(sel: string) => Array.from(section.querySelectorAll<T>(sel));

  const svg = $<SVGSVGElement>("[data-map]");
  const viewport = $<SVGGElement>("[data-viewport]");
  const countriesLayer = $<SVGGElement>("[data-countries]");
  const routesLayer = $<SVGGElement>("[data-routes]");
  const labelsLayer = $<SVGGElement>("[data-labels]");
  const stage = $<HTMLElement>("[data-stage]");
  const loading = $<HTMLElement>("[data-loading]");
  const tooltip = $<HTMLElement>("[data-tooltip]");
  const legend = $<HTMLElement>("[data-legend]");
  const statusbar = $<HTMLElement>("[data-statusbar]");
  const panel = $<HTMLElement>("[data-panel]");
  const searchInput = $<HTMLInputElement>("[data-search]");
  const searchResults = $<HTMLElement>("[data-search-results]");
  const yearSelect = $<HTMLSelectElement>("[data-year]");
  const indicatorSelect = $<HTMLSelectElement>("[data-indicator]");
  const indicatorField = $<HTMLElement>("[data-indicator-field]");
  const filters = $<HTMLElement>("[data-filters]");
  const filterToggle = $<HTMLButtonElement>("[data-filter-toggle]");
  const filterRegion = $<HTMLSelectElement>("[data-filter-region]");
  const filterPartner = $<HTMLSelectElement>("[data-filter-partner]");
  const filterMin = $<HTMLSelectElement>("[data-filter-min]");
  const labelsToggle = $<HTMLInputElement>("[data-toggle-labels]");
  const sheetClose = $<HTMLButtonElement>("[data-sheet-close]");
  const sheetScrim = $<HTMLElement>("[data-sheet-scrim]");
  const drawer = $<HTMLElement>("[data-drawer]");
  const drawerTitle = $<HTMLElement>("[data-drawer-title]");
  const drawerBody = $<HTMLElement>("[data-drawer-body]");

  let disposed = false;
  let geo: GeoFeature[] = [];
  let countriesMeta: Record<string, TariffCountryMeta> = {};
  let overview: Overview | null = null;
  let selected: string | null = null;
  let compareTarget: string | null = null;
  let compareArmed = false;
  let panelKind: "country" | "bilateral" | "compare" = "country";
  let countryData: CountryResponse | null = null;
  let countryLoading = false;
  let countryError = "";
  let bilateralData: BilateralResponse | null = null;
  let bilateralLoading = false;
  let bilateralError = "";
  let mode: TariffMode = "network";
  let year = TARIFF_DEFAULT_YEAR;
  let indicator = TARIFF_INDICATORS[0].id as string;
  let regionFilter = "";
  let partnerFilter = "";
  let minValue = 0;
  let showLabels = false;
  let drawerKind: DrawerKind = null;
  let policyData: PolicyResponse | null = null;
  let policyError = "";
  let productResult: ProductResponse | null = null;
  let productError = "";
  let impactResult: ReturnType<typeof dutyScenario> | null = null;
  let impactBaselineSource = "";
  let impactError = "";
  let lastStale = false;
  let mapView: MapState = { k: 1, tx: 0, ty: 0 };
  let routeIndex: { iso3: string; name: string; value: number; dir: "export" | "import" }[] = [];

  const countryName = (iso3: string): string => {
    const m = countriesMeta[iso3];
    return shortName(m ? m.name : iso3);
  };
  const countryFlag = (iso3: string): string => flagEmoji(countriesMeta[iso3]?.iso2 || "");
  const tariffAt = (iso3: string): number | undefined => {
    const v = overview?.tariffs?.[iso3];
    return typeof v === "number" && Number.isFinite(v) ? v : undefined;
  };
  const regionName = (iso3: string): string => countriesMeta[iso3]?.region || "";

  function updateTransform(): void {
    mapView.tx = Math.max(W - W * mapView.k, Math.min(0, mapView.tx));
    mapView.ty = Math.max(H - H * mapView.k, Math.min(0, mapView.ty));
    viewport.setAttribute("transform", `translate(${mapView.tx.toFixed(2)} ${mapView.ty.toFixed(2)}) scale(${mapView.k.toFixed(4)})`);
  }

  function focusIso(iso3: string): void {
    const lat = countriesMeta[iso3]?.lat;
    const lon = countriesMeta[iso3]?.lon;
    if (typeof lat !== "number" || typeof lon !== "number") return;
    const [x, y] = project(lon, lat);
    mapView.k = 3.2;
    mapView.tx = W / 2 - x * mapView.k;
    mapView.ty = H / 2 - y * mapView.k;
    updateTransform();
  }

  function resetMap(): void {
    mapView = { k: 1, tx: 0, ty: 0 };
    updateTransform();
  }

  function zoomAt(factor: number, cx = W / 2, cy = H / 2): void {
    const next = Math.max(1, Math.min(14, mapView.k * factor));
    if (next === mapView.k) return;
    const wx = (cx - mapView.tx) / mapView.k;
    const wy = (cy - mapView.ty) / mapView.k;
    mapView.k = next;
    mapView.tx = cx - wx * mapView.k;
    mapView.ty = cy - wy * mapView.k;
    updateTransform();
  }

  function clientToWorld(clientX: number, clientY: number): [number, number] {
    const r = svg.getBoundingClientRect();
    const scale = Math.min(r.width / W, r.height / H) || 1;
    const offX = (r.width - W * scale) / 2;
    const offY = (r.height - H * scale) / 2;
    return [(clientX - r.left - offX) / scale, (clientY - r.top - offY) / scale];
  }

  function setTooltip(html: string, clientX: number, clientY: number): void {
    const r = stage.getBoundingClientRect();
    tooltip.innerHTML = html;
    tooltip.hidden = false;
    const x = Math.max(8, Math.min(r.width - 230, clientX - r.left + 14));
    const y = Math.max(8, Math.min(r.height - 90, clientY - r.top + 14));
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
  }

  function hideTooltip(): void {
    tooltip.hidden = true;
  }

  function renderBaseMap(): void {
    countriesLayer.innerHTML = geo
      .map((f) => `<path class="tf-country" data-iso="${esc(f.id)}" d="${featurePath(f)}" fill-rule="evenodd"><title>${esc(f.name)}</title></path>`)
      .join("");
    renderMapStyles();
  }

  function currentPartners(): { exports: PartnerFlow[]; imports: PartnerFlow[] } {
    if (mode === "bilateral" && bilateralData) {
      const b = bilateralData.b.iso3;
      const exA = bilateralData.flows.find((f) => f.key === "a_exports_b");
      const exB = bilateralData.flows.find((f) => f.key === "b_exports_a");
      return {
        exports: exA && exA.value !== null ? [{ iso3: b, name: bilateralData.b.name, value: exA.value }] : [],
        imports: exB && exB.value !== null ? [{ iso3: b, name: bilateralData.b.name, value: exB.value }] : [],
      };
    }
    if (!countryData || !countryData.trade) return { exports: [], imports: [] };
    return { exports: countryData.trade.exports.partners, imports: countryData.trade.imports.partners };
  }

  function filteredRoutes(): { iso3: string; name: string; value: number; dir: "export" | "import" }[] {
    if (mode === "tariff" || mode === "agreements") return [];
    const { exports, imports } = currentPartners();
    const regionByIso: Record<string, string> = {};
    for (const [iso, meta] of Object.entries(countriesMeta)) regionByIso[iso] = meta.region;
    const opts = { region: regionFilter, partner: partnerFilter, minValue, regionByIso };
    const out: { iso3: string; name: string; value: number; dir: "export" | "import" }[] = [];
    if (mode === "network" || mode === "exports" || mode === "bilateral") {
      for (const p of filterPartners(exports, opts)) out.push({ iso3: p.iso3, name: p.name, value: p.value, dir: "export" });
    }
    if (mode === "network" || mode === "imports" || mode === "bilateral") {
      for (const p of filterPartners(imports, opts)) out.push({ iso3: p.iso3, name: p.name, value: p.value, dir: "import" });
    }
    return out;
  }

  function renderMapStyles(): void {
    const agreementIds = new Set<string>();
    if (mode === "agreements" && selected) {
      for (const a of agreementsFor(selected)) for (const p of a.participants) agreementIds.add(p);
      agreementIds.add(selected);
    }
    const routes = filteredRoutes();
    const partnerSet = new Set(routes.map((r) => r.iso3));
    if (compareTarget) partnerSet.add(compareTarget);
    const partnerTariffMode = mode === "bilateral";
    $$<SVGPathElement>(".tf-country").forEach((path) => {
      const iso = path.dataset.iso || "";
      let fill = "#0f1417";
      let opacity = 1;
      if (mode === "tariff" || partnerTariffMode) {
        const t = tariffAt(iso);
        fill = tariffColor(t);
        if (regionFilter && regionName(iso) !== regionFilter) opacity = 0.35;
      }
      if (mode === "agreements") {
        fill = agreementIds.has(iso) ? (iso === selected ? "rgba(0,230,118,0.38)" : "rgba(0,230,118,0.15)") : "#0d1113";
        if (regionFilter && regionName(iso) !== regionFilter) opacity = 0.35;
      }
      if (modelHasTradeRoutes() && (partnerSet.has(iso) || iso === selected)) {
        if (iso === selected) fill = "rgba(0,230,118,0.34)";
        else if (iso === compareTarget) fill = "rgba(191,197,202,0.38)";
        else fill = "rgba(0,230,118,0.13)";
      }
      path.setAttribute("fill", fill);
      path.setAttribute("opacity", String(opacity));
      path.classList.toggle("is-selected", iso === selected);
      path.classList.toggle("is-partner", partnerSet.has(iso) && iso !== selected);
      path.classList.toggle("is-compare", iso === compareTarget);
    });
  }

  function modelHasTradeRoutes(): boolean {
    return mode === "network" || mode === "exports" || mode === "imports" || mode === "bilateral";
  }

  function renderRoutes(): void {
    const routes = filteredRoutes();
    routeIndex = routes;
    if (!selected || !routes.length) {
      routesLayer.innerHTML = "";
      labelsLayer.innerHTML = "";
      return;
    }
    const maxValue = Math.max(...routes.map((r) => r.value), 1);
    const sMeta = countriesMeta[selected];
    const sLat = sMeta?.lat;
    const sLon = sMeta?.lon;
    if (typeof sLat !== "number" || typeof sLon !== "number") {
      routesLayer.innerHTML = "";
      return;
    }
    const [sx, sy] = project(sLon, sLat);
    let paths = "";
    let labels = "";
    const labelled = new Set<string>();
    routes.forEach((r, i) => {
      const m = countriesMeta[r.iso3];
      if (!m || typeof m.lat !== "number" || typeof m.lon !== "number") return;
      const [px, py] = project(m.lon, m.lat);
      const dx = px - sx;
      const dy = py - sy;
      const dist = Math.hypot(dx, dy) || 1;
      const bend = Math.min(46, dist * 0.16) * (r.dir === "export" ? 1 : -1);
      const mx = (sx + px) / 2 + (-dy / dist) * bend;
      const my = (sy + py) / 2 + (dx / dist) * bend;
      const startX = r.dir === "export" ? sx : px;
      const startY = r.dir === "export" ? sy : py;
      const endX = r.dir === "export" ? px : sx;
      const endY = r.dir === "export" ? py : sy;
      const d = `M${startX.toFixed(2)},${startY.toFixed(2)} Q${mx.toFixed(2)},${my.toFixed(2)} ${endX.toFixed(2)},${endY.toFixed(2)}`;
      const sw = routeWidth(r.value, maxValue);
      const cls = r.dir === "export" ? "tf-route tf-route-export" : "tf-route tf-route-import";
      const marker = r.dir === "export" ? "url(#tf-arrow-export)" : "url(#tf-arrow-import)";
      paths += `<g><path class="tf-route-hit" data-route-hit="${i}" d="${d}" fill="none" stroke="transparent" stroke-width="14" />`;
      paths += `<path class="${cls}" data-route-hit="${i}" d="${d}" fill="none" stroke="${r.dir === "export" ? "#00e676" : "#bfc5ca"}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-opacity="${r.dir === "export" ? "0.82" : "0.72"}" marker-end="${marker}" />`;
      paths += `<circle cx="${startX.toFixed(2)}" cy="${startY.toFixed(2)}" r="${(2 + sw * 0.45).toFixed(2)}" fill="${r.dir === "export" ? "#00e676" : "#bfc5ca"}" opacity="0.9" />`;
      paths += `<circle cx="${(r.dir === "export" ? px : sx).toFixed(2)}" cy="${(r.dir === "export" ? py : sy).toFixed(2)}" r="${(2.2 + sw * 0.55).toFixed(2)}" fill="${r.dir === "export" ? "rgba(0,230,118,0.25)" : "rgba(191,197,202,0.22)"}" stroke="${r.dir === "export" ? "#00e676" : "#bfc5ca"}" stroke-width="0.8" /></g>`;
      if (showLabels && !labelled.has(r.iso3) && labelled.size < 18) {
        labelled.add(r.iso3);
        labels += `<text class="tf-label" x="${(px + 4).toFixed(2)}" y="${(py - 4).toFixed(2)}">${esc(countryName(r.iso3))}</text>`;
      }
    });
    if (showLabels && !labelled.has(selected)) {
      labels += `<text class="tf-label tf-label-selected" x="${(sx + 5).toFixed(2)}" y="${(sy - 5).toFixed(2)}">${esc(countryName(selected))}</text>`;
    }
    routesLayer.innerHTML = paths;
    labelsLayer.innerHTML = labels;
  }

  function renderLegend(): void {
    const yearLabel = String(year);
    if (mode === "tariff") {
      const ind = TARIFF_INDICATORS.find((i) => i.id === indicator);
      const available = ind ? ind.available : false;
      if (!available) {
        legend.innerHTML = `<div class="tf-legend-title">${esc(ind?.short || "INDICATOR")}</div><p class="tf-legend-note">UNAVAILABLE · ${esc(ind?.note || "")}</p><p class="tf-legend-src">Select MFN SIMPLE AVG for the connected World Bank / WITS indicator.</p>`;
        return;
      }
      const count = overview ? Object.keys(overview.tariffs || {}).length : 0;
      legend.innerHTML = `
        <div class="tf-legend-title">${esc(ind?.label || "MFN SIMPLE AVG")}</div>
        <div class="tf-legend-sub">${esc(yearLabel)} · ${esc(ind?.unit || "%")} · ${count} countries with an observation</div>
        <div class="tf-legend-bins">${tariffLegendBins().map((b) => `<span><i style="background:${b.color}"></i>${esc(b.label)}</span>`).join("")}</div>
        <p class="tf-legend-src">${esc(overview?.tariffProvider?.source || ind?.source || "")}${overview?.tariffProvider?.stale ? " · LAST-KNOWN SNAPSHOT" : ""}</p>
        ${count === 0 ? `<p class="tf-legend-note">No observation for ${esc(yearLabel)}. Try another year; values are never back-filled silently.</p>` : ""}`;
      return;
    }
    if (!selected) {
      legend.innerHTML = `<div class="tf-legend-title">${esc(TARIFF_MODES.find((m) => m.id === mode)?.label || "TRADE NETWORK")}</div><p class="tf-legend-note">${esc(TARIFF_MODES.find((m) => m.id === mode)?.help || "")}</p>`;
      return;
    }
    if (mode === "agreements") {
      const list = agreementsFor(selected);
      legend.innerHTML = `<div class="tf-legend-title">TRADE AGREEMENTS</div><div class="tf-legend-sub">${esc(countryName(selected))} · ${list.length} agreement${list.length === 1 ? "" : "s"} in the reference list</div><p class="tf-legend-note"><i class="tf-key tf-key-agree"></i>Participating economy · <i class="tf-key tf-key-selected"></i>Selected</p><p class="tf-legend-src">Reference list only. Check official schedules and rules of origin.</p>`;
      return;
    }
    if (mode === "bilateral") {
      legend.innerHTML = `<div class="tf-legend-title">BILATERAL TARIFFS</div><p class="tf-legend-note"><i class="tf-key tf-key-export"></i>Exports from selected · <i class="tf-key tf-key-import"></i>Imports into selected</p><p class="tf-legend-src">Tariff colours show country-level simple average applied MFN tariffs. They are not bilateral preferential rates.</p>`;
      return;
    }
    legend.innerHTML = `<div class="tf-legend-title">${esc(TARIFF_MODES.find((m) => m.id === mode)?.label || "TRADE NETWORK")} · ${esc(yearLabel)}</div>
      <p class="tf-legend-note"><i class="tf-key tf-key-export"></i>Exports from ${esc(countryName(selected))} · <i class="tf-key tf-key-import"></i>Imports into ${esc(countryName(selected))}</p>
      <p class="tf-legend-src">Line width follows reported trade value. Hover a route for its summary; click for bilateral detail. Source: UN Comtrade (selected reporter).</p>`;
  }

  function statusHtml(): string {
    const stale = lastStale || Boolean(countryData?._stale) || Boolean(bilateralData?._stale) || Boolean(overview?.tariffProvider?.stale);
    const parts: string[] = [];
    if (stale) parts.push(`<span class="tf-warn">STALE / LAST-KNOWN DATA · provider refresh failed</span>`);
    parts.push(`<span>UN Comtrade · ${countryData?.trade?.fetchedAt ? `fetched ${esc(fmtDate(countryData.trade.fetchedAt))}` : "on demand"}</span>`);
    parts.push(`<span>WB WDI/WITS · ${overview?.tariffProvider?.fetchedAt ? `fetched ${esc(fmtDate(overview.tariffProvider.fetchedAt))}` : "loading"}</span>`);
    parts.push(`<span>Comtrade year ${esc(String(year))}</span>`);
    parts.push(`<span>DB writes: 0 (read-only)</span>`);
    return parts.join("");
  }

  function renderStatus(): void {
    statusbar.innerHTML = statusHtml();
  }

  function renderIndicators(): void {
    indicatorField.hidden = mode !== "tariff" && mode !== "bilateral";
    const ind = TARIFF_INDICATORS.find((i) => i.id === indicator);
    if (ind && !ind.available) {
      legend.innerHTML = `<div class="tf-legend-title">${esc(ind.short)}</div><p class="tf-legend-note">Unavailable · no keyless provider connected. No value is estimated.</p>`;
    }
  }

  function renderAllMap(): void {
    renderMapStyles();
    renderRoutes();
    renderLegend();
    renderIndicators();
    renderStatus();
  }

  function panelShell(inner: string, kicker: string, title: string, showClose = true): string {
    return `<div class="tf-panel-head">
      <div><div class="tf-kicker">${esc(kicker)}</div><h3>${title}</h3></div>
      ${showClose ? `<button class="tf-icon-btn" type="button" data-close-panel aria-label="Close panel">×</button>` : ""}
    </div>${inner}`;
  }

  function emptyPanel(): string {
    return `<div class="tf-panel-empty"><b>SELECT A COUNTRY</b><p>Click a country on the map, or search above.</p><p class="tf-muted">Transactions are not invented. Missing tariff or trade observations stay visibly unavailable.</p></div>`;
  }

  function compareArmedHtml(): string {
    return panelShell(
      `<p class="tf-copy">Choose a second country to compare with <b>${esc(countryName(selected || ""))}</b>. Click any country on the map, or type below.</p>
       <div class="tf-search tf-search-panel"><input type="search" data-compare-input placeholder="Search second country…" autocomplete="off" aria-label="Search second country" /><div class="tf-search-results" data-compare-results hidden></div></div>
       <div class="tf-actions"><button class="tf-btn" type="button" data-cancel-compare>CANCEL</button></div>`,
      "BILATERAL ANALYSIS",
      "Compare two countries",
    );
  }

  function compareResultsHtml(q: string): string {
    const query = q.trim().toLowerCase();
    if (!query) return "";
    const matches = Object.values(countriesMeta)
      .filter((c) => c.iso3 !== selected && (c.name.toLowerCase().includes(query) || c.iso3.toLowerCase().includes(query)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 8);
    if (!matches.length) return `<div class="tf-noresult">No matching country</div>`;
    return matches.map((c) => `<button type="button" data-compare-pick="${esc(c.iso3)}"><span>${flagEmoji(c.iso2)} ${esc(shortName(c.name))}</span><i>${esc(c.iso3)}</i></button>`).join("");
  }

  function countryPanelHtml(d: CountryResponse): string {
    const c = d.profile;
    const trade = d.trade;
    const tariff = d.tariff;
    const agreements = d.agreements || agreementsFor(c.iso3);
    const ex = trade?.exports;
    const im = trade?.imports;
    const partnerRow = (p: PartnerFlow, kind: "export" | "import") =>
      `<button class="tf-partner-row" type="button" data-partner="${esc(p.iso3)}" data-partner-kind="${kind}">
        <span><b>${esc(countryName(p.iso3))}</b><i>${esc(p.iso3)} · ${kind === "export" ? "destination" : "origin"}</i></span>
        <span class="tf-num">${fmtUsd(p.value)}</span>
      </button>`;
    return panelShell(
      `
      <div class="tf-identity">
        <span class="tf-flag" aria-hidden="true">${countryFlag(c.iso3)}</span>
        <div>
          <div class="tf-country-name">${esc(shortName(c.name))}</div>
          <div class="tf-country-sub">${esc(c.region || "Region unavailable")} · ${esc(c.iso3)}${c.iso2 ? ` · ${esc(c.iso2)}` : ""} · reporting year ${esc(String(d.year))}</div>
        </div>
      </div>
      ${d._stale ? `<div class="tf-banner warn">PROVIDER REFRESH FAILED · SHOWING LAST-KNOWN VALID DATA. Re-check later.</div>` : ""}
      ${d.tariff === null && !trade ? `<div class="tf-banner warn">No trade or tariff observation is available for this country and year. Nothing is estimated.</div>` : ""}
      ${countryLoading ? `<div class="tf-banner">REFRESHING ${esc(String(year))} OBSERVATIONS…</div>` : ""}

      <div class="tf-section">
        <div class="tf-section-title">TRADE OVERVIEW <span>UN COMTRADE · ${esc(String(d.year))}</span></div>
        <div class="tf-kpis">
          <div><span>EXPORTS</span><b>${fmtUsd(ex?.value)}</b><i>${ex ? "FOB · reported by " + esc(shortName(c.name)) : "Unavailable"}</i></div>
          <div><span>IMPORTS</span><b>${fmtUsd(im?.value)}</b><i>${im ? "CIF · reported by " + esc(shortName(c.name)) : "Unavailable"}</i></div>
          <div><span>TRADE BALANCE</span><b class="${trade?.balance != null ? (trade.balance >= 0 ? "up" : "down") : ""}">${fmtUsd(trade?.balance)}</b><i>${trade?.balance != null ? "Exports minus imports reported by this country" : "Unavailable"}</i></div>
          <div><span>REPORTED PARTNERS</span><b>${ex || im ? `${ex?.partnerCount ?? 0} / ${im?.partnerCount ?? 0}` : "—"}</b><i>Export / import partners in this year</i></div>
        </div>
        ${trade ? `<p class="tf-source">${esc(trade.source)} · fetched ${esc(fmtDate(trade.fetchedAt))} · <a href="${esc(trade.sourceUrl)}" target="_blank" rel="noopener">VIEW SOURCE ↗</a></p>` : `<p class="tf-source">Trade flow unavailable${d.tradeError ? `: ${esc(d.tradeError)}` : ""}. <a href="https://comtradeplus.un.org/" target="_blank" rel="noopener">UN Comtrade ↗</a></p>`}
        ${d.wbGoodsServices && (!trade || ex?.value == null) ? `<p class="tf-source">World Bank WDI all-country fallback: exports of goods &amp; services ${fmtUsd(d.wbGoodsServices.exports?.value)} (${d.wbGoodsServices.exports?.year ?? "—"}), imports ${fmtUsd(d.wbGoodsServices.imports?.value)} (${d.wbGoodsServices.imports?.year ?? "—"}).</p>` : ""}
      </div>

      <div class="tf-section">
        <div class="tf-section-title">TARIFF OVERVIEW <span>COUNTRY-LEVEL MFN AVERAGE</span></div>
        <div class="tf-tariff-main">
          <b>${tariff ? fmtPct(tariff.value) : "Unavailable"}</b>
          <span>${tariff ? `Simple average applied MFN tariff, all products · ${esc(String(tariff.observedYear))}` : "No MFN observation at or before the selected year"}</span>
        </div>
        <div class="tf-tariff-grid">
          <div><span>TRADE-WEIGHTED</span><b>Unavailable</b><i>No connected provider</i></div>
          <div><span>AGRICULTURAL AVG</span><b>Unavailable</b><i>No connected provider</i></div>
          <div><span>NON-AGRICULTURAL AVG</span><b>Unavailable</b><i>No connected provider</i></div>
          <div><span>PREFERENTIAL</span><b>Not assumed</b><i>Origin rules and agreement eligibility must be checked</i></div>
          <div><span>TRADE MEASURES</span><b>See Policy Monitor</b><i>Published notices, not automatic in-force status</i></div>
        </div>
        <p class="tf-source">${esc(tariff?.source || "World Bank WDI / WITS / UNCTAD TRAINS")}${tariff?.fetchedAt ? ` · fetched ${esc(fmtDate(tariff.fetchedAt))}` : ""}. The value is a country-level average and is not a legal rate for any single product.</p>
      </div>

      <div class="tf-section">
        <div class="tf-section-title">TOP EXPORT DESTINATIONS <span>${trade ? "REPORTED BY THIS COUNTRY" : "UNAVAILABLE"}</span></div>
        ${ex && ex.partners.length ? ex.partners.slice(0, 8).map((p) => partnerRow(p, "export")).join("") : `<p class="tf-empty-line">No export partner observations for ${esc(String(year))}.</p>`}
        <div class="tf-section-title tf-mt">TOP IMPORT ORIGINS <span>${trade ? "REPORTED BY THIS COUNTRY" : "UNAVAILABLE"}</span></div>
        ${im && im.partners.length ? im.partners.slice(0, 8).map((p) => partnerRow(p, "import")).join("") : `<p class="tf-empty-line">No import partner observations for ${esc(String(year))}.</p>`}
      </div>

      <div class="tf-section">
        <div class="tf-section-title">TRADE AGREEMENTS <span>${agreements.length} REFERENCE MATCH${agreements.length === 1 ? "" : "ES"}</span></div>
        ${agreements.length ? agreements.map((a) => `<button class="tf-agree-row" type="button" data-open-agreement="${esc(a.id)}"><b>${esc(a.name)}</b><span>In force ${esc(fmtDate(a.effective))} · ${a.participants.length} participants</span></button>`).join("") : `<p class="tf-empty-line">No agreement in the reference list includes this economy. This does not prove that no agreement exists.</p>`}
        <p class="tf-source">Reference list only. Preferential rates are not assumed and depend on product schedules and rules of origin.</p>
      </div>

      <div class="tf-section">
        <div class="tf-section-title">EXPLORE</div>
        <div class="tf-actions">
          <button class="tf-btn primary" type="button" data-tf-action="explore">Explore Trade Connections</button>
          <button class="tf-btn" type="button" data-tf-action="exports">View Export Partners</button>
          <button class="tf-btn" type="button" data-tf-action="imports">View Import Partners</button>
          <button class="tf-btn" type="button" data-tf-action="compare">Compare with Another Country</button>
          <button class="tf-btn" type="button" data-tf-action="tariff">Explore Tariff Structure</button>
          <button class="tf-btn" type="button" data-tf-action="product">Product Tariff Search</button>
          <button class="tf-btn" type="button" data-tf-action="profile" aria-pressed="${panelKind === "country"}">Open Country Profile</button>
        </div>
      </div>

      <div class="tf-section">
        <div class="tf-section-title">LIMITATIONS &amp; SOURCES</div>
        ${(d.limitations || []).map((l) => `<p class="tf-limit">${esc(l)}</p>`).join("")}
        <p class="tf-source">Sources: ${esc((d.sources || []).join(" · "))}</p>
      </div>`,
      "COUNTRY PROFILE",
      `${esc(shortName(c.name))}`,
    );
  }

  function bilateralPanelHtml(d: BilateralResponse): string {
    const flowCard = (f: BilateralResponse["flows"][number]) => `<div class="tf-flow ${f.value === null ? "is-missing" : ""}">
      <div class="tf-flow-head"><span>${esc(f.label)}</span><b>${fmtUsd(f.value)}</b></div>
      <div class="tf-flow-sub">${esc(f.reporterIso)} reports · ${esc(f.basis)} · ${esc(String(f.year))} · ${esc(f.currency)}</div>
    </div>`;
    return panelShell(
      `
      <div class="tf-identity tf-identity-bilateral">
        <span class="tf-flag">${countryFlag(d.a.iso3)}</span>
        <div class="tf-country-name">${esc(shortName(d.a.name))} <em>↔</em> ${esc(shortName(d.b.name))}</div>
        <span class="tf-flag">${countryFlag(d.b.iso3)}</span>
      </div>
      <div class="tf-country-sub">BILATERAL TRADE · ${esc(String(d.year))} · each figure keeps its reporting country</div>
      ${d._stale ? `<div class="tf-banner warn">PROVIDER REFRESH FAILED · SHOWING LAST-KNOWN VALID DATA.</div>` : ""}
      ${bilateralLoading ? `<div class="tf-banner">LOADING BILATERAL DATA…</div>` : ""}
      <div class="tf-section">
        <div class="tf-section-title">FLOWS REPORTED BY EACH SIDE <span>UN COMTRADE · TOTAL GOODS</span></div>
        ${d.flows.map(flowCard).join("")}
        <p class="tf-source">${esc(d.reconciliation)}</p>
      </div>
      <div class="tf-section">
        <div class="tf-section-title">TRADE BALANCE</div>
        <div class="tf-balance"><b class="${d.balanceFromA.value != null ? (d.balanceFromA.value >= 0 ? "up" : "down") : ""}">${fmtUsd(d.balanceFromA.value)}</b><span>${esc(d.balanceFromA.note)}</span></div>
      </div>
      <div class="tf-section">
        <div class="tf-section-title">TARIFF ARRANGEMENTS <span>MFN AVERAGES · NOT BILATERAL RATES</span></div>
        ${d.tariffProfiles.length ? d.tariffProfiles.map((t) => `<div class="tf-tariff-line"><span>${esc(shortName(t.name))} <i>${esc(t.iso3)}</i></span><b>${fmtPct(t.value)}</b><i>simple average applied MFN, all products · ${t.year}</i></div>`).join("") : `<p class="tf-empty-line">No country-level MFN observation at or before ${esc(String(d.year))}.</p>`}
        <p class="tf-source">These are country-level averages. They do not show the bilateral preferential or MFN rate for a specific product. Eligibility depends on the agreement and rules of origin.</p>
      </div>
      <div class="tf-section">
        <div class="tf-section-title">AGREEMENTS LISTING BOTH COUNTRIES <span>${d.agreements.length} MATCH${d.agreements.length === 1 ? "" : "ES"}</span></div>
        ${d.agreements.length ? d.agreements.map((a) => `<button class="tf-agree-row" type="button" data-open-agreement="${esc(a.id)}"><b>${esc(a.name)}</b><span>In force ${esc(fmtDate(a.effective))} · ${a.participants.length} participants</span></button>`).join("") : `<p class="tf-empty-line">No shared agreement appears in the reference list. This does not prove that none exists.</p>`}
      </div>
      <div class="tf-section">
        <div class="tf-section-title">EXPLORE THIS PAIR</div>
        <div class="tf-actions">
          <button class="tf-btn primary" type="button" data-tf-action="product" data-product-importer="${esc(d.a.iso3)}" data-product-origin="${esc(d.b.iso3)}">Product Tariff Search</button>
          <button class="tf-btn" type="button" data-tf-action="impact" data-impact-exporter="${esc(d.a.iso3)}" data-impact-importer="${esc(d.b.iso3)}">Open Tariff Impact Lab</button>
          <button class="tf-btn" type="button" data-tf-action="swap">Swap Countries</button>
          <button class="tf-btn" type="button" data-tf-action="back-network">Back to ${esc(shortName(d.a.name))}</button>
        </div>
      </div>
      <div class="tf-section">
        <div class="tf-section-title">RECONCILIATION &amp; LIMITATIONS</div>
        ${(d.limitations || []).map((l) => `<p class="tf-limit">${esc(l)}</p>`).join("")}
        <p class="tf-source">Sources: ${esc((d.limitations ? ["UN Comtrade public preview API", "World Bank WDI via DBnomics · WITS / UNCTAD TRAINS tariff statistics"] : []).join(" · "))}</p>
      </div>`,
      "BILATERAL ANALYSIS",
      `${esc(shortName(d.a.name))} ↔ ${esc(shortName(d.b.name))}`,
    );
  }

  function renderPanel(): void {
    if (compareArmed && selected) {
      panel.innerHTML = compareArmedHtml();
      return;
    }
    if (panelKind === "bilateral" && bilateralData) {
      panel.innerHTML = bilateralPanelHtml(bilateralData);
      return;
    }
    if (panelKind === "bilateral" && bilateralLoading) {
      panel.innerHTML = panelShell(`<div class="tf-banner">LOADING BILATERAL TRADE FOR ${esc(countryName(selected || ""))}…</div>`, "BILATERAL ANALYSIS", "Loading");
      return;
    }
    if (panelKind === "bilateral" && bilateralError) {
      panel.innerHTML = panelShell(`<div class="tf-banner warn">BILATERAL DATA UNAVAILABLE: ${esc(bilateralError)}</div><div class="tf-actions"><button class="tf-btn" type="button" data-tf-action="back-network">BACK TO COUNTRY</button></div>`, "BILATERAL ANALYSIS", "Unavailable");
      return;
    }
    if (!selected) {
      panel.innerHTML = emptyPanel();
      return;
    }
    if (countryData && countryData.profile && countryData.profile.iso3 === selected) {
      panel.innerHTML = countryPanelHtml(countryData);
      return;
    }
    if (countryLoading) {
      panel.innerHTML = panelShell(`<div class="tf-identity"><span class="tf-flag">${countryFlag(selected)}</span><div><div class="tf-country-name">${esc(countryName(selected))}</div><div class="tf-country-sub">${esc(regionName(selected) || "Region unavailable")} · ${esc(selected)} · ${esc(String(year))}</div></div></div><div class="tf-banner">LOADING TRADE AND TARIFF OBSERVATIONS…</div>`, "COUNTRY PROFILE", esc(shortName(countryName(selected))));
      return;
    }
    if (countryError) {
      panel.innerHTML = panelShell(`<div class="tf-banner warn">COUNTRY DATA UNAVAILABLE: ${esc(countryError)}</div><p class="tf-copy">The provider did not answer. No trade value or tariff rate is invented. Try again later or check another country.</p><div class="tf-actions"><button class="tf-btn" type="button" data-tf-action="retry">RETRY</button></div>`, "COUNTRY PROFILE", esc(shortName(countryName(selected))));
      return;
    }
    panel.innerHTML = panelShell(`<div class="tf-banner">Loading…</div>`, "COUNTRY PROFILE", esc(shortName(countryName(selected))));
  }

  async function loadOverview(forYear: number): Promise<void> {
    try {
      const data = await cachedApi<Overview>(`overview:${forYear}`, { view: "overview", year: forYear });
      if (disposed) return;
      overview = data;
      lastStale = Boolean((data as { _stale?: boolean })._stale);
    } catch {
      try {
        const ref = await fetch("/data/tariff-reference.json").then((r) => r.json());
        if (disposed) return;
        overview = {
          status: "stale",
          year: forYear,
          fetchedAt: ref.retrievedAt,
          tariffs: (ref.tariffsByYear && ref.tariffsByYear[String(forYear)]) || {},
          latestTariffs: ref.latestByIso3 || {},
          tariffProvider: {
            indicatorName: ref.indicator,
            unit: ref.unit || "%",
            source: ref.source,
            fetchedAt: ref.retrievedAt,
            providerUpdated: ref.providerUpdated,
            year: forYear,
            stale: true,
          },
          countries: countriesMeta,
        };
        lastStale = true;
      } catch {
        overview = { status: "unavailable", year: forYear, tariffs: {}, latestTariffs: {}, tariffProvider: { stale: true, source: "World Bank WDI / WITS / UNCTAD TRAINS" } };
        lastStale = true;
      }
    }
    if (disposed) return;
    renderAllMap();
    if (selected && panelKind === "country") renderPanel();
  }

  async function loadCountry(iso3: string): Promise<void> {
    await loadOverview(year);
    if (disposed) return;
    if (selected !== iso3) return;
    countryLoading = true;
    countryError = "";
    renderPanel();
    try {
      const data = await cachedApi<CountryResponse>(`country:${iso3}:${year}`, { view: "country", iso: iso3, year });
      if (disposed || selected !== iso3) return;
      countryData = data;
      if (data._stale) lastStale = true;
    } catch (err) {
      if (disposed || selected !== iso3) return;
      countryError = String((err as Error)?.message || err);
      countryData = null;
    } finally {
      if (selected === iso3) {
        countryLoading = false;
        refreshPartnerFilter();
        renderPanel();
        renderAllMap();
      }
    }
  }

  async function loadBilateral(a: string, b: string): Promise<void> {
    await loadOverview(year);
    if (disposed) return;
    bilateralLoading = true;
    bilateralError = "";
    bilateralData = null;
    panelKind = "bilateral";
    compareArmed = false;
    compareTarget = b;
    renderPanel();
    renderAllMap();
    try {
      const data = await cachedApi<BilateralResponse>(`bilateral:${a}:${b}:${year}`, { view: "bilateral", a, b, year });
      if (disposed || selected !== a || compareTarget !== b) return;
      bilateralData = data;
      if (data._stale) lastStale = true;
    } catch (err) {
      if (disposed || selected !== a || compareTarget !== b) return;
      bilateralError = String((err as Error)?.message || err);
      bilateralData = null;
    } finally {
      if (selected === a && compareTarget === b) {
        bilateralLoading = false;
        refreshPartnerFilter();
        renderPanel();
        renderAllMap();
      }
    }
  }

  function openBilateral(a: string, b: string): void {
    selected = a;
    compareTarget = b;
    panelKind = "bilateral";
    compareArmed = false;
    if (mode !== "bilateral" && mode !== "network") mode = "network";
    syncModeButtons();
    void loadBilateral(a, b);
  }

  function syncModeButtons(): void {
    $$<HTMLButtonElement>("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    renderAllMap();
  }

  function selectCountry(iso3: string, opts: { focus?: boolean } = {}): void {
    if (!iso3) return;
    if (compareArmed && selected && iso3 !== selected) {
      openBilateral(selected, iso3);
      return;
    }
    if (mode === "bilateral" && selected && iso3 !== selected) {
      openBilateral(selected, iso3);
      return;
    }
    selected = iso3;
    compareArmed = false;
    compareTarget = null;
    bilateralData = null;
    bilateralError = "";
    panelKind = "country";
    countryData = null;
    countryError = "";
    refreshPartnerFilter();
    if (opts.focus) focusIso(iso3);
    if (window.innerWidth <= 820) showSheet();
    renderPanel();
    renderAllMap();
    void loadCountry(iso3);
  }

  function showSheet(): void {
    panel.classList.add("is-open");
    if (sheetClose) sheetClose.hidden = false;
    if (sheetScrim) sheetScrim.hidden = false;
  }

  function hideSheet(): void {
    panel.classList.remove("is-open");
    if (sheetClose) sheetClose.hidden = true;
    if (sheetScrim) sheetScrim.hidden = true;
  }

  function modeChange(next: TariffMode): void {
    mode = next;
    compareArmed = false;
    if (mode !== "bilateral") {
      panelKind = "country";
      compareTarget = null;
      bilateralData = null;
      if (selected) void loadCountry(selected);
    } else if (selected && compareTarget) {
      void loadBilateral(selected, compareTarget);
    } else if (selected) {
      compareArmed = true;
      panelKind = "compare";
      renderPanel();
      if (window.innerWidth <= 820) showSheet();
    }
    refreshPartnerFilter();
    syncModeButtons();
  }

  function populateFilters(): void {
    const regions = Array.from(new Set(Object.values(countriesMeta).map((c) => c.region).filter(Boolean))).sort();
    filterRegion.innerHTML = `<option value="">All regions</option>${regions.map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join("")}`;
    refreshPartnerFilter();
  }

  function refreshPartnerFilter(): void {
    const { exports, imports } = currentPartners();
    const all = new Map<string, string>();
    for (const p of [...exports, ...imports]) all.set(p.iso3, p.name);
    const current = partnerFilter;
    filterPartner.innerHTML = `<option value="">All partners</option>${Array.from(all.entries())
      .sort((a, b) => shortName(a[1]).localeCompare(shortName(b[1])))
      .map(([iso, name]) => `<option value="${esc(iso)}">${esc(shortName(name))}</option>`)
      .join("")}`;
    filterPartner.value = all.has(current) ? current : "";
    filterPartner.disabled = all.size === 0;
    if (!all.has(current)) partnerFilter = "";
  }

  function setDrawer(kind: DrawerKind): void {
    drawerKind = kind;
    if (!kind) {
      drawer.hidden = true;
      return;
    }
    hideSheet();
    drawer.hidden = false;
    renderDrawer();
  }

  function closeDrawer(): void {
    drawerKind = null;
    drawer.hidden = true;
  }

  function countryOptions(selectedIso: string | null): string {
    return Object.values(countriesMeta)
      .sort((a, b) => shortName(a.name).localeCompare(shortName(b.name)))
      .map((c) => `<option value="${esc(c.iso3)}"${c.iso3 === selectedIso ? " selected" : ""}>${esc(shortName(c.name))} (${esc(c.iso3)})</option>`)
      .join("");
  }

  function openProductDrawer(preset?: { importer?: string; origin?: string; hs?: string }): void {
    drawerKind = "product";
    hideSheet();
    drawer.hidden = false;
    const importer = preset?.importer || selected || "IND";
    const origin = preset?.origin || (importer === "IND" ? "USA" : "IND");
    const hs = preset?.hs || productResult?.hs || "";
    if (preset?.hs && productResult && productResult.hs !== preset.hs) productResult = null;
    const productYear = year >= 2022 ? year : 2022;
    drawerTitle.textContent = "PRODUCT / HS TARIFF EXPLORER";
    drawerBody.innerHTML = `
      <p class="tf-copy">Search by product name or HS code for a country pair. Product trade flows come from UN Comtrade. The connected tariff value is the importer's country-level MFN average — not the legal product rate. Product-specific tariff lines are shown as unavailable, never invented.</p>
      <form class="tf-form" data-product-form>
        <label class="tf-field"><span>IMPORTING COUNTRY</span><select name="importer" data-prod-importer>${countryOptions(importer)}</select></label>
        <label class="tf-field"><span>COUNTRY OF ORIGIN</span><select name="origin" data-prod-origin>${countryOptions(origin)}</select></label>
        <label class="tf-field"><span>YEAR</span><select name="year">${TARIFF_YEARS.map((y) => `<option value="${y}"${y === productYear ? " selected" : ""}>${y}</option>`).join("")}</select></label>
        <label class="tf-field tf-field-wide"><span>PRODUCT NAME OR HS CODE</span><input name="product" data-prod-product list="tf-hs-list" placeholder="Smartphones, rice, steel, 851713…" value="${esc(hs)}" autocomplete="off" /></label>
        <datalist id="tf-hs-list">${HS_PRODUCTS.map((p) => `<option value="${esc(p.hs)}">${esc(p.name)} — ${esc(p.category)}</option>`).join("")}</datalist>
        <div class="tf-actions tf-field-wide"><button class="tf-btn primary" type="submit">SEARCH PRODUCT TARIFF</button><button class="tf-btn" type="button" data-product-example="851713">SMARTPHONES</button><button class="tf-btn" type="button" data-product-example="100630">RICE</button><button class="tf-btn" type="button" data-product-example="270900">CRUDE OIL</button><button class="tf-btn" type="button" data-product-example="720851">STEEL</button><button class="tf-btn" type="button" data-product-example="870323">AUTOMOBILES</button></div>
      </form>
      <div class="tf-product-results" data-product-results>${productResult ? productResultHtml(productResult) : productError ? `<div class="tf-banner warn">${esc(productError)}</div>` : `<div class="tf-hint">Pick an importing country, an origin country and a product or HS code. Product suggestions: ${HS_PRODUCTS.slice(0, 8).map((p) => `${esc(p.name)} (${esc(p.hs)})`).join(", ")}.</div>`}</div>`;
  }

  function productResultHtml(d: ProductResponse): string {
    const product = productByHs(d.hs);
    const mfn = d.tariff.mfnSimpleAverage;
    return `
      ${d._stale ? `<div class="tf-banner warn">PROVIDER REFRESH FAILED · SHOWING LAST-KNOWN VALID DATA.</div>` : ""}
      <div class="tf-result-head">
        <div><div class="tf-kicker">HS ${esc(d.hs)} · ${esc(product?.category || "PRODUCT")}</div><h4>${esc(product?.name || `HS ${d.hs}`)}</h4><p>${esc(product?.description || "Description not in the local label list. Verify the HS description in the official nomenclature.")}</p></div>
        <span class="tf-result-flag">${flagEmoji(d.importer.iso2)} → ${flagEmoji(d.origin.iso2)}</span>
      </div>
      <dl class="tf-dl">
        <div><dt>Importing country</dt><dd>${esc(shortName(d.importer.name))} (${esc(d.importer.iso3)})</dd></div>
        <div><dt>Country of origin</dt><dd>${esc(shortName(d.origin.name))} (${esc(d.origin.iso3)})</dd></div>
        <div><dt>HS classification</dt><dd>HS ${esc(d.hs)} · classification ${esc(d.trade.classification || "H6")} · national extensions beyond HS-6 are not treated as interchangeable</dd></div>
        <div><dt>Reporting period</dt><dd>${esc(String(d.year))}</dd></div>
        <div><dt>Reported product imports</dt><dd>${d.trade.status === "connected" && d.trade.value !== undefined ? `<b>${fmtUsd(d.trade.value)}</b> · ${esc(d.trade.basis || "")} · ${esc(d.trade.source || "")}` : `Unavailable${d.trade.message ? ` — ${esc(d.trade.message)}` : ""}`}</dd></div>
        <div><dt>Applied MFN tariff (country average)</dt><dd>${mfn.status === "unavailable" || mfn.value === undefined ? `Unavailable — ${esc(mfn.message || "")}` : `<b>${fmtPct(mfn.value)}</b> · ${esc(String(mfn.year))} · ${esc(mfn.scope || "")}`}</dd></div>
        <div><dt>Product-specific MFN rate</dt><dd>Unavailable — ${esc(d.tariff.productSpecific.message)}</dd></div>
        <div><dt>Preferential tariff</dt><dd>${esc(d.tariff.preferential.message)}</dd></div>
        <div><dt>Additional duties / remedies</dt><dd>${esc(d.tariff.additionalDuties.message)}</dd></div>
        <div><dt>Specific / compound duties</dt><dd>${esc(d.tariff.dutyFormat)}</dd></div>
        <div><dt>Duty format distinction</dt><dd>Ad valorem = percentage of customs value. Specific = fixed amount per unit. Compound = both. This result only reports an ad valorem country average.</dd></div>
        <div><dt>Agreement matches listing both countries</dt><dd>${d.agreements.length ? d.agreements.map((a) => esc(a.name)).join("; ") : "None in the reference list — this does not prove no agreement exists."}</dd></div>
        <div><dt>Source</dt><dd>UN Comtrade public preview API; World Bank WDI via DBnomics · WITS / UNCTAD TRAINS tariff statistics${mfn.source ? ` · ${esc(mfn.source)}` : ""}</dd></div>
        <div><dt>Official tariff schedule starting points</dt><dd><a href="https://ttd.wto.org/" target="_blank" rel="noopener">WTO Tariff &amp; Trade Data ↗</a> · <a href="https://wits.worldbank.org/" target="_blank" rel="noopener">World Bank WITS ↗</a> · <a href="https://comtradeplus.un.org/" target="_blank" rel="noopener">UN Comtrade ↗</a></dd></div>
      </dl>
      <div class="tf-banner warn">PRODUCT-SPECIFIC RATE NOT CONNECTED · This result does not give the legal tariff line rate. Verify the importing country's official schedule, effective date, origin rules and any anti-dumping, countervailing, safeguard or additional duties before relying on it.</div>
      ${(d.limitations || []).map((l) => `<p class="tf-limit">${esc(l)}</p>`).join("")}`;
  }

  function openImpactDrawer(preset?: { exporter?: string; importer?: string }): void {
    drawerKind = "impact";
    hideSheet();
    drawer.hidden = false;
    const exporter = preset?.exporter || selected || "IND";
    const importer = preset?.importer || (exporter === "IND" ? "USA" : "IND");
    const latestTariff = overview?.latestTariffs?.[importer];
    const defaultExisting = latestTariff ? latestTariff.value : "";
    impactBaselineSource = latestTariff ? `Prefilled from World Bank WDI / WITS simple average applied MFN tariff (${latestTariff.year}) for ${shortName(countryName(importer))}. You can replace it with a verified rate.` : "No provider baseline available. Enter the existing rate from the official tariff schedule.";
    drawerTitle.textContent = "TARIFF IMPACT LAB";
    drawerBody.innerHTML = `
      <p class="tf-copy">Simple ad valorem scenario: <b>customs duty = customs value × tariff rate</b>. The output is a scenario, not an official forecast, and it does not predict prices, demand, jobs or GDP.</p>
      <form class="tf-form" data-impact-form>
        <label class="tf-field"><span>EXPORTING COUNTRY</span><select name="exporter">${countryOptions(exporter)}</select></label>
        <label class="tf-field"><span>IMPORTING COUNTRY</span><select name="importer" data-impact-importer>${countryOptions(importer)}</select></label>
        <label class="tf-field"><span>PRODUCT / HS CODE</span><input name="hs" list="tf-hs-list-impact" placeholder="851713" value="851713" autocomplete="off" /><datalist id="tf-hs-list-impact">${HS_PRODUCTS.map((p) => `<option value="${esc(p.hs)}">${esc(p.name)}</option>`).join("")}</datalist></label>
        <label class="tf-field"><span>CUSTOMS VALUE (same currency)</span><input name="value" type="number" min="0" step="any" value="100000" required /></label>
        <label class="tf-field"><span>EXISTING TARIFF RATE (%)</span><input name="existing" type="number" min="0" step="any" value="${esc(String(defaultExisting))}" required /></label>
        <label class="tf-field"><span>HYPOTHETICAL NEW RATE (%)</span><input name="hypothetical" type="number" min="0" step="any" value="${esc(String(defaultExisting !== "" ? (Number(defaultExisting) + 5).toFixed(2) : "10"))}" required /></label>
        <label class="tf-field"><span>OTHER LANDED COSTS (optional: freight, insurance, fees)</span><input name="other" type="number" min="0" step="any" placeholder="Leave blank to skip landed cost" /></label>
        <div class="tf-actions tf-field-wide"><button class="tf-btn primary" type="submit">CALCULATE SCENARIO</button></div>
      </form>
      <p class="tf-source" data-impact-baseline>${esc(impactBaselineSource)}</p>
      <div class="tf-impact-results" data-impact-results>${impactResult ? impactResultHtml(impactResult, impactError) : impactError ? `<div class="tf-banner warn">${esc(impactError)}</div>` : ""}</div>`;
  }

  function impactResultHtml(r: ReturnType<typeof dutyScenario>, err = ""): string {
    if (!r) return `<div class="tf-banner warn">${esc(err || "Enter valid non-negative numbers.")}</div>`;
    return `
      <div class="tf-impact-grid">
        <div><span>EXISTING DUTY</span><b>${fmtMoney(r.existingDuty)}</b><i>${r.existingRate.toFixed(2)}% of ${fmtMoney(r.customsValue)}</i></div>
        <div><span>HYPOTHETICAL DUTY</span><b>${fmtMoney(r.hypotheticalDuty)}</b><i>${r.hypotheticalRate.toFixed(2)}% of ${fmtMoney(r.customsValue)}</i></div>
        <div><span>ABSOLUTE DIFFERENCE</span><b class="${r.dutyDifference >= 0 ? "down" : "up"}">${fmtMoney(r.dutyDifference)}</b><i>Hypothetical minus existing duty</i></div>
        <div><span>CHANGE IN DUTY</span><b>${r.dutyChangePct === null ? "Not defined (existing duty = 0)" : `${r.dutyChangePct >= 0 ? "+" : ""}${r.dutyChangePct.toFixed(2)}%`}</b><i>Percentage change from existing duty</i></div>
        <div><span>LANDED COST — EXISTING</span><b>${r.deliveredCostExisting === null ? "Not calculated" : fmtMoney(r.deliveredCostExisting)}</b><i>${r.deliveredCostExisting === null ? "Enter other landed costs to calculate" : "Customs value + existing duty + other costs"}</i></div>
        <div><span>LANDED COST — HYPOTHETICAL</span><b>${r.deliveredCostHypothetical === null ? "Not calculated" : fmtMoney(r.deliveredCostHypothetical)}</b><i>${r.deliveredCostDifference === null ? "Enter other landed costs to calculate" : `Change: ${fmtMoney(r.deliveredCostDifference)}`}</i></div>
      </div>
      <div class="tf-banner warn">SCENARIO ONLY · Not an official forecast or verified economic outcome. No claim is made about consumer prices, demand, employment or GDP. Customs valuation basis and currency must match your own declaration.</div>`;
  }

  function fmtMoney(n: number): string {
    return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function agreementsHtml(): string {
    return `
      <p class="tf-copy">Reference list of trade agreements with entry-into-force information and official or authoritative source links. Agreement participation does not mean that a preferential rate applies to a product. Check the national tariff schedule and rules of origin.</p>
      ${TRADE_AGREEMENTS.map((a) => `<details class="tf-agreement" data-agreement="${esc(a.id)}"${a.id === "rcep" ? " open" : ""}>
        <summary><span>${esc(a.name)}</span><i>${esc(fmtDate(a.effective))}</i></summary>
        <div class="tf-agreement-body">
          <p><b>Participants (${a.participants.length}):</b> ${esc(a.participants.map((p) => shortName(countryName(p))).join(", "))}</p>
          <p><b>Effective date:</b> ${esc(fmtDate(a.effective))} — ${esc(a.note)}</p>
          <p><b>Coverage:</b> ${esc(a.coverage)}</p>
          <p><a href="${esc(a.sourceUrl)}" target="_blank" rel="noopener">OFFICIAL SOURCE ↗</a></p>
        </div>
      </details>`).join("")}`;
  }

  function sourcesHtml(): string {
    return `
      <div class="tf-section-title">CONNECTED SOURCES</div>
      ${TARIFF_SOURCES.map((s) => `<div class="tf-source-row"><b>${esc(s.name)}</b><span>${esc(s.use)}</span><a href="${esc(s.url)}" target="_blank" rel="noopener">OPEN ↗</a></div>`).join("")}
      <div class="tf-section-title tf-mt">DATA ARCHITECTURE</div>
      <p class="tf-copy">Map selections use read-only GET endpoints. They never start a sync job and never write to D1. Observations are cached per country, pair and year. Historical values keep their own reporting year; a missing year is not filled with a newer value.</p>
      <ul class="tf-list">${["Countries: ISO-3, ISO-2, name, region, geographic label", "Trade observations: reporter, partner, direction, HS code, year, value, currency, source", "Tariff observations: importing country, HS code (where available), measure type, rate, year, regime, source", "Trade agreements: id, name, participants, effective date, coverage, source URL", "Policy measures: country, measure type, announcement date, effective date, status, source URL"].map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <div class="tf-section-title tf-mt">KNOWN LIMITATIONS</div>
      ${TARIFF_LIMITATIONS.map((l) => `<p class="tf-limit">${esc(l)}</p>`).join("")}`;
  }

  function policyHtml(): string {
    if (policyError && !policyData) return `<div class="tf-banner warn">POLICY FEED UNAVAILABLE: ${esc(policyError)}</div><p class="tf-copy">No policy entries are invented. Check the <a href="https://www.federalregister.gov/" target="_blank" rel="noopener">US Federal Register ↗</a> or <a href="https://www.wto.org/" target="_blank" rel="noopener">WTO ↗</a> directly.</p>`;
    if (!policyData) return `<div class="tf-banner">LOADING VERIFIED POLICY NOTICES…</div>`;
    return `
      ${policyData._stale ? `<div class="tf-banner warn">PROVIDER REFRESH FAILED · SHOWING LAST-KNOWN VALID POLICY LIST.</div>` : ""}
      <p class="tf-copy">${esc(policyData.note || "")}</p>
      <p class="tf-source">Source: ${esc(policyData.source || "")} · fetched ${esc(fmtDate(policyData.fetchedAt))} · ${policyData.items.length} notices · ${esc(policyData.coverage || "")}</p>
      ${policyError ? `<div class="tf-banner warn">${esc(policyError)}</div>` : ""}
      <div class="tf-policy-list">${policyData.items.map((p) => `<article class="tf-policy">
        <div class="tf-policy-top"><span class="tf-policy-type">${esc(p.measureType)}</span><span class="tf-policy-status">${esc(p.status)}</span></div>
        <h4>${esc(p.title)}</h4>
        <dl class="tf-dl compact">
          <div><dt>Affected country</dt><dd>${esc(p.affectedCountry)} (feed does not parse it; verify in notice)</dd></div>
          <div><dt>Trading partner</dt><dd>${esc(p.tradingPartner)}</dd></div>
          <div><dt>Product / HS code</dt><dd>${esc(p.productHs)}</dd></div>
          <div><dt>Previous measure</dt><dd>${esc(p.previousMeasure)}</dd></div>
          <div><dt>New / announced measure</dt><dd>${esc(p.newMeasure)}</dd></div>
          <div><dt>Announcement / publication date</dt><dd>${esc(fmtDate(p.announcementDate))}</dd></div>
          <div><dt>Effective date</dt><dd>${esc(p.effectiveDate)}</dd></div>
          <div><dt>Policy status</dt><dd>${esc(p.status)}</dd></div>
          <div><dt>Official source</dt><dd>${p.sourceUrl ? `<a href="${esc(p.sourceUrl)}" target="_blank" rel="noopener">${esc(p.officialSource)} ↗</a>` : esc(p.officialSource)}</dd></div>
          <div><dt>Last verification</dt><dd>${esc(fmtDate(p.lastVerified))}</dd></div>
        </dl>
      </article>`).join("")}</div>`;
  }

  function renderDrawer(): void {
    if (!drawerKind) return;
    if (drawerKind === "product") {
      if (!drawerBody.querySelector("[data-product-form]")) openProductDrawer({ hs: productResult?.hs });
      else if (productResult) drawerBody.querySelector<HTMLElement>("[data-product-results]")!.innerHTML = productResultHtml(productResult);
      return;
    }
    if (drawerKind === "impact") {
      if (!drawerBody.querySelector("[data-impact-form]")) openImpactDrawer();
      else if (impactResult || impactError) drawerBody.querySelector<HTMLElement>("[data-impact-results]")!.innerHTML = impactResultHtml(impactResult, impactError);
      return;
    }
    if (drawerKind === "agreements") {
      drawerTitle.textContent = "TRADE AGREEMENTS";
      drawerBody.innerHTML = agreementsHtml();
      return;
    }
    if (drawerKind === "sources") {
      drawerTitle.textContent = "SOURCES, DATA MODEL & LIMITATIONS";
      drawerBody.innerHTML = sourcesHtml();
      return;
    }
    if (drawerKind === "policy") {
      drawerTitle.textContent = "TRADE POLICY MONITOR";
      drawerBody.innerHTML = policyHtml();
      if (!policyData) {
        void (async () => {
          try {
            const data = await cachedApi<PolicyResponse>("policy", { view: "policy" });
            if (disposed || drawerKind !== "policy") return;
            policyData = data;
            policyError = "";
          } catch (err) {
            if (disposed || drawerKind !== "policy") return;
            policyError = String((err as Error)?.message || err);
          }
          if (drawerKind === "policy") drawerBody.innerHTML = policyHtml();
        })();
      } else if (policyError) {
        policyError = "";
        void (async () => {
          try {
            const data = await apiGet<PolicyResponse>({ view: "policy", refresh: 1 });
            if (disposed || drawerKind !== "policy") return;
            policyData = data;
            writeCache("policy", data);
          } catch (err) {
            policyError = String((err as Error)?.message || err);
          }
          if (drawerKind === "policy") drawerBody.innerHTML = policyHtml();
        })();
      }
    }
  }

  function searchEntries(query: string): { kind: "country" | "product" | "agreement" | "policy"; id: string; label: string; sub: string }[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: { kind: "country" | "product" | "agreement" | "policy"; id: string; label: string; sub: string }[] = [];
    for (const c of Object.values(countriesMeta)) {
      if (c.name.toLowerCase().includes(q) || c.iso3.toLowerCase().includes(q) || (c.iso2 || "").toLowerCase() === q) {
        out.push({ kind: "country", id: c.iso3, label: `${flagEmoji(c.iso2)} ${shortName(c.name)}`, sub: `Country · ${c.iso3} · ${c.region}` });
      }
      if (out.length >= 6) break;
    }
    for (const p of searchProducts(q).slice(0, 5)) out.push({ kind: "product", id: p.hs, label: `${p.name} · HS ${p.hs}`, sub: `Product · ${p.category}` });
    for (const a of TRADE_AGREEMENTS) {
      if (a.name.toLowerCase().includes(q) || a.id.includes(q)) out.push({ kind: "agreement", id: a.id, label: a.name, sub: `Agreement · in force ${fmtDate(a.effective)}` });
    }
    if (policyData) {
      for (const p of policyData.items) {
        if (p.title.toLowerCase().includes(q) || p.measureType.toLowerCase().includes(q)) out.push({ kind: "policy", id: p.id, label: p.title, sub: `Policy notice · ${p.measureType}` });
      }
    }
    return out.slice(0, 14);
  }

  function renderSearchResults(): void {
    const q = searchInput.value;
    if (!q.trim()) {
      searchResults.hidden = true;
      searchResults.innerHTML = "";
      return;
    }
    const entries = searchEntries(q);
    searchResults.hidden = false;
    searchResults.innerHTML = entries.length
      ? entries.map((e) => `<button type="button" data-search-kind="${e.kind}" data-search-id="${esc(e.id)}"><span>${esc(e.label)}</span><i>${esc(e.sub)}</i></button>`).join("")
      : `<div class="tf-noresult">No match. Try a country, product, HS code or agreement.</div>`;
  }

  function executeSearch(kind: string, id: string): void {
    searchResults.hidden = true;
    searchInput.value = "";
    if (kind === "country") {
      selectCountry(id, { focus: true });
    } else if (kind === "product") {
      openProductDrawer({ importer: selected || "IND", hs: id });
    } else if (kind === "agreement") {
      setDrawer("agreements");
      const el = drawerBody.querySelector<HTMLElement>(`[data-agreement="${id}"]`);
      if (el) {
        el.setAttribute("open", "");
        el.scrollIntoView({ block: "nearest" });
      }
    } else if (kind === "policy") {
      setDrawer("policy");
    }
  }

  function openAgreementById(id: string): void {
    setDrawer("agreements");
    const el = drawerBody.querySelector<HTMLElement>(`[data-agreement="${id}"]`);
    if (el) {
      el.setAttribute("open", "");
      el.scrollIntoView({ block: "nearest" });
    }
  }

  /* ---------------- events ---------------- */

  const onPanelClick = (ev: Event) => {
    const target = ev.target as HTMLElement;
    const close = target.closest("[data-close-panel]");
    if (close) {
      selected = null;
      compareTarget = null;
      compareArmed = false;
      countryData = null;
      bilateralData = null;
      panelKind = "country";
      hideSheet();
      renderPanel();
      renderAllMap();
      return;
    }
    const comparePick = target.closest<HTMLElement>("[data-compare-pick]");
    if (comparePick && selected) {
      openBilateral(selected, comparePick.dataset.comparePick || "");
      return;
    }
    const cancel = target.closest("[data-cancel-compare]");
    if (cancel) {
      compareArmed = false;
      panelKind = "country";
      renderPanel();
      return;
    }
    const partner = target.closest<HTMLElement>("[data-partner]");
    if (partner && selected) {
      openBilateral(selected, partner.dataset.partner || "");
      return;
    }
    const agreement = target.closest<HTMLElement>("[data-open-agreement]");
    if (agreement) {
      openAgreementById(agreement.dataset.openAgreement || "");
      return;
    }
    const actionBtn = target.closest<HTMLElement>("[data-tf-action]");
    if (actionBtn && selected) {
      const action = actionBtn.dataset.tfAction;
      if (action === "explore") {
        mode = "network";
        compareTarget = null;
        panelKind = "country";
        refreshPartnerFilter();
        syncModeButtons();
        renderPanel();
      } else if (action === "exports") {
        mode = "exports";
        panelKind = "country";
        refreshPartnerFilter();
        syncModeButtons();
        renderPanel();
      } else if (action === "imports") {
        mode = "imports";
        panelKind = "country";
        refreshPartnerFilter();
        syncModeButtons();
        renderPanel();
      } else if (action === "compare") {
        compareArmed = true;
        panelKind = "compare";
        mode = "bilateral";
        refreshPartnerFilter();
        syncModeButtons();
        renderPanel();
      } else if (action === "tariff") {
        mode = "tariff";
        indicator = "mfn_simple_average";
        indicatorSelect.value = indicator;
        syncModeButtons();
        const targetYear = countryData?.tariff?.observedYear;
        if (targetYear && TARIFF_YEARS.includes(targetYear) && targetYear !== year) {
          year = targetYear;
          yearSelect.value = String(year);
          void loadOverview(year).then(() => {
            syncModeButtons();
          });
        }
      } else if (action === "product") {
        openProductDrawer({ importer: actionBtn.dataset.productImporter || selected, origin: actionBtn.dataset.productOrigin, hs: productResult?.hs });
      } else if (action === "impact") {
        openImpactDrawer({ exporter: actionBtn.dataset.impactExporter || selected, importer: actionBtn.dataset.impactImporter });
      } else if (action === "swap" && bilateralData) {
        openBilateral(bilateralData.b.iso3, bilateralData.a.iso3);
      } else if (action === "back-network") {
        panelKind = "country";
        compareTarget = null;
        bilateralData = null;
        mode = "network";
        countryError = "";
        if (!countryData || countryData.profile?.iso3 !== selected) countryData = null;
        refreshPartnerFilter();
        syncModeButtons();
        renderPanel();
        if (selected && !countryData) void loadCountry(selected);
      } else if (action === "profile") {
        panelKind = "country";
        renderPanel();
        panel.scrollTo({ top: 0, behavior: "smooth" });
      } else if (action === "retry") {
        void loadCountry(selected);
      }
    }
  };

  const onPanelInput = (ev: Event) => {
    const input = ev.target as HTMLInputElement;
    if (input.matches("[data-compare-input]")) {
      const results = panel.querySelector<HTMLElement>("[data-compare-results]");
      if (!results) return;
      const html = compareResultsHtml(input.value);
      results.hidden = !html;
      results.innerHTML = html;
    }
  };

  const onPanelKey = (ev: KeyboardEvent) => {
    const input = ev.target as HTMLInputElement;
    if (input.matches("[data-compare-input]") && ev.key === "Enter") {
      const first = panel.querySelector<HTMLElement>("[data-compare-pick]");
      if (first && selected) openBilateral(selected, first.dataset.comparePick || "");
    }
  };

  panel.addEventListener("click", onPanelClick);
  panel.addEventListener("input", onPanelInput);
  panel.addEventListener("keydown", onPanelKey);

  const onDocumentClick = (ev: MouseEvent) => {
    const t = ev.target as HTMLElement;
    if (!t.closest(".tf-search")) {
      searchResults.hidden = true;
      const cr = panel.querySelector<HTMLElement>("[data-compare-results]");
      if (cr) cr.hidden = true;
    }
  };
  document.addEventListener("click", onDocumentClick);

  const onSearchInput = () => renderSearchResults();
  searchInput.addEventListener("input", onSearchInput);
  searchInput.addEventListener("focus", onSearchInput);
  searchResults.addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>("[data-search-kind]");
    if (btn) executeSearch(btn.dataset.searchKind || "", btn.dataset.searchId || "");
  });

  $$<HTMLButtonElement>("[data-mode]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const next = btn.dataset.mode as TariffMode;
      if (next && next !== mode) modeChange(next);
    }),
  );

  yearSelect.addEventListener("change", () => {
    year = Number(yearSelect.value) || TARIFF_DEFAULT_YEAR;
    void (async () => {
      await loadOverview(year);
      if (selected) {
        if (panelKind === "bilateral" && compareTarget) await loadBilateral(selected, compareTarget);
        else await loadCountry(selected);
      }
      refreshPartnerFilter();
      renderAllMap();
    })();
  });

  indicatorSelect.addEventListener("change", () => {
    indicator = indicatorSelect.value;
    renderAllMap();
  });

  filterToggle.addEventListener("click", () => {
    const next = filters.hidden;
    filters.hidden = !next;
    filterToggle.setAttribute("aria-expanded", String(next));
  });

  filterRegion.addEventListener("change", () => {
    regionFilter = filterRegion.value;
    renderAllMap();
  });
  filterPartner.addEventListener("change", () => {
    partnerFilter = filterPartner.value;
    renderAllMap();
  });
  filterMin.addEventListener("change", () => {
    minValue = Number(filterMin.value) || 0;
    renderAllMap();
  });
  labelsToggle.addEventListener("change", () => {
    showLabels = labelsToggle.checked;
    renderRoutes();
  });

  $$<HTMLButtonElement>("[data-reset-view]").forEach((b) =>
    b.addEventListener("click", () => {
      resetMap();
    }),
  );
  $<HTMLButtonElement>("[data-zoom-in]")?.addEventListener("click", () => zoomAt(1.5));
  $<HTMLButtonElement>("[data-zoom-out]")?.addEventListener("click", () => zoomAt(1 / 1.5));

  sheetClose?.addEventListener("click", hideSheet);
  sheetScrim?.addEventListener("click", hideSheet);

  $$<HTMLButtonElement>("[data-open-drawer]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const kind = btn.dataset.openDrawer as DrawerKind;
      if (kind === "product") openProductDrawer();
      else if (kind === "impact") openImpactDrawer();
      else setDrawer(kind);
    }),
  );

  $<HTMLButtonElement>("[data-close-drawer]")?.addEventListener("click", closeDrawer);

  drawer.addEventListener("click", (ev) => {
    const t = ev.target as HTMLElement;
    if (t.closest("[data-product-example]")) {
      const hs = t.closest<HTMLElement>("[data-product-example]")?.dataset.productExample || "";
      const input = drawerBody.querySelector<HTMLInputElement>("[data-prod-product]");
      if (input) input.value = hs;
      const form = drawerBody.querySelector<HTMLFormElement>("[data-product-form]");
      form?.requestSubmit();
      return;
    }
  });

  drawer.addEventListener("submit", (ev) => {
    const form = ev.target as HTMLFormElement;
    if (form.matches("[data-product-form]")) {
      ev.preventDefault();
      const fd = new FormData(form);
      const importer = String(fd.get("importer") || "");
      const origin = String(fd.get("origin") || "");
      const yr = Number(fd.get("year")) || year;
      const raw = String(fd.get("product") || "").trim();
      const matched = productByQuery(raw);
      if (importer === origin) {
        productError = "Choose two different countries.";
        productResult = null;
        drawerBody.querySelector<HTMLElement>("[data-product-results]")!.innerHTML = productResultHtml({ status: "error", year: yr, hs: raw, importer: { iso3: importer, name: countryName(importer), iso2: "", reporterCode: null }, origin: { iso3: origin, name: countryName(origin), iso2: "", reporterCode: null }, trade: { status: "unavailable", message: productError }, tariff: { mfnSimpleAverage: { status: "unavailable" }, productSpecific: { status: "unavailable", message: productError }, preferential: { status: "unavailable", message: productError }, additionalDuties: { status: "unavailable", message: productError }, dutyFormat: "" }, agreements: [], limitations: [] });
        return;
      }
      const hs = /^\d{4,8}$/.test(raw) ? raw : matched?.hs || "";
      if (!hs) {
        productError = "Enter a 4 to 8 digit HS code, or pick a product suggestion.";
        productResult = null;
        const host = drawerBody.querySelector<HTMLElement>("[data-product-results]");
        if (host) host.innerHTML = `<div class="tf-banner warn">${esc(productError)}</div>`;
        return;
      }
      const host = drawerBody.querySelector<HTMLElement>("[data-product-results]");
      if (host) host.innerHTML = `<div class="tf-banner">LOADING PRODUCT TRADE AND TARIFF DATA…</div>`;
      productError = "";
      void (async () => {
        try {
          const data = await cachedApi<ProductResponse>(`product:${importer}:${origin}:${hs}:${yr}`, { view: "product", importer, origin, hs, year: yr });
          if (disposed || drawerKind !== "product") return;
          productResult = data;
          if (host) host.innerHTML = productResultHtml(data);
        } catch (err) {
          productError = String((err as Error)?.message || err);
          if (drawerKind === "product" && host) host.innerHTML = `<div class="tf-banner warn">PRODUCT DATA UNAVAILABLE: ${esc(productError)}</div><p class="tf-copy">No tariff or trade value is invented. Check <a href="https://wits.worldbank.org/" target="_blank" rel="noopener">WITS ↗</a> or the national tariff schedule.</p>`;
        }
      })();
      return;
    }
    if (form.matches("[data-impact-form]")) {
      ev.preventDefault();
      const fd = new FormData(form);
      const exporter = String(fd.get("exporter") || "");
      const importer = String(fd.get("importer") || "");
      const hs = String(fd.get("hs") || "").trim();
      const value = Number(fd.get("value"));
      const existing = Number(fd.get("existing"));
      const hypothetical = Number(fd.get("hypothetical"));
      const otherRaw = String(fd.get("other") || "").trim();
      const other = otherRaw === "" ? null : Number(otherRaw);
      const product = productByHs(hs);
      impactBaselineSource = exporter === importer
        ? "Exporting and importing countries are the same. A trade scenario normally uses two different countries."
        : `Scenario for ${product ? `${product.name} (HS ${hs})` : `HS ${hs}`} from ${shortName(countryName(exporter))} to ${shortName(countryName(importer))}. ${impactBaselineSource}`;
      impactResult = dutyScenario(value, existing, hypothetical, other);
      impactError = impactResult ? "" : "Enter valid non-negative customs value, existing rate and hypothetical rate. Other landed costs must be non-negative if provided.";
      const host = drawerBody.querySelector<HTMLElement>("[data-impact-results]");
      const base = drawerBody.querySelector<HTMLElement>("[data-impact-baseline]");
      if (base) base.textContent = impactBaselineSource;
      if (host) host.innerHTML = impactResultHtml(impactResult, impactError);
      return;
    }
  });

  drawer.addEventListener("change", (ev) => {
    const sel = ev.target as HTMLSelectElement;
    if (sel.matches("[data-impact-importer]")) {
      const latest = overview?.latestTariffs?.[sel.value];
      const form = drawerBody.querySelector<HTMLFormElement>("[data-impact-form]");
      const existing = form?.querySelector<HTMLInputElement>('input[name="existing"]');
      const hypothetical = form?.querySelector<HTMLInputElement>('input[name="hypothetical"]');
      if (existing && hypothetical) {
        if (latest) {
          existing.value = String(latest.value);
          hypothetical.value = (latest.value + 5).toFixed(2);
          impactBaselineSource = `Prefilled from World Bank WDI / WITS simple average applied MFN tariff (${latest.year}) for ${shortName(countryName(sel.value))}. You can replace it with a verified rate.`;
        } else {
          existing.value = "";
          hypothetical.value = "";
          impactBaselineSource = "No provider baseline available for this importer. Enter the existing rate from the official tariff schedule.";
        }
      }
      const base = drawerBody.querySelector<HTMLElement>("[data-impact-baseline]");
      if (base) base.textContent = impactBaselineSource;
      impactResult = null;
      impactError = "";
      const host = drawerBody.querySelector<HTMLElement>("[data-impact-results]");
      if (host) host.innerHTML = "";
    }
  });

  /* ---------------- map interaction ---------------- */

  const pointers = new Map<number, { x: number; y: number }>();
  let dragStart: { x: number; y: number; tx: number; ty: number; id: number; moved: boolean } | null = null;
  let pinchStart: { dist: number; k: number; wx: number; wy: number } | null = null;

  const worldScale = (): number => {
    const r = svg.getBoundingClientRect();
    return Math.min(r.width / W, r.height / H) || 1;
  };

  svg.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try {
      svg.setPointerCapture(ev.pointerId);
    } catch {
      /* optional */
    }
    if (pointers.size === 1) {
      dragStart = { x: ev.clientX, y: ev.clientY, tx: mapView.tx, ty: mapView.ty, id: ev.pointerId, moved: false };
      pinchStart = null;
      svg.classList.add("is-dragging");
    } else if (pointers.size === 2) {
      dragStart = null;
      const [a, b] = Array.from(pointers.values());
      const [wx, wy] = clientToWorld((a.x + b.x) / 2, (a.y + b.y) / 2);
      pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: mapView.k, wx, wy };
    }
  });

  svg.addEventListener("pointermove", (ev) => {
    if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.size === 2 && pinchStart) {
      const [a, b] = Array.from(pointers.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const nextK = Math.max(1, Math.min(14, pinchStart.k * (dist / pinchStart.dist)));
      const wx = (pinchStart.wx - mapView.tx) / mapView.k;
      const wy = (pinchStart.wy - mapView.ty) / mapView.k;
      mapView.k = nextK;
      mapView.tx = pinchStart.wx - wx * nextK;
      mapView.ty = pinchStart.wy - wy * nextK;
      updateTransform();
      return;
    }
    if (dragStart && ev.pointerId === dragStart.id) {
      const dx = ev.clientX - dragStart.x;
      const dy = ev.clientY - dragStart.y;
      if (!dragStart.moved && Math.hypot(dx, dy) > 5) dragStart.moved = true;
      if (dragStart.moved) {
        const scale = worldScale() * mapView.k;
        mapView.tx = dragStart.tx + dx / scale;
        mapView.ty = dragStart.ty + dy / scale;
        updateTransform();
        hideTooltip();
      }
    }
  });

  const endPointer = (ev: PointerEvent) => {
    const wasDrag = dragStart && dragStart.id === ev.pointerId && dragStart.moved;
    const start = dragStart && dragStart.id === ev.pointerId ? dragStart : null;
    pointers.delete(ev.pointerId);
    if (pointers.size < 2) pinchStart = null;
    if (pointers.size === 0) {
      svg.classList.remove("is-dragging");
    }
    if (start && !wasDrag) {
      const target = document.elementFromPoint(ev.clientX, ev.clientY) as Element | null;
      const countryEl = target?.closest<SVGPathElement>(".tf-country");
      const routeEl = target?.closest<SVGElement>("[data-route-hit]");
      if (routeEl) {
        const idx = Number(routeEl.dataset.routeHit);
        const route = routeIndex[idx];
        if (route && selected) {
          hideTooltip();
          openBilateral(selected, route.iso3);
        }
      } else if (countryEl && countryEl.dataset.iso) {
        hideTooltip();
        selectCountry(countryEl.dataset.iso);
      }
    }
    if (start && dragStart && dragStart.id === ev.pointerId) dragStart = null;
    if (pointers.size === 1) {
      const [id, p] = Array.from(pointers.entries())[0];
      dragStart = { x: p.x, y: p.y, tx: mapView.tx, ty: mapView.ty, id, moved: true };
    }
  };
  svg.addEventListener("pointerup", endPointer);
  svg.addEventListener("pointercancel", endPointer);

  svg.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const [wx, wy] = clientToWorld(ev.clientX, ev.clientY);
    const factor = ev.deltaY < 0 ? 1.16 : 1 / 1.16;
    const beforeK = mapView.k;
    const nextK = Math.max(1, Math.min(14, beforeK * factor));
    if (nextK === beforeK) return;
    mapView.tx = wx - ((wx - mapView.tx) / beforeK) * nextK;
    mapView.ty = wy - ((wy - mapView.ty) / beforeK) * nextK;
    mapView.k = nextK;
    updateTransform();
  }, { passive: false });

  svg.addEventListener("pointermove", (ev) => {
    if (dragStart?.moved) return;
    const target = ev.target as Element;
    const routeEl = target.closest<SVGElement>("[data-route-hit]");
    if (routeEl) {
      const idx = Number(routeEl.dataset.routeHit);
      const r = routeIndex[idx];
      if (r && selected) {
        setTooltip(`<b>${r.dir === "export" ? "EXPORT" : "IMPORT"} · ${esc(countryName(selected))} ${r.dir === "export" ? "→" : "←"} ${esc(countryName(r.iso3))}</b><span>${fmtUsd(r.value)} · ${esc(String(year))} · USD · UN Comtrade</span><i>Click for bilateral detail</i>`, ev.clientX, ev.clientY);
        return;
      }
    }
    const countryEl = target.closest<SVGPathElement>(".tf-country");
    if (countryEl?.dataset.iso) {
      const iso = countryEl.dataset.iso;
      const t = tariffAt(iso);
      setTooltip(`<b>${esc(countryName(iso))} · ${esc(iso)}</b><span>${esc(regionName(iso) || "Region unavailable")}</span><span>MFN avg ${esc(String(year))}: ${t === undefined ? "unavailable" : fmtPct(t)}</span><i>Click to open country profile</i>`, ev.clientX, ev.clientY);
    } else {
      hideTooltip();
    }
  });

  svg.addEventListener("pointerleave", hideTooltip);

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === "Escape") {
      if (!drawer.hidden) closeDrawer();
      else {
        searchResults.hidden = true;
        hideSheet();
      }
    }
    if (ev.key === "/" && document.activeElement !== searchInput && !(document.activeElement as HTMLElement)?.closest(".tf-form")) {
      ev.preventDefault();
      searchInput.focus();
    }
  };
  document.addEventListener("keydown", onKeyDown);

  /* ---------------- boot ---------------- */

  async function boot(): Promise<void> {
    try {
      const [geoData, metaData] = await Promise.all([
        fetch("/geo/countries-50m.geojson").then((r) => r.json()),
        fetch("/geo/tariff-countries.json").then((r) => r.json()),
      ]);
      if (disposed) return;
      geo = Array.isArray(geoData.features) ? geoData.features : [];
      countriesMeta = (metaData && metaData.countries) || {};
      populateFilters();
      renderBaseMap();
      await loadOverview(year);
      if (disposed) return;
      if (loading) loading.hidden = true;
      resetMap();
      const params = new URLSearchParams(window.location.search);
      const fromQuery = (params.get("country") || "").toUpperCase();
      const initial = countriesMeta[fromQuery] ? fromQuery : "IND";
      if (countriesMeta[initial]) selectCountry(initial);
      if (window.innerWidth <= 820) {
        /* keep the country sheet closed until the user selects a country */
        panel.classList.remove("is-open");
        if (sheetClose) sheetClose.hidden = true;
        if (sheetScrim) sheetScrim.hidden = true;
      }
    } catch (err) {
      if (disposed) return;
      if (loading) {
        loading.hidden = false;
        loading.textContent = "MAP DATA UNAVAILABLE. The world map or reference file did not load. Check your connection and try again.";
      }
      lastStale = true;
      renderStatus();
      console.error("Tariff Intelligence failed to start:", err);
    }
  }

  void boot();

  return () => {
    disposed = true;
    document.removeEventListener("click", onDocumentClick);
    document.removeEventListener("keydown", onKeyDown);
    memoryCache.clear();
  };
}
