/**
 * AKVERSE IPO INTELLIGENCE — Section 9 (/ipo-intelligence).
 *
 * One internal research workspace: Market Radar, Search, IPO Profile,
 * Subscription, Fundamentals & Valuation, Ownership, Performance,
 * Risk & Documents, Score, AI Analyst, Compare Lab and Workspace.
 *
 * All data comes from the read-only /api/ipo-intel endpoint. Missing data is
 * labelled unavailable. Personal lists live in this browser only (localStorage).
 */
import "./ipoIntelligence.css";

function esc(s: string): string {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v == null || !Number.isFinite(Number(v))) return "—";
  return Number(v).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: digits });
}
function fmtMoney(v: number | null | undefined, currency = ""): string {
  if (v == null || !Number.isFinite(Number(v))) return "Not available";
  const c = /^[A-Z]{3}$/.test(currency) ? currency : "";
  try {
    return new Intl.NumberFormat("en-US", { style: c ? "currency" : "decimal", currency: c || undefined, notation: "compact", maximumFractionDigits: 2 }).format(Number(v)) + (c ? "" : ` ${currency}`.trimEnd());
  } catch {
    return `${fmtNum(v)} ${currency}`;
  }
}
function fmtDate(s: string): string {
  return s ? String(s).slice(0, 10) : "—";
}
function fmtTime(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
}
function safeUrl(u: string): string {
  return /^https?:\/\//i.test(u || "") ? u : "";
}
function loadStore<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function saveStore(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage may be unavailable */
  }
}

async function apiGet(path: string): Promise<any> {
  const res = await fetch(path, { headers: { accept: "application/json" } });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.message) || `Request failed (${res.status})`);
  if (!data) throw new Error("Empty response");
  return data;
}

export type Deal = {
  id: string;
  name: string;
  ticker: string;
  exchange: string;
  country: string;
  countryIso: string;
  currency: string;
  status: string;
  stage: string;
  stageLabel: string;
  marketType: string;
  industry: string;
  priceLow: number | null;
  priceHigh: number | null;
  priceMid: number | null;
  priceText: string;
  shares: number | null;
  offerValue: number | null;
  offerValueEstimated: boolean;
  issueType: string;
  subscription: number | null;
  openDate: string;
  closeDate: string;
  listingDate: string;
  expectedDate: string;
  filedDate: string;
  withdrawDate: string;
  eventDate: string;
  source: string;
  sourceUrl: string;
  fetchedAt: string;
  dataStatus: string;
  dataStatusLabel: string;
};

type Flow = { value: number; end: string; fy?: number | null; form?: string; filed?: string; unit?: string } | null;
type Profile = any;

const TABS: { id: string; label: string; short: string }[] = [
  { id: "radar", label: "MARKET RADAR", short: "Radar" },
  { id: "search", label: "UNIFIED SEARCH", short: "Search" },
  { id: "profile", label: "IPO PROFILE", short: "Profile" },
  { id: "lifecycle", label: "IPO LIFECYCLE DASHBOARD", short: "Lifecycle" },
  { id: "calendar", label: "IPO MILESTONE CALENDAR", short: "Calendar" },
  { id: "subscription", label: "SUBSCRIPTION", short: "Subscription" },
  { id: "fundamentals", label: "FUNDAMENTALS & VALUATION", short: "Fundamentals" },
  { id: "ownership", label: "OWNERSHIP & INSTITUTIONS", short: "Ownership" },
  { id: "performance", label: "LISTING PERFORMANCE", short: "Performance" },
  { id: "risk", label: "RISK & DOCUMENTS", short: "Risk & Docs" },
  { id: "score", label: "INTELLIGENCE SCORE", short: "Score" },
  { id: "ai", label: "AI ANALYST", short: "AI Analyst" },
  { id: "compare", label: "COMPARE LAB", short: "Compare" },
  { id: "workspace", label: "WORKSPACE", short: "Workspace" },
];

const K = {
  selected: "akverse-ipo-intel-selected-v1",
  compare: "akverse-ipo-intel-compare-v1",
  watch: "akverse-ipo-intel-watch-v1",
  notes: "akverse-ipo-intel-notes-v1",
  tags: "akverse-ipo-intel-tags-v1",
  bookmarks: "akverse-ipo-intel-bookmarks-v1",
  history: "akverse-ipo-intel-history-v1",
  alerts: "akverse-ipo-intel-alerts-v1",
};

export function ipoIntelligenceMarkup(): string {
  return `
  <section class="section ipo-intel-section" id="ipo-intelligence" data-idx="9" data-route="/ipo-intelligence" aria-labelledby="ipo-intel-title">
    <div class="section-inner">
      <div class="panel ipo-intel-panel">
        <div class="ipo-intel-head">
          <div>
            <div class="eyebrow">09 / IPO INTELLIGENCE</div>
            <h2 class="section-title" id="ipo-intel-title">AKVERSE <em>IPO INTELLIGENCE</em></h2>
            <p class="ipo-intel-lede">IPO research, analytics and intelligence: market radar, company financials, valuation, subscription demand, ownership, listing performance, risk documents, a transparent score and a source-backed research analyst. Public sources only. Missing data is labelled, never invented.</p>
          </div>
          <div class="ipo-intel-headmeta">
            <span class="tag green">LIVE · PUBLIC SOURCES</span>
            <span class="tag amber">RESEARCH ONLY · NOT INVESTMENT ADVICE</span>
          </div>
        </div>
        <div class="ipo-intel-tools">
          <label class="ipo-intel-searchlabel"><span>QUICK SEARCH · COMPANY, TICKER OR IPO</span>
            <input type="search" data-ii-quicksearch placeholder="For example, Navan, ATOMBOY, NSE, Nasdaq…" autocomplete="off" maxlength="80" aria-label="Quick IPO search" />
          </label>
          <div class="ipo-intel-selected" data-ii-selected-bar hidden></div>
        </div>
        <nav class="ipo-intel-tabs" role="tablist" aria-label="IPO Intelligence areas" data-ii-tabs>
          ${TABS.map((t, i) => `<button type="button" role="tab" class="ipo-intel-tab" data-ii-tab="${t.id}" aria-selected="${i === 0 ? "true" : "false"}" title="${esc(t.label)}">${esc(t.short)}</button>`).join("")}
        </nav>
        <div class="ipo-intel-pane" data-ii-pane="radar"></div>
        <div class="ipo-intel-pane" data-ii-pane="search" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="profile" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="lifecycle" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="calendar" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="subscription" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="fundamentals" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="ownership" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="performance" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="risk" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="score" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="ai" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="compare" hidden></div>
        <div class="ipo-intel-pane" data-ii-pane="workspace" hidden></div>
        <p class="ipo-intel-footnote">Personal lists (watchlist, notes, tags, bookmarks, history, compare slots) are saved in this browser only. The platform has no sign-in, so they are private to this device and are not sent to a server. Sources: Nasdaq IPO calendar, NSE India, SEC EDGAR, Yahoo Finance and GLEIF. Values may be delayed. Not investment advice.</p>
      </div>
    </div>
  </section>`;
}

export function mountIpoIntelligence(root: ParentNode): void {
  const section = root.querySelector<HTMLElement>("#ipo-intelligence");
  if (!section) return;
  const $ = <T extends Element>(sel: string): T => section.querySelector(sel) as T;
  const $$ = <T extends Element>(sel: string): T[] => Array.from(section.querySelectorAll<T>(sel));
  const pane = (name: string): HTMLElement => $<HTMLElement>(`[data-ii-pane="${name}"]`);
  const tabs = $$<HTMLButtonElement>("[data-ii-tab]");
  const quickSearch = $<HTMLInputElement>("[data-ii-quicksearch]");
  const selectedBar = $<HTMLElement>("[data-ii-selected-bar]");

  let tab = "radar";
  let selected: Deal | null = loadStore<Deal | null>(K.selected, null);
  const profileCache = new Map<string, Profile>();
  const profileErrors = new Map<string, string>();
  const profileLoading = new Set<string>();
  let radarData: any = null;
  let radarLoading = false;
  let radarError = "";
  let radarState = { q: "", status: "all", market: "all", exchange: "all", from: "", to: "", minSize: "", maxSize: "", sort: "date-asc", page: 1 };
  let searchData: any = null;
  let searchLoading = false;
  let searchError = "";
  let searchQuery = "";
  let aiData: any = null;
  let aiLoading = false;
  let aiError = "";
  let compareData = new Map<string, Profile>();
  let compareLoading = false;
  const extraCache = new Map<string, any>();
  const extraLoading = new Set<string>();
  const extraErrors = new Map<string, string>();
  let msg = "";
  let subSeriesOn: Record<string, boolean> = { total: true, qib: true, nii: true, retail: true, employee: true, shareholder: true };
  let perfRange = "ALL";
  let perfShowBenchmark = true;
  let compareFilter = { from: "", to: "", country: "all" };
  let compareMetric = "issueSize";
  let calView: "month" | "week" | "list" = "month";
  let calAnchor = new Date().toISOString().slice(0, 10);
  let calMonth = new Date().toISOString().slice(0, 7);
  let calCache = new Map<string, any>();
  let calLoading = false;
  let calError = "";
  const chartModels = new Map<string, any>();
  let compareIds: string[] = loadStore<string[]>(K.compare, []);
  let watchIds: string[] = loadStore<string[]>(K.watch, []);
  let notes: Record<string, { id: string; text: string; at: string }[]> = loadStore(K.notes, {});
  let tags: Record<string, string[]> = loadStore(K.tags, {});
  let bookmarks: { id: string; name: string; title: string; url: string; at: string }[] = loadStore(K.bookmarks, []);
  let history: { id: string; name: string; at: string }[] = loadStore(K.history, []);
  let alerts: { enabled: boolean; ids: string[] } = loadStore(K.alerts, { enabled: false, ids: [] });

  const stageCls = (stage: string) => (stage === "open" || stage === "closing-soon" ? "open" : stage === "listed" || stage === "recently-listed" ? "listed" : stage === "withdrawn" ? "withdrawn" : stage === "upcoming" ? "upcoming" : "filed");
  const empty = (title: string, body: string, extra = "") => `<div class="ii-empty"><b>${esc(title)}</b><p>${body}</p>${extra}</div>`;
  const cardHead = (title: string, tag: string, cls = "") => `<div class="ii-card-head"><b>${esc(title)}</b><span class="tag ${cls}">${esc(tag)}</span></div>`;
  const kv = (pairs: [string, string][]) => `<dl class="ii-kv">${pairs.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join("")}</dl>`;

  const rememberSelected = (d: Deal, jumpTab?: string) => {
    selected = d;
    saveStore(K.selected, d);
    history = [{ id: d.id, name: d.name, at: new Date().toISOString() }, ...history.filter((h) => h.id !== d.id)].slice(0, 25);
    saveStore(K.history, history);
    renderSelectedBar();
    ensureProfile(d.id);
    if (jumpTab) setTab(jumpTab);
    else renderTab();
  };

  const renderSelectedBar = () => {
    if (!selected) {
      selectedBar.hidden = true;
      return;
    }
    selectedBar.hidden = false;
    const inCompare = compareIds.includes(selected.id);
    const inWatch = watchIds.includes(selected.id);
    selectedBar.innerHTML = `<div class="ii-sel-main"><span class="label">SELECTED IPO</span><b>${esc(selected.name)}</b><span class="ii-sel-sub">${esc(selected.ticker || "")}${selected.ticker ? " · " : ""}${esc(selected.exchange || "")} · ${esc(selected.stageLabel || "")} · ${esc(selected.country || "")}</span></div>
      <div class="ii-sel-actions">
        <button type="button" class="ii-btn" data-ii-act="profile" data-id="${esc(selected.id)}">OPEN PROFILE</button>
        <button type="button" class="ii-btn${inCompare ? " is-on" : ""}" data-ii-act="compare-toggle" data-id="${esc(selected.id)}">${inCompare ? "IN COMPARE" : "ADD TO COMPARE"}</button>
        <button type="button" class="ii-btn${inWatch ? " is-on" : ""}" data-ii-act="watch-toggle" data-id="${esc(selected.id)}">${inWatch ? "SAVED" : "SAVE"}</button>
      </div>`;
  };

  const ensureProfile = (id: string, force = false, after?: () => void) => {
    if (!id) return;
    if (!force && (profileCache.has(id) || profileLoading.has(id))) return;
    profileLoading.add(id);
    profileErrors.delete(id);
    apiGet(`/api/ipo-intel?view=profile&id=${encodeURIComponent(id)}`)
      .then((data) => {
        if (data.status === "connected") profileCache.set(id, data);
        else profileErrors.set(id, data.message || "IPO profile is unavailable.");
      })
      .catch((err) => profileErrors.set(id, err instanceof Error ? err.message : String(err)))
      .finally(() => {
        profileLoading.delete(id);
        if (after) after();
        else if (selected && selected.id === id) renderTab();
        renderSelectedBar();
      });
  };

  /* Subscription, ownership, lifecycle and listing performance load as separate requests so each API call stays light. */
  const ensureExtra = (id: string, kind: "subscription" | "ownership" | "performance" | "lifecycle", after?: () => void) => {
    const key = `${id}:${kind}`;
    if (!id || extraCache.has(key) || extraLoading.has(key)) return;
    extraLoading.add(key);
    extraErrors.delete(key);
    apiGet(`/api/ipo-intel?view=${kind}&id=${encodeURIComponent(id)}`)
      .then((data) => {
        if (data && data.status === "connected") extraCache.set(key, data);
        else extraErrors.set(key, (data && data.message) || "Not available.");
      })
      .catch((err) => extraErrors.set(key, err instanceof Error ? err.message : String(err)))
      .finally(() => {
        extraLoading.delete(key);
        if (after) after();
        if (tab === kind || tab === "lifecycle") renderTab();
      });
  };

  /* Open a profile from any list: radar, search results, compare, watchlist or history. */
  const selectById = (id: string) => {
    if (!id) return;
    const fromRadar = radarData && Array.isArray(radarData.items) ? radarData.items.find((d: Deal) => d.id === id) : null;
    const fromSearch = searchData && Array.isArray(searchData.deals) ? searchData.deals.find((d: Deal) => d.id === id) : null;
    const cached = profileCache.get(id) || compareData.get(id);
    const known: Deal | null = fromRadar || fromSearch || (cached ? cached.deal : null);
    if (known) {
      rememberSelected(known, "profile");
      return;
    }
    setTab("profile");
    apiGet(`/api/ipo-intel?view=profile&id=${encodeURIComponent(id)}`)
      .then((data) => {
        if (data.status === "connected") {
          profileCache.set(id, data);
          rememberSelected(data.deal, "profile");
        } else {
          msg = data.message || "IPO profile is unavailable.";
          if (tab === "profile") renderTab();
        }
      })
      .catch((err) => {
        msg = err instanceof Error ? err.message : String(err);
        if (tab === "profile") renderTab();
      });
  };

  const dealOpenButton = (d: Deal, label = "OPEN PROFILE") =>
    `<button type="button" class="ii-btn ii-btn-primary" data-ii-act="profile" data-id="${esc(d.id)}">${esc(label)}</button>`;

  /* ---------------- MARKET RADAR ---------------- */
  const dealRow = (d: Deal) => `
    <article class="ii-deal">
      <div class="ii-deal-main">
        <div class="ii-deal-title"><b>${esc(d.name)}</b><span class="ii-st ii-st-${stageCls(d.stage)}">${esc(d.stageLabel)}</span></div>
        <div class="ii-deal-meta"><span>${esc(d.ticker || "No ticker")}</span><span>${esc(d.exchange || "Exchange not listed")}</span><span>${esc(d.country || "")}</span><span>${esc(d.marketType)}</span></div>
        <div class="ii-deal-facts">
          <div><span>Price band</span><b>${esc(d.priceText || "Not announced")}</b></div>
          <div><span>Issue size</span><b>${d.offerValue != null ? esc(fmtMoney(d.offerValue, d.currency)) + (d.offerValueEstimated ? " *" : "") : "Not published"}</b></div>
          <div><span>Open / close</span><b>${esc(d.openDate || "—")} → ${esc(d.closeDate || "—")}</b></div>
          <div><span>Listing / expected</span><b>${esc(d.listingDate || d.expectedDate || "—")}</b></div>
          <div><span>Subscription</span><b>${d.subscription != null ? `${fmtNum(d.subscription)}×` : "Not published"}</b></div>
          <div><span>Issue type</span><b>${esc(d.issueType || "Not published")}</b></div>
        </div>
        <div class="ii-deal-foot"><span>${esc(d.dataStatusLabel)}${d.fetchedAt ? ` · fetched ${fmtTime(d.fetchedAt)}` : ""}</span><span>${esc(d.source)}</span></div>
      </div>
      <div class="ii-deal-actions">${dealOpenButton(d)}<button type="button" class="ii-btn${compareIds.includes(d.id) ? " is-on" : ""}" data-ii-act="compare-toggle" data-id="${esc(d.id)}">${compareIds.includes(d.id) ? "IN COMPARE" : "COMPARE"}</button><button type="button" class="ii-btn${watchIds.includes(d.id) ? " is-on" : ""}" data-ii-act="watch-toggle" data-id="${esc(d.id)}">${watchIds.includes(d.id) ? "SAVED" : "SAVE"}</button></div>
    </article>`;

  const renderRadar = () => {
    const host = pane("radar");
    if (radarLoading && !radarData) {
      host.innerHTML = empty("LOADING IPO MARKET RADAR…", "Reading the stored Nasdaq IPO calendar and the NSE India issue feed.");
      return;
    }
    if (radarError && !radarData) {
      host.innerHTML = empty("RADAR UNAVAILABLE", esc(radarError), `<div class="ii-actions"><button type="button" class="ii-btn" data-ii-act="radar-refresh">TRY AGAIN</button></div>`);
      return;
    }
    const d = radarData || { items: [], stats: {}, total: 0, page: 1, pageCount: 1, notes: [], sources: [], exchangeOptions: [] };
    const s = d.stats || {};
    const st = radarState;
    const sel = (v: string, cur: string) => (v === cur ? " selected" : "");
    host.innerHTML = `
      <div class="ii-stats">
        ${[["Total in window", s.total ?? 0], ["Upcoming", s.upcoming ?? 0], ["Open", s.open ?? 0], ["Closing soon", s.closingSoon ?? 0], ["Recently closed", s.closed ?? 0], ["Recently listed", s.recentlyListed ?? 0], ["Listed", s.listed ?? 0], ["Filed", s.filed ?? 0], ["Withdrawn", s.withdrawn ?? 0]].map(([k, v]) => `<div class="ii-stat"><b>${esc(String(v))}</b><i>${esc(String(k))}</i></div>`).join("")}
      </div>
      <form class="ii-filters" data-ii-radar-form novalidate>
        <label><span>COMPANY / TICKER</span><input type="search" data-ii-f="q" value="${esc(st.q)}" placeholder="Name or ticker" maxlength="80" /></label>
        <label><span>STATUS</span><select data-ii-f="status"><option value="all"${sel("all", st.status)}>All statuses</option><option value="upcoming"${sel("upcoming", st.status)}>Upcoming</option><option value="open"${sel("open", st.status)}>Open</option><option value="closing-soon"${sel("closing-soon", st.status)}>Closing soon</option><option value="closed"${sel("closed", st.status)}>Recently closed</option><option value="recently-listed"${sel("recently-listed", st.status)}>Recently listed</option><option value="listed"${sel("listed", st.status)}>Listed</option><option value="filed"${sel("filed", st.status)}>Filed</option><option value="withdrawn"${sel("withdrawn", st.status)}>Withdrawn</option></select></label>
        <label><span>BOARD</span><select data-ii-f="market"><option value="all"${sel("all", st.market)}>All boards</option><option value="mainboard"${sel("mainboard", st.market)}>Mainboard</option><option value="sme"${sel("sme", st.market)}>SME (not covered)</option></select></label>
        <label><span>EXCHANGE</span><select data-ii-f="exchange"><option value="all">All exchanges</option>${(d.exchangeOptions || []).map((x: string) => `<option value="${esc(x)}"${sel(x, st.exchange)}>${esc(x)}</option>`).join("")}</select></label>
        <label><span>FROM DATE</span><input type="date" data-ii-f="from" value="${esc(st.from)}" /></label>
        <label><span>TO DATE</span><input type="date" data-ii-f="to" value="${esc(st.to)}" /></label>
        <label><span>MIN ISSUE SIZE</span><input type="number" inputmode="decimal" min="0" step="any" data-ii-f="minSize" value="${esc(st.minSize)}" placeholder="Reported value" /></label>
        <label><span>MAX ISSUE SIZE</span><input type="number" inputmode="decimal" min="0" step="any" data-ii-f="maxSize" value="${esc(st.maxSize)}" placeholder="Reported value" /></label>
        <label><span>SORT</span><select data-ii-f="sort"><option value="date-asc"${sel("date-asc", st.sort)}>Date · soonest first</option><option value="date-desc"${sel("date-desc", st.sort)}>Date · latest first</option><option value="size-desc"${sel("size-desc", st.sort)}>Issue size · high to low</option><option value="size-asc"${sel("size-asc", st.sort)}>Issue size · low to high</option><option value="name"${sel("name", st.sort)}>Name A–Z</option></select></label>
        <div class="ii-filter-actions"><button type="submit" class="ii-btn ii-btn-primary">APPLY FILTERS</button><button type="button" class="ii-btn" data-ii-act="radar-reset">RESET</button></div>
      </form>
      <div class="ii-result-head"><b>${d.total} IPO${d.total === 1 ? "" : "s"} MATCH</b><span>Page ${d.page} of ${d.pageCount} · ${d.items.length} shown</span></div>
      <div class="ii-deals">${d.items.length ? d.items.map(dealRow).join("") : empty("NO IPOS MATCH THESE FILTERS", "Change the filters or reset them. “SME” returns no rows because SME board data is not published in the connected feeds.")}</div>
      ${d.pageCount > 1 ? `<div class="ii-pager"><button type="button" class="ii-btn" data-ii-act="radar-page" data-page="${d.page - 1}"${d.page <= 1 ? " disabled" : ""}>PREV</button><span>Page ${d.page} / ${d.pageCount}</span><button type="button" class="ii-btn" data-ii-act="radar-page" data-page="${d.page + 1}"${d.page >= d.pageCount ? " disabled" : ""}>NEXT</button></div>` : ""}
      <details class="ii-details"><summary>Sources, coverage and data notes</summary><ul class="ii-list">${(d.notes || []).map((n: string) => `<li>${esc(n)}</li>`).join("")}</ul><div class="ii-sources">${(d.sources || []).map((x: any) => `<span>${esc(x.name)} · ${esc(x.status)}${x.fetchedAt ? ` · ${esc(fmtTime(x.fetchedAt))}` : ""}${x.period ? ` · ${esc(x.period)}` : ""}</span>`).join("")}</div></details>
      <p class="ii-msg" data-ii-msg aria-live="polite">${esc(msg)}</p>`;
  };

  const loadRadar = async () => {
    radarLoading = true;
    radarError = "";
    if (tab === "radar") renderRadar();
    const params = new URLSearchParams({ view: "radar", page: String(radarState.page), pageSize: "20" });
    for (const [k, v] of Object.entries(radarState)) if (v !== "" && !(k === "page")) params.set(k, String(v));
    try {
      radarData = await apiGet(`/api/ipo-intel?${params.toString()}`);
    } catch (err) {
      radarError = err instanceof Error ? err.message : String(err);
    } finally {
      radarLoading = false;
      if (tab === "radar") renderRadar();
    }
  };

  /* ---------------- UNIFIED SEARCH ---------------- */
  const renderSearch = () => {
    const host = pane("search");
    host.innerHTML = `
      <form class="ii-searchform" data-ii-search-form novalidate>
        <label><span>SEARCH IPOS, COMPANIES, TICKERS, EXCHANGES AND ISSUE TYPES</span>
          <input type="search" data-ii-search-input value="${esc(searchQuery)}" placeholder="Try a company name, ticker, exchange or “offer for sale”" maxlength="80" />
        </label>
        <button type="submit" class="ii-btn ii-btn-primary">SEARCH</button>
      </form>
      ${searchLoading ? empty("SEARCHING…", "Checking the IPO calendar window and Company Universe.") : searchError ? empty("SEARCH UNAVAILABLE", esc(searchError)) : !searchData ? empty("SEARCH IPOS AND RELATED COMPANIES", "Search opens the matching IPO profile. Company matches open in Company Universe. Industry and investor search are not covered by the connected feeds and are listed below when you search.") : `
        <div class="ii-result-head"><b>RESULTS FOR “${esc(searchData.query)}”</b><span>${searchData.deals.length} IPO${searchData.deals.length === 1 ? "" : "s"} · ${searchData.companies.length} compan${searchData.companies.length === 1 ? "y" : "ies"}</span></div>
        <div class="ii-card">${cardHead("IPO matches", String(searchData.deals.length))}${searchData.deals.length ? `<div class="ii-deals">${searchData.deals.map(dealRow).join("")}</div>` : `<p class="ii-muted">No IPO deal in the loaded calendar window matches. Try the Radar or a ticker such as a US symbol from the Nasdaq calendar.</p>`}</div>
        <div class="ii-card">${cardHead("Related companies (Company Universe)", String(searchData.companies.length))}${searchData.companies.length ? `<div class="ii-company-list">${searchData.companies.map((c: any) => `<div class="ii-company-row"><div><b>${esc(c.name)}</b><span>${esc(c.ticker || c.symbol)} · ${esc(c.exchange || "")} · ${esc(c.kind === "global" ? "GLOBAL LISTING" : "SEC REGISTRANT")}</span></div><button type="button" class="ii-btn" data-ii-act="open-universe" data-kind="${esc(c.kind)}" data-cik="${esc(c.cik || "")}" data-symbol="${esc(c.symbol || c.ticker || "")}" data-ticker="${esc(c.ticker || c.symbol || "")}" data-name="${esc(c.name)}" data-exchange="${esc(c.exchange || "")}">OPEN IN COMPANY UNIVERSE</button></div>`).join("")}</div>` : `<p class="ii-muted">No company match was returned${searchData.companyError ? ` (${esc(searchData.companyError)})` : ""}.</p>`}</div>
        <div class="ii-card">${cardHead("Not covered by the connected feeds", "LIMITS", "amber")}<ul class="ii-list">${(searchData.notCovered || []).map((x: any) => `<li><b>${esc(x.field)}:</b> ${esc(x.note)}</li>`).join("")}</ul></div>
        <p class="ii-msg" data-ii-msg aria-live="polite">${esc(msg)}</p>`}`;
  };

  const runSearch = async (q: string) => {
    searchQuery = q.trim();
    if (!searchQuery) return;
    searchLoading = true;
    searchError = "";
    searchData = null;
    if (tab === "search") renderSearch();
    try {
      searchData = await apiGet(`/api/ipo-intel?view=search&q=${encodeURIComponent(searchQuery)}`);
    } catch (err) {
      searchError = err instanceof Error ? err.message : String(err);
    } finally {
      searchLoading = false;
      if (tab === "search") renderSearch();
    }
  };

  const withProfile = (loadingText: string, render: (p: Profile) => string): string => {
    if (!selected) {
      return empty("NO IPO SELECTED", "Open the Market Radar or Search and choose an IPO to load its research profile.", `<div class="ii-actions"><button type="button" class="ii-btn ii-btn-primary" data-ii-act="tab" data-tab="radar">OPEN MARKET RADAR</button><button type="button" class="ii-btn" data-ii-act="tab" data-tab="search">OPEN SEARCH</button></div>`);
    }
    ensureProfile(selected.id);
    if (profileLoading.has(selected.id) && !profileCache.has(selected.id)) return empty("LOADING IPO RESEARCH PROFILE…", esc(loadingText));
    if (!profileCache.has(selected.id)) {
      const err = profileErrors.get(selected.id) || "IPO profile is unavailable.";
      return empty("PROFILE UNAVAILABLE", esc(err), `<div class="ii-actions"><button type="button" class="ii-btn" data-ii-act="profile-refresh" data-id="${esc(selected.id)}">TRY AGAIN</button><button type="button" class="ii-btn" data-ii-act="tab" data-tab="radar">CHANGE IPO</button></div>`);
    }
    return render(profileCache.get(selected.id) as Profile);
  };

  const universeButton = (p: Profile, label = "OPEN IN COMPANY UNIVERSE") => {
    const u = p.company.universe || {};
    if (!u.kind) return `<span class="ii-muted">No Company Universe record found yet.</span>`;
    return `<button type="button" class="ii-btn" data-ii-act="open-universe" data-kind="${esc(u.kind)}" data-cik="${esc(u.cik || "")}" data-symbol="${esc(u.symbol || "")}" data-ticker="${esc(p.deal.ticker || "")}" data-name="${esc(u.name || p.deal.name)}" data-exchange="${esc(p.deal.exchange || "")}">${esc(label)} ↗</button>`;
  };

  const statusLine = (p: Profile) => `
    <div class="ii-srcline"><span class="tag green">${p.deal.dataStatus === "historical" ? "HISTORICAL" : "DELAYED SNAPSHOT"}</span><span>${esc(p.deal.dataStatusLabel)}</span><span>Loaded ${esc(fmtTime(p.fetchedAt))} · writes: ${p.writes}</span></div>`;

  const sourcesList = (p: Profile, extra: any[] = []) => {
    const seen = new Set<string>();
    const list = [...(p.sources || []), ...extra].filter((s: any) => {
      const key = `${s.name || ""}|${s.url || ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return `<div class="ii-sources">${list.map((s: any) => `${s.url ? `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>` : `<span>${esc(s.name)}</span>`} <i>${esc(s.status || "")}${s.fetchedAt ? ` · ${esc(fmtTime(s.fetchedAt))}` : ""}${s.role ? ` · ${esc(s.role)}` : ""}</i>`).join("")}</div>`;
  };

  const dealFactsHtml = (d: Deal) => kv([
    ["Stage", `<span class="ii-st ii-st-${stageCls(d.stage)}">${esc(d.stageLabel)}</span>`],
    ["Ticker", esc(d.ticker || "Not published")],
    ["Exchange", esc(d.exchange || "Not published")],
    ["Country", esc(d.country || "Not published")],
    ["Board", esc(d.marketType || "Mainboard")],
    ["Industry", esc(d.industry || "Not published in feed")],
    ["Price band", esc(d.priceText || "Not announced")],
    ["Issue size", d.offerValue != null ? `${esc(fmtMoney(d.offerValue, d.currency))}${d.offerValueEstimated ? " (estimated by feed: shares × band high)" : ""}` : "Not published"],
    ["Shares offered", d.shares != null ? esc(fmtNum(d.shares, 0)) : "Not published"],
    ["Open date", esc(fmtDate(d.openDate))],
    ["Close date", esc(fmtDate(d.closeDate))],
    ["Listing / priced date", esc(fmtDate(d.listingDate))],
    ["Expected date", esc(fmtDate(d.expectedDate))],
    ["Filed date", esc(fmtDate(d.filedDate))],
    ["Issue type", esc(d.issueType || "Not published in feed")],
    ["Subscription (latest)", d.subscription != null ? `${esc(fmtNum(d.subscription))}× (delayed NSE snapshot)` : "Not published"],
    ["Official link", d.sourceUrl ? `<a class="ii-link" href="${esc(safeUrl(d.sourceUrl))}" target="_blank" rel="noopener noreferrer">${esc(d.source || "Provider page")} ↗</a>` : "Not available"],
    ["Personal tags", (tags[d.id] || []).length ? (tags[d.id] || []).map((t) => esc(t)).join(", ") : "None"],
  ]);

  const renderProfilePane = () => {
    const host = pane("profile");
    host.innerHTML = withProfile("Reading issue details, company records, financials, documents and ownership links.", (p) => {
      const d: Deal = p.deal;
      const c = p.company;
      const links = [
        ["subscription", "Subscription analytics"], ["fundamentals", "Financials & valuation"], ["ownership", "Ownership & institutions"],
        ["performance", "Listing performance"], ["risk", "Risk & documents"], ["score", "Intelligence score"], ["ai", "Ask the AI analyst"],
      ];
      return `
        ${statusLine(p)}
        <div class="ii-card">${cardHead("1 · IPO Overview", d.stageLabel, "green")}${dealFactsHtml(d)}
          <div class="ii-actions">${universeButton(p)}<button type="button" class="ii-btn" data-ii-act="compare-toggle" data-id="${esc(d.id)}">${compareIds.includes(d.id) ? "IN COMPARE" : "ADD TO COMPARE"}</button><button type="button" class="ii-btn" data-ii-act="watch-toggle" data-id="${esc(d.id)}">${watchIds.includes(d.id) ? "SAVED" : "SAVE IPO"}</button></div>
        </div>
        <div class="ii-card">${cardHead("2 · Issue Details", "FROM IPO FEED")}${kv([
          ["Price band", esc(p.issue.priceBand)],
          ["Issue size", p.issue.issueSize != null ? `${esc(fmtMoney(p.issue.issueSize, d.currency))}${p.issue.issueSizeEstimated ? " (estimated by feed)" : ""}` : "Not published"],
          ["Fresh issue vs OFS", esc(p.issue.freshVsOfs.text || "Not published in feed")],
          ["Lot size", esc(p.issue.lotSize.note)],
          ["Registrar", esc(p.issue.registrar.note)],
          ["Fresh / OFS note", esc(p.issue.freshVsOfs.note)],
          ["Official links", (p.issue.officialLinks || []).map((l: any) => `<a class="ii-link" href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${esc(l.name)} ↗</a>`).join(" ") || "Not available"],
        ])}</div>
        <div class="ii-card">${cardHead("3 · Company Profile", c.status === "connected" ? (c.registry ? `LIVE · ${c.registry}` : "LIVE") : "NO LISTED RECORD", c.status === "connected" ? "green" : "amber")}
          ${kv([
            ["Company", esc(c.name)],
            ["Legal name", esc(c.legalName)],
            ["Ticker / exchange", esc(`${c.ticker || "—"} · ${c.exchange || "—"}`)],
            ["Headquarters", esc(c.hq || "Not published in connected data")],
            ["Sector (SEC SIC)", esc(c.sector || "Not published")],
            ["Entity type / category", esc(c.entityType || "Not published")],
            ["Jurisdiction", esc(c.jurisdiction || "Not published")],
            ["GLEIF LEI", esc(c.lei || "Not matched")],
            ["Website", c.website && safeUrl(c.website) ? `<a class="ii-link" href="${esc(safeUrl(c.website))}" target="_blank" rel="noopener noreferrer">${esc(c.website)} ↗</a>` : "Not published"],
            ["Related company record", universeButton(p)],
          ])}
          ${c.description ? `<p class="ii-bodytext">${esc(c.description.slice(0, 900))}${c.description.length > 900 ? "…" : ""}</p>` : `<p class="ii-muted">${esc(c.note)}</p>`}
        </div>
        <div class="ii-card">${cardHead("Jump to research area", "SECTIONS 4–12")}<div class="ii-jump">${links.map(([id, label]) => `<button type="button" class="ii-btn" data-ii-act="tab" data-tab="${id}">${esc(label)}</button>`).join("")}</div></div>
        ${sourcesList(p)}
        <p class="ii-msg" data-ii-msg aria-live="polite">${esc(msg)}</p>`;
    });
  };

  const finRow = (label: string, v: Flow, currency: string, note = "") => `<tr><td>${esc(label)}</td><td>${v && v.value != null ? esc(fmtMoney(v.value, currency)) : "<i>Not available</i>"}</td><td>${v && v.fy ? `FY ${esc(String(v.fy))}${v.end ? ` · ${esc(fmtDate(v.end))}` : ""}` : note || "—"}</td></tr>`;

  const renderFundamentals = () => {
    const host = pane("fundamentals");
    host.innerHTML = withProfile("Reading annual statements, history and valuation inputs.", (p) => {
      const f = p.financials || {};
      const cur = f.currency || p.deal.currency || "";
      const val = p.valuation || {};
      const hist: any[] = p.financialHistory || [];
      const finTable = f.available
        ? `<div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Annual figure</th><th>Latest reported</th><th>Period</th></tr></thead><tbody>
            ${finRow("Revenue", f.revenue, cur)}${finRow("Gross profit", f.grossProfit, cur)}${finRow("Operating income", f.operatingIncome, cur)}${finRow("Net income", f.netIncome, cur)}${finRow("Diluted EPS", f.epsDiluted, cur)}${finRow("Dividends per share", f.dividendsPerShare, cur)}${finRow("Total assets", f.totalAssets, cur)}${finRow("Total liabilities", f.totalLiabilities, cur)}${finRow("Shareholders' equity", f.stockholdersEquity, cur)}${finRow("Cash & equivalents", f.cash, cur)}${finRow("Free cash flow", f.freeCashFlow, cur)}${finRow("Shares outstanding", f.shares, cur)}
          </tbody></table></div><p class="ii-muted">Source: ${esc(f.provider || f.source || "connected source")} · reporting currency ${esc(cur || "n/a")} · latest annual figures. Missing rows are not estimated.</p>`
        : empty("FINANCIAL STATEMENTS NOT AVAILABLE", esc(f.error || "No connected source returned financial statements for this company."));
      const histRows = hist.length
        ? `<div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Period</th><th>Revenue</th><th>Net income</th><th>Total assets</th><th>Equity</th></tr></thead><tbody>${hist.map((h: any) => `<tr><td>FY ${esc(String(h.fy || (h.end || "").slice(0, 4)))} <span class="ii-dim">${esc(h.end || "")}</span></td><td>${h.revenue != null ? esc(fmtMoney(h.revenue, cur)) : "—"}</td><td>${h.netIncome != null ? esc(fmtMoney(h.netIncome, cur)) : "—"}</td><td>${h.totalAssets != null ? esc(fmtMoney(h.totalAssets, cur)) : "—"}</td><td>${h.stockholdersEquity != null ? esc(fmtMoney(h.stockholdersEquity, cur)) : "—"}</td></tr>`).join("")}</tbody></table></div>`
        : `<p class="ii-muted">Multi-year history is not available from the connected sources for this company.</p>`;
      const growth = (() => {
        const r = hist.filter((h: any) => typeof h.revenue === "number");
        const n = hist.filter((h: any) => typeof h.netIncome === "number");
        const out: string[] = [];
        if (r.length >= 2 && r[1].revenue) out.push(`Revenue growth ${r[1].fy} → ${r[0].fy}: ${(((r[0].revenue - r[1].revenue) / Math.abs(r[1].revenue)) * 100).toFixed(1)}%`);
        if (n.length >= 2 && n[1].netIncome) out.push(`Net income growth ${n[1].fy} → ${n[0].fy}: ${(((n[0].netIncome - n[1].netIncome) / Math.abs(n[1].netIncome)) * 100).toFixed(1)}%`);
        return out.length ? `<ul class="ii-list">${out.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="ii-muted">Year-over-year growth needs two annual periods. Fewer years are available, so no growth is shown.</p>`;
      })();
      const valRow = (label: string, obj: any, fmt: (v: number) => string) => `<tr><td>${esc(label)}</td><td>${obj && obj.value != null ? esc(fmt(obj.value)) : obj && obj.note ? `<i>${esc(obj.note)}</i>` : "<i>Not available</i>"}</td><td>${obj && obj.basis ? esc(obj.basis) : "—"}${obj && obj.estimate ? " · estimate" : ""}</td></tr>`;
      return `
        ${statusLine(p)}
        <div class="ii-card">${cardHead("4 · Financial Analysis", f.available ? `LIVE · ${f.provider || "SOURCE"}` : "UNAVAILABLE", f.available ? "green" : "amber")}${finTable}</div>
        <div class="ii-card">${cardHead("Revenue & profit history", hist.length ? `${hist.length} PERIODS` : "NO HISTORY")}${histRows}${growth}</div>
        <div class="ii-card">${cardHead("5 · Valuation Analysis", "CALCULATED")}
          <div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Measure</th><th>Value</th><th>Basis</th></tr></thead><tbody>
            ${valRow("Issue price", val.issuePrice, (v) => `${fmtNum(v)} ${val.currency || ""}`)}
            ${valRow("Issue market capitalisation", val.issueMarketCap, (v) => fmtMoney(v, val.currency))}
            ${valRow("P/E at issue", val.peAtIssue, (v) => `${v.toFixed(1)}×`)}
            ${valRow("P/B at issue", val.pbAtIssue, (v) => `${v.toFixed(2)}×`)}
            ${valRow("Enterprise value at issue", val.ev, (v) => fmtMoney(v, val.currency))}
            ${valRow("EV / Sales at issue", val.evSales, (v) => `${v.toFixed(2)}×`)}
            ${valRow("EV / EBITDA", val.ebitdaMultiple, (v) => `${v.toFixed(1)}×`)}
          </tbody></table></div>
          <p class="ii-muted">Peer valuation comparison: ${esc(val.peerComparison ? val.peerComparison.note : "not available")}</p>
          <ul class="ii-list">${(val.notes || []).map((n: string) => `<li>${esc(n)}</li>`).join("")}</ul>
        </div>
        <div class="ii-card">${cardHead("Industry & peers", "NOT IN FEED", "amber")}<p class="ii-muted">Industry labels, peer sets and peer multiples are not published in the connected IPO feeds. Use Company Universe and the company's official DRHP/RHP for peer comparison.</p></div>
        ${sourcesList(p)}`;
    });
  };

  /* ---------------- chart helpers ---------------- */

  const SUB_LINE = [
    { key: "total", label: "Total", color: "#00E676" },
    { key: "retail", label: "Retail", color: "#5FBCFF" },
    { key: "qib", label: "QIB", color: "#FFB74D" },
    { key: "nii", label: "NII", color: "#C792EA" },
    { key: "employee", label: "Employee", color: "#9AA4AD" },
    { key: "shareholder", label: "Shareholder", color: "#FF8A8A" },
  ];
  const PERF_RANGES: [string, number][] = [["1M", 31], ["3M", 92], ["6M", 183], ["1Y", 366], ["ALL", 0]];
  const MS_LABEL: Record<string, string> = { completed: "COMPLETED", upcoming: "UPCOMING", delayed: "DELAYED", cancelled: "CANCELLED", unavailable: "UNAVAILABLE" };
  const CAL_TYPE_LABEL: Record<string, string> = { opening: "Open", closing: "Close", filing: "File", listing: "List", withdrawn: "Wdrn" };
  const todayStr = () => new Date().toISOString().slice(0, 10);
  const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const monthAdd = (month: string, delta: number) => {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  };
  const weekStartOf = (iso: string) => addDays(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));
  const signed = (v: number | null | undefined, digits = 2) => (v == null || !Number.isFinite(Number(v)) ? "—" : `${Number(v) >= 0 ? "+" : "−"}${fmtNum(Math.abs(Number(v)), digits)}%`);
  const signedAbs = (v: number | null | undefined, cur = "") => (v == null || !Number.isFinite(Number(v)) ? "—" : `${Number(v) >= 0 ? "+" : "−"}${fmtNum(Math.abs(Number(v)))}${cur ? ` ${cur}` : ""}`);
  const chartW = () => ((section.getBoundingClientRect().width || 720) < 600 ? 360 : 720);
  const niceTicks = (min: number, max: number, count = 4): number[] => {
    if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
    if (min === max) {
      const pad = Math.abs(min) * 0.05 || 1;
      min -= pad;
      max += pad;
    }
    const raw = (max - min) / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const norm = raw / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
    const start = Math.floor(min / step) * step;
    const end = Math.ceil(max / step) * step;
    const out: number[] = [];
    for (let v = start; v <= end + step * 0.001; v += step) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  };

  /* ---------------- interactive subscription chart ---------------- */

  const subChartCard = (p: Profile, s: any): string => {
    const hist: any[] = Array.isArray(s.history) ? s.history : [];
    const openDate = s.openDate || p.deal.openDate || "";
    const head = cardHead("Interactive subscription chart · day-wise multiple", hist.length ? `${hist.length} STORED DAY${hist.length === 1 ? "" : "S"}` : "NO DAILY SNAPSHOTS", hist.length ? "green" : "amber");
    const meta = `<p class="ii-muted">X-axis: IPO subscription day (Day 1 = opening day${openDate ? `, ${esc(openDate)}` : ""}). Y-axis: subscription multiple (times subscribed, ×). Source: ${esc(s.source || "NSE India issue information")} · last updated ${esc(fmtTime(s.fetchedAt || ""))}. Values are delayed NSE snapshots. Missing days are gaps in the line, not interpolated values.</p>`;
    if (!hist.length) {
      return `<div class="ii-card">${head}${meta}${empty("DAY-WISE SUBSCRIPTION CHART UNAVAILABLE", esc(s.historyNote || "No stored daily snapshots are available for this IPO."))}</div>`;
    }
    const dayOf = (h: any, i: number): number => {
      if (h.day != null && Number.isFinite(Number(h.day)) && Number(h.day) >= 1) return Number(h.day);
      if (openDate && /^\d{4}-\d{2}-\d{2}$/.test(String(h.date || ""))) {
        const d = Math.round((Date.parse(`${h.date}T00:00:00Z`) - Date.parse(`${openDate}T00:00:00Z`)) / 86400000) + 1;
        if (d >= 1) return d;
      }
      return i + 1;
    };
    const rows = hist.map((h, i) => ({ ...h, dayIndex: dayOf(h, i) })).sort((a, b) => a.dayIndex - b.dayIndex || String(a.date).localeCompare(String(b.date)));
    const defs = SUB_LINE.map((x) => {
      const vals = rows.map((r) => (r[x.key] == null || !Number.isFinite(Number(r[x.key])) ? null : Number(r[x.key])));
      return { ...x, get: (r: any) => (r[x.key] == null || !Number.isFinite(Number(r[x.key])) ? null : Number(r[x.key])), has: vals.some((v) => v != null), values: vals.filter((v) => v != null) as number[] };
    }).filter((x) => x.has);
    const on = (key: string) => subSeriesOn[key] !== false;
    const visible = defs.filter((d) => on(d.key));
    const legend = `<div class="ii-legend" role="group" aria-label="Subscription series visibility">${defs.map((d) => `<button type="button" class="ii-legend-btn${on(d.key) ? " is-on" : ""}" data-ii-act="sub-series-toggle" data-series="${d.key}" aria-pressed="${on(d.key)}"><i style="background:${d.color}"></i>${esc(d.label)}</button>`).join("")}</div>`;
    const summary = (() => {
      const latest = rows[rows.length - 1];
      const tiles: [string, string][] = [];
      tiles.push(["Total (latest stored)", s.total != null ? `${fmtNum(s.total)}×` : latest && latest.total != null ? `${fmtNum(latest.total)}×` : "Not published"]);
      for (const c of s.categories || []) if (c.value != null) tiles.push([c.name, `${fmtNum(c.value)}×`]);
      if (s.consolidated && s.consolidated.available && s.consolidated.total != null) tiles.push(["NSE + BSE total", `${fmtNum(s.consolidated.total)}×`]);
      if (latest) tiles.push(["Latest snapshot", `${esc(String(latest.date || ""))}${latest.fetchedAt ? ` · ${esc(fmtTime(latest.fetchedAt))}` : ""}`]);
      return `<div class="ii-stats">${tiles.map(([k, v]) => `<div class="ii-stat"><b>${esc(v)}</b><i>${esc(k)}</i></div>`).join("")}</div>`;
    })();
    if (!visible.length) {
      return `<div class="ii-card">${head}${legend}<p class="ii-muted">All series are hidden. Turn a series on to draw it.</p>${summary}${meta}</div>`;
    }
    const allVals = visible.flatMap((d) => d.values);
    const maxV = allVals.length ? Math.max(...allVals) : 1;
    const W = chartW();
    const narrow = W < 560;
    const H = narrow ? 236 : 286;
    const padL = narrow ? 38 : 48;
    const padR = 14;
    const padT = 16;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const minDay = Math.min(...rows.map((r) => r.dayIndex));
    const maxDay = Math.max(...rows.map((r) => r.dayIndex));
    const spanDay = maxDay - minDay;
    const xS = (d: number) => (spanDay === 0 ? padL + plotW / 2 : padL + ((d - minDay) / spanDay) * plotW);
    const yTicks = niceTicks(0, maxV, narrow ? 3 : 4);
    const yMax = Math.max(maxV, yTicks[yTicks.length - 1] || 1);
    const yS = (v: number) => padT + plotH - (v / yMax) * plotH;
    const xTicks: number[] = [];
    const xStep = Math.max(1, Math.ceil((spanDay || 1) / (narrow ? 4 : 6)));
    for (let d = minDay; d <= maxDay; d += xStep) xTicks.push(d);
    if (xTicks[xTicks.length - 1] !== maxDay) xTicks.push(maxDay);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Subscription multiple by day for ${p.deal.name}`)}">`;
    for (const t of yTicks) svg += `<line x1="${padL}" x2="${W - padR}" y1="${yS(t).toFixed(1)}" y2="${yS(t).toFixed(1)}" stroke="rgba(191,197,202,0.12)" stroke-width="1" /><text x="${padL - 6}" y="${(yS(t) + 3).toFixed(1)}" text-anchor="end" font-size="${narrow ? 9 : 10}" fill="#8b949b">${esc(fmtNum(t, 1))}×</text>`;
    for (const d of xTicks) svg += `<text x="${xS(d).toFixed(1)}" y="${H - 14}" text-anchor="middle" font-size="${narrow ? 9 : 10}" fill="#8b949b">D${d}</text>`;
    for (const def of visible) {
      const segs: { x: number; y: number }[][] = [];
      let cur: { x: number; y: number }[] = [];
      let prev: number | null = null;
      for (const r of rows) {
        const raw = def.get(r);
        if (raw == null) {
          if (cur.length) {
            segs.push(cur);
            cur = [];
          }
          prev = null;
          continue;
        }
        if (prev != null && r.dayIndex - prev > 1) {
          if (cur.length) {
            segs.push(cur);
            cur = [];
          }
        }
        cur.push({ x: xS(r.dayIndex), y: yS(raw) });
        prev = r.dayIndex;
      }
      if (cur.length) segs.push(cur);
      for (const seg of segs) {
        if (seg.length >= 2) svg += `<polyline points="${seg.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${def.color}" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" />`;
        for (const pt of seg) svg += `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="2.7" fill="${def.color}" />`;
      }
    }
    svg += `<line x1="${padL}" x2="${W - padR}" y1="${padT + plotH}" y2="${padT + plotH}" stroke="rgba(191,197,202,0.25)" stroke-width="1" /></svg>`;
    const chartId = `sub-${p.deal.id}`;
    chartModels.set(chartId, {
      W,
      cols: rows.map((r) => ({
        x: xS(r.dayIndex),
        day: r.dayIndex,
        date: r.date || "",
        values: visible.map((d) => ({ label: d.label, color: d.color, raw: d.get(r) })),
      })),
      tip: (c: any) => `<b>${esc(c.date)} · Day ${c.day}</b>${c.values.map((v: any) => `<span><i style="background:${v.color}"></i>${esc(v.label)}: <b>${v.raw == null ? "—" : `${fmtNum(v.raw)}×`}</b></span>`).join("")}`,
    });
    const detailRows = rows.map((r) => `<tr><td>Day ${r.dayIndex}</td><td>${esc(String(r.date || "—"))}</td><td>${r.total != null ? `${esc(fmtNum(r.total))}×` : "—"}</td><td>${r.qib != null ? `${esc(fmtNum(r.qib))}×` : "—"}</td><td>${r.nii != null ? `${esc(fmtNum(r.nii))}×` : "—"}</td><td>${r.retail != null ? `${esc(fmtNum(r.retail))}×` : "—"}</td><td>${r.employee != null ? `${esc(fmtNum(r.employee))}×` : "—"}</td><td>${r.shareholder != null ? `${esc(fmtNum(r.shareholder))}×` : "—"}</td></tr>`).join("");
    const details = `<details class="ii-details"><summary>Expand day-wise subscription details (${rows.length} day${rows.length === 1 ? "" : "s"})</summary><div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Day</th><th>Date</th><th>Total</th><th>QIB</th><th>NII</th><th>Retail</th><th>Employee</th><th>Shareholder</th></tr></thead><tbody>${detailRows}</tbody></table></div><p class="ii-muted">Each row is one stored NSE snapshot (India time). “—” means the category was not published that day; it is not estimated.</p></details>`;
    return `<div class="ii-card">${head}${legend}<div class="ii-fchart" data-chart-id="${esc(chartId)}">${svg}<div class="ii-chart-tip" hidden></div></div><p class="ii-muted">Tap or hover a day to see each visible series. A line breaks when a day is missing or a category value is not published; no value is interpolated.</p>${summary}${details}${meta}<p class="ii-muted">${esc(s.chartNote || s.historyNote || "")}</p></div>`;
  };

  /* ---------------- interactive listing performance chart ---------------- */

  const perfChartCard = (p: Profile, pf: any): string => {
    const cur = pf.currency || p.deal.currency || "";
    const head = cardHead("Interactive listing performance chart", pf.available ? "DELAYED DAILY · YAHOO FINANCE" : "UNAVAILABLE", pf.available ? "green" : "amber");
    const basic = (body: string) => `<div class="ii-card">${head}${body}</div>`;
    if (!pf || !pf.available || !Array.isArray(pf.series) || !pf.series.length) {
      return basic(empty("LISTING PERFORMANCE CHART UNAVAILABLE", esc((pf && pf.note) || "No reliable market price source is available for this IPO yet.")));
    }
    const bars = (pf.series as any[])
      .map((b) => ({ t: String(b.t), h: b.h != null ? Number(b.h) : Number(b.c), l: b.l != null ? Number(b.l) : Number(b.c), c: Number(b.c) }))
      .filter((b) => Number.isFinite(b.c) && /^\d{4}-\d{2}-\d{2}$/.test(b.t));
    if (!bars.length) return basic(empty("LISTING PERFORMANCE CHART UNAVAILABLE", "No daily price bars were returned for this listing."));
    const lastDate = bars[bars.length - 1].t;
    const spanDays = (PERF_RANGES.find(([k]) => k === perfRange) || PERF_RANGES[PERF_RANGES.length - 1])[1];
    const cutoff = spanDays ? addDays(lastDate, -spanDays) : "";
    let view = cutoff ? bars.filter((b) => b.t >= cutoff) : bars.slice();
    if (!view.length) view = bars.slice();
    const issuePrice = pf.issuePrice ?? null;
    const benchSeries: { t: string; c: number }[] = pf.benchmark && Array.isArray(pf.benchmark.series) ? pf.benchmark.series.filter((x: any) => Number.isFinite(Number(x.c))) : [];
    const benchStart = pf.benchmark && pf.benchmark.startClose != null ? Number(pf.benchmark.startClose) : benchSeries.length ? Number(benchSeries[0].c) : null;
    const benchAt = (date: string): number | null => {
      let hit: number | null = null;
      for (const b of benchSeries) {
        if (b.t <= date) hit = Number(b.c);
        else break;
      }
      return hit;
    };
    const canBench = Boolean(pf.benchmark && benchSeries.length > 1 && benchStart && issuePrice != null && perfShowBenchmark);
    const benchVal = (date: string): number | null => {
      if (!canBench) return null;
      const b = benchAt(date);
      return b == null || !benchStart || issuePrice == null ? null : (Number(issuePrice) * b) / benchStart;
    };
    const W = chartW();
    const narrow = W < 560;
    const H = narrow ? 250 : 300;
    const padL = narrow ? 42 : 54;
    const padR = 14;
    const padT = 18;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const vals: number[] = [];
    for (const b of view) {
      vals.push(b.c, b.h, b.l);
      const bv = benchVal(b.t);
      if (bv != null) vals.push(bv);
    }
    if (issuePrice != null) vals.push(Number(issuePrice));
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const padRng = (hi - lo) * 0.06 || Math.abs(hi) * 0.02 || 1;
    const yTicks = niceTicks(lo - padRng, hi + padRng, narrow ? 3 : 5);
    const yMin = Math.min(yTicks[0] ?? lo, lo - padRng);
    const yMax = Math.max(yTicks[yTicks.length - 1] ?? hi, hi + padRng);
    const n = view.length;
    const xS = (i: number) => (n <= 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW);
    const yS = (v: number) => padT + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;
    const money = (v: number | null | undefined) => (v == null || !Number.isFinite(Number(v)) ? "—" : `${fmtNum(Number(v))}${cur ? ` ${cur}` : ""}`);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Listing price performance for ${p.deal.name}`)}">`;
    svg += `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="rgba(3,5,5,0.45)" />`;
    for (const t of yTicks) svg += `<line x1="${padL}" x2="${W - padR}" y1="${yS(t).toFixed(1)}" y2="${yS(t).toFixed(1)}" stroke="rgba(191,197,202,0.12)" stroke-width="1" /><text x="${padL - 6}" y="${(yS(t) + 3).toFixed(1)}" text-anchor="end" font-size="${narrow ? 9 : 10}" fill="#8b949b">${esc(fmtNum(t, 2))}</text>`;
    const xIdx = Array.from(new Set([0, Math.floor((n - 1) / 2), n - 1]));
    for (const i of xIdx) svg += `<text x="${xS(i).toFixed(1)}" y="${H - 14}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}" font-size="${narrow ? 9 : 10}" fill="#8b949b">${esc(view[i].t)}</text>`;
    if (issuePrice != null) {
      const y = yS(Number(issuePrice));
      svg += `<line x1="${padL}" x2="${W - padR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#BFC5CA" stroke-width="1.2" stroke-dasharray="5 4" /><text x="${W - padR - 2}" y="${(y - 5).toFixed(1)}" text-anchor="end" font-size="${narrow ? 9 : 10}" fill="#BFC5CA">Issue ${esc(fmtNum(Number(issuePrice)))}</text>`;
    }
    const listingBar = bars.find((b) => b.t === pf.listingDate);
    if (listingBar && view[0].t <= listingBar.t) {
      const i = view.findIndex((b) => b.t === listingBar.t);
      if (i >= 0) {
        const x = xS(i);
        svg += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${yS(listingBar.h).toFixed(1)}" y2="${yS(listingBar.l).toFixed(1)}" stroke="#5FBCFF" stroke-width="2" /><line x1="${(x - 5).toFixed(1)}" x2="${(x + 5).toFixed(1)}" y1="${yS(listingBar.h).toFixed(1)}" y2="${yS(listingBar.h).toFixed(1)}" stroke="#5FBCFF" stroke-width="2" /><line x1="${(x - 5).toFixed(1)}" x2="${(x + 5).toFixed(1)}" y1="${yS(listingBar.l).toFixed(1)}" y2="${yS(listingBar.l).toFixed(1)}" stroke="#5FBCFF" stroke-width="2" /><circle cx="${x.toFixed(1)}" cy="${yS(listingBar.c).toFixed(1)}" r="3.2" fill="#5FBCFF" /><text x="${Math.min(W - padR - 2, x + 7).toFixed(1)}" y="${(yS(listingBar.h) - 6).toFixed(1)}" font-size="${narrow ? 9 : 10}" fill="#8fd0ff" text-anchor="${narrow && x > W * 0.62 ? "end" : "start"}">H ${esc(fmtNum(listingBar.h))} / L ${esc(fmtNum(listingBar.l))}</text>`;
      }
    }
    if (canBench) {
      const segsB: { t: string; x: number; y: number }[] = [];
      for (let i = 0; i < n; i++) {
        const bv = benchVal(view[i].t);
        if (bv != null) segsB.push({ t: view[i].t, x: xS(i), y: yS(bv) });
      }
      if (segsB.length >= 2) svg += `<polyline points="${segsB.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ")}" fill="none" stroke="#FFB74D" stroke-width="1.5" stroke-dasharray="4 3" stroke-linejoin="round" />`;
    }
    if (n >= 2) svg += `<polyline points="${view.map((b, i) => `${xS(i).toFixed(1)},${yS(b.c).toFixed(1)}`).join(" ")}" fill="none" stroke="#00E676" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />`;
    svg += `<circle cx="${xS(n - 1).toFixed(1)}" cy="${yS(view[n - 1].c).toFixed(1)}" r="3.2" fill="#00E676" /></svg>`;
    const chartId = `perf-${p.deal.id}`;
    chartModels.set(chartId, {
      W,
      cols: view.map((b, i) => {
        const chg = issuePrice != null ? b.c - Number(issuePrice) : null;
        const chgPct = issuePrice ? (chg! / Number(issuePrice)) * 100 : null;
        const bv = benchVal(b.t);
        const bChgPct = bv != null && issuePrice ? ((bv - Number(issuePrice)) / Number(issuePrice)) * 100 : null;
        return { x: xS(i), t: b.t, h: b.h, l: b.l, c: b.c, chg, chgPct, bv, bChgPct };
      }),
      tip: (c: any) => `<b>${esc(c.t)}</b><span>Close: <b>${esc(money(c.c))}</b></span><span>High / low: ${esc(money(c.h))} / ${esc(money(c.l))}</span><span>vs issue: <b>${esc(signedAbs(c.chg, cur))} (${esc(signed(c.chgPct))})</b></span>${c.bv != null ? `<span><i style="background:#FFB74D"></i>Benchmark rebased: ${esc(money(c.bv))} (${esc(signed(c.bChgPct))})</span>` : ""}`,
    });
    const rangeBtns = `<div class="ii-legend" role="group" aria-label="Chart date range">${PERF_RANGES.map(([k]) => `<button type="button" class="ii-legend-btn${perfRange === k ? " is-on" : ""}" data-ii-act="perf-range" data-range="${k}" aria-pressed="${perfRange === k}">${k === "ALL" ? "Since listing" : k}</button>`).join("")}${pf.benchmark && benchSeries.length > 1 ? `<button type="button" class="ii-legend-btn${canBench ? " is-on" : ""}" data-ii-act="perf-bench-toggle" aria-pressed="${canBench}"><i style="background:#FFB74D"></i>${esc(pf.benchmark.name || "Benchmark")}</button>` : ""}</div>`;
    const stats: [string, string][] = [
      ["Issue price · official published band midpoint", money(pf.issuePrice)],
      ["Listing price · first daily close (delayed)", money(pf.listingPrice)],
      ["Listing-day high / low (delayed)", `${fmtNum(pf.listingHigh)} / ${fmtNum(pf.listingLow)}${cur ? ` ${cur}` : ""}`],
      ["Listing gain/loss (vs issue)", `${signedAbs(pf.listingGainAbs, cur)} · ${signed(pf.listingGainPct)}`],
      ["Latest price (delayed)", `${money(pf.currentPrice)} · ${fmtDate(pf.currentDate)}`],
      ["Change since issue", `${signedAbs(pf.sinceListingAbs, cur)} · ${signed(pf.sinceListingPct)}`],
      ["Change since listing close", `${signedAbs(pf.sinceListingPriceAbs, cur)} · ${signed(pf.sinceListingPricePct)}`],
      ["Benchmark (delayed daily)", pf.benchmark ? `${pf.benchmark.name} ${signed(pf.benchmark.returnPct)} from ${fmtDate(pf.benchmark.from)} · vs benchmark ${signed(pf.relativeToBenchmarkPct)}` : "Unavailable"],
    ];
    const legendKey = `<p class="ii-chart-key"><span><i style="background:#00E676"></i>Daily close (delayed)</span><span><i style="background:#BFC5CA"></i>Issue price (official)</span><span><i style="background:#5FBCFF"></i>Listing day high/low & close</span>${canBench ? `<span><i style="background:#FFB74D"></i>${esc(pf.benchmark.name)} rebased to issue price</span>` : ""}</p>`;
    const kinds = pf.priceKinds || {};
    const body = `${rangeBtns}<div class="ii-fchart" data-chart-id="${esc(chartId)}">${svg}<div class="ii-chart-tip" hidden></div></div>${legendKey}<div class="ii-stats">${stats.map(([k, v]) => `<div class="ii-stat"><b>${esc(v)}</b><i>${esc(k)}</i></div>`).join("")}</div><p class="ii-muted">Date range: ${esc(perfRange === "ALL" ? "since listing (all loaded daily bars)" : `last ${perfRange} of loaded daily bars`)}, ${view.length} of ${bars.length} bars shown · price as of ${esc(fmtTime(pf.asOf || ""))} · source: ${esc(pf.source || "Yahoo Finance chart API")} · currency ${esc(cur || "n/a")}. Entries are historical/delayed daily data and not a live quote.</p><ul class="ii-list">${[pf.priceKinds && kinds.issuePrice, kinds.listingPrice, kinds.listingHighLow, kinds.marketPrices, kinds.benchmark, `Price data status: ${pf.priceStatusLabel || "delayed daily data"}.`, ...(pf.notes || [])].filter(Boolean).map((x: string) => `<li>${esc(x)}</li>`).join("")}</ul>`;
    return basic(body);
  };

  const renderSubscription = () => {
    const host = pane("subscription");
    host.innerHTML = withProfile("Reading NSE category-wise bid details and stored daily snapshots.", (p) => {
      const ex = extraCache.get(`${p.deal.id}:subscription`);
      if (!ex && !extraLoading.has(`${p.deal.id}:subscription`)) ensureExtra(p.deal.id, "subscription");
      const s = (ex && ex.subscription) || p.subscription || {};
      const exErr = extraErrors.get(`${p.deal.id}:subscription`);
      const cats: any[] = s.categories || [];
      const cons = s.consolidated || { available: false, categories: [] };
      const hist: any[] = s.history || [];
      const catTable = `<div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Category</th><th>Shares offered</th><th>Shares bid for</th><th>Times subscribed</th><th>Basis</th></tr></thead><tbody>${cats.map((c: any) => `<tr><td>${esc(c.name)}</td><td>${c.sharesOffered != null ? esc(fmtNum(c.sharesOffered, 0)) : "—"}</td><td>${c.sharesBid != null ? esc(fmtNum(c.sharesBid, 0)) : "—"}</td><td>${c.value != null ? esc(fmtNum(c.value)) + "×" : "—"}</td><td>${esc(c.note || "")}</td></tr>`).join("")}</tbody></table></div>`;
      const consTable = cons.available
        ? `<div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Consolidated category (NSE + BSE)</th><th>Shares offered</th><th>Shares bid for</th><th>Times subscribed</th></tr></thead><tbody>${(cons.categories || []).map((c: any) => `<tr><td>${esc(c.name)}</td><td>${c.sharesOffered != null ? esc(fmtNum(c.sharesOffered, 0)) : "—"}</td><td>${c.sharesBid != null ? esc(fmtNum(c.sharesBid, 0)) : "—"}</td><td>${c.value != null ? esc(fmtNum(c.value)) + "×" : "—"}</td></tr>`).join("")}</tbody></table></div>`
        : `<p class="ii-muted">Consolidated NSE + BSE category figures were not returned for this issue.</p>`;
      const histTable = hist.length
        ? `<div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Date (India time)</th><th>Total</th><th>QIB</th><th>NII</th><th>Retail</th><th>Employee</th><th>Consolidated total</th></tr></thead><tbody>${hist.map((h: any) => `<tr><td>${esc(h.date)}</td><td>${h.total != null ? esc(fmtNum(h.total)) + "×" : "—"}</td><td>${h.qib != null ? esc(fmtNum(h.qib)) + "×" : "—"}</td><td>${h.nii != null ? esc(fmtNum(h.nii)) + "×" : "—"}</td><td>${h.retail != null ? esc(fmtNum(h.retail)) + "×" : "—"}</td><td>${h.employee != null ? esc(fmtNum(h.employee)) + "×" : "—"}</td><td>${h.consolidatedTotal != null ? esc(fmtNum(h.consolidatedTotal)) + "×" : "—"}</td></tr>`).join("")}</tbody></table></div>`
        : "";
      return `
        ${statusLine(p)}
        <div class="ii-card">${cardHead("6 · Subscription Intelligence", s.available ? "DELAYED · NSE" : "UNAVAILABLE", s.available ? "green" : "amber")}
          ${s.available ? `<div class="ii-bigstat"><b>${fmtNum(s.total)}×</b><span>Total subscription (${esc(s.unit || "times subscribed")})</span></div><p class="ii-muted">${esc(s.statusLabel)} · fetched ${esc(fmtTime(s.fetchedAt))} · source: ${esc(s.source || "NSE")}</p>` : empty("NO SUBSCRIPTION DATA", esc(s.statusLabel || "Not published in the connected feed."))}
          ${exErr ? `<p class="ii-muted">Fresh NSE snapshot could not be loaded (${esc(exErr)}). Showing the profile snapshot.</p>` : ""}
          <p class="ii-muted">NSE bid details by category (NSE only):</p>
          ${catTable}
          ${s.available ? `<p class="ii-muted">Consolidated bid details (NSE + BSE): ${cons.total != null ? `${esc(fmtNum(cons.total))}× total` : "total not returned"}</p>${consTable}` : ""}
          <p class="ii-muted">${esc(s.comparisonNote || "")}</p>
          ${s.sourceUrl ? `<p class="ii-muted">Official issue page: <a class="ii-link" href="${esc(safeUrl(s.sourceUrl))}" target="_blank" rel="noopener noreferrer">${esc(s.source || "NSE")} ↗</a></p>` : ""}
        </div>
        ${subChartCard(p, s)}
        <div class="ii-card">${cardHead("Day-wise subscription values", hist.length ? `${hist.length} STORED DAY${hist.length === 1 ? "" : "S"}` : "NO DAILY SNAPSHOTS YET")}
          ${histTable}
          <p class="ii-muted">${esc(s.historyNote || "Day-wise subscription history is not available.")}</p>
        </div>
        ${sourcesList(p, ex ? ex.sources || [] : [])}`;
    });
  };

  const renderOwnership = () => {
    const host = pane("ownership");
    host.innerHTML = withProfile("Reading GLEIF control links and ownership disclosures.", (p) => {
      const ex = extraCache.get(`${p.deal.id}:ownership`);
      if (p.ownership && p.ownership.deferred && !ex) {
        ensureExtra(p.deal.id, "ownership");
        const err = extraErrors.get(`${p.deal.id}:ownership`);
        return err ? empty("OWNERSHIP UNAVAILABLE", esc(err)) : empty("LOADING OWNERSHIP…", "Reading GLEIF control links.");
      }
      const o = (ex && ex.ownership) || p.ownership || {};
      const shell = o.available
        ? `<div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Control link</th><th>Entity</th><th>LEI</th><th>Jurisdiction</th><th>Since</th></tr></thead><tbody>
            ${(o.parents || []).map((x: any) => `<tr><td>${esc(x.relation)}</td><td>${esc(x.name)}</td><td>${esc(x.lei)}</td><td>${esc(x.jurisdiction || "—")}</td><td>${esc(x.since || "—")}</td></tr>`).join("")}
            <tr><td><b>Selected company</b></td><td><b>${esc(o.entity.legalName)}</b></td><td>${esc(o.entity.lei)}</td><td>${esc(o.entity.jurisdiction || "—")}</td><td>${esc(o.entity.status || "—")}</td></tr>
            ${(o.children || []).map((x: any) => `<tr><td>Direct subsidiary</td><td>${esc(x.name)}</td><td>${esc(x.lei)}</td><td>${esc(x.jurisdiction || "—")}</td><td>${esc(x.status || "—")}</td></tr>`).join("")}
          </tbody></table></div><p class="ii-muted">${esc(o.matchedBy || "")}${o.childrenTotal > (o.children || []).length ? ` · showing ${o.children.length} of ${o.childrenTotal} direct subsidiaries` : ""} · ${esc(o.note || "")}</p>`
        : empty("NO GLEIF CONTROL LINKS", esc(o.note || "No GLEIF entity match was found."));
      const sh = o.shareholding || { available: false, note: "Shareholding pattern data is not in the connected feeds." };
      const rows = [["Promoter shareholding", "Dilution before/after IPO"], ["Public shareholding", "Pre- and post-IPO holding"], ["Pre-IPO investors", "Institutional and institutional participation"], ["Anchor investors", "Names and allocation"], ["Lock-in periods", "Promoter and investor lock-ins"]].map(([k, d]) => `<tr><td>${esc(k)}</td><td><i>Not available from connected feeds</i></td><td>${esc(d)} — see RHP/exchange filings</td></tr>`).join("");
      return `
        ${statusLine(p)}
        <div class="ii-card">${cardHead("7 · Institutional & Ownership Intelligence", o.available ? "LIVE · GLEIF" : "NO GLEIF MATCH", o.available ? "green" : "amber")}
          <p class="ii-muted">${esc(sh.note)}</p>
          <div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Item</th><th>Value</th><th>Detail</th></tr></thead><tbody>${rows}</tbody></table></div>
        </div>
        <div class="ii-card">${cardHead("GLEIF ownership and subsidiary links", o.available ? `${(o.parents || []).length} PARENT · ${o.childrenTotal} SUBSIDIARY` : "UNAVAILABLE")}${shell}<div class="ii-actions">${universeButton(p, "OPEN OWNERSHIP IN COMPANY UNIVERSE")}</div></div>
        <div class="ii-card">${cardHead("Fresh issue, OFS and use of proceeds", "LIMITS", "amber")}<p class="ii-muted">${esc(p.risk.useOfProceeds)}</p><p class="ii-muted">${esc(p.risk.ofs)}</p></div>
        ${sourcesList(p, ex ? ex.sources || [] : [])}`;
    });
  };

  const renderPerformance = () => {
    const host = pane("performance");
    host.innerHTML = withProfile("Reading daily listing prices and benchmark history.", (p) => {
      const ex = extraCache.get(`${p.deal.id}:performance`);
      if (p.performance && p.performance.deferred && !ex) {
        ensureExtra(p.deal.id, "performance");
        const err = extraErrors.get(`${p.deal.id}:performance`);
        return err ? empty("LISTING PERFORMANCE UNAVAILABLE", esc(err)) : empty("LOADING LISTING PERFORMANCE…", "Reading daily prices and benchmark history from Yahoo Finance.");
      }
      const pf = (ex && ex.performance) || p.performance || {};
      const card = pf.available
        ? `<div class="ii-stats">${[["Issue price", `${fmtNum(pf.issuePrice)} ${pf.currency || ""}`], ["Listing price (first daily close)", `${fmtNum(pf.listingPrice)} ${pf.currency || ""}`], ["Listing gain/loss", pf.listingGainPct != null ? `${pf.listingGainPct >= 0 ? "+" : ""}${fmtNum(pf.listingGainPct)}%` : "—"], ["Current price", `${fmtNum(pf.currentPrice)} ${pf.currency || ""}`], ["Return since issue", pf.sinceListingPct != null ? `${pf.sinceListingPct >= 0 ? "+" : ""}${fmtNum(pf.sinceListingPct)}%` : "—"], ["Return since listing close", pf.sinceListingPricePct != null ? `${pf.sinceListingPricePct >= 0 ? "+" : ""}${fmtNum(pf.sinceListingPricePct)}%` : "—"]].map(([k, v]) => `<div class="ii-stat"><b>${esc(String(v))}</b><i>${esc(String(k))}</i></div>`).join("")}</div>
          ${kv([
            ["Listing date (first bar)", esc(fmtDate(pf.listingDate))],
            ["Listing-day open", esc(fmtNum(pf.listingOpen))],
            ["Listing-day high", esc(fmtNum(pf.listingHigh))],
            ["Listing-day low", esc(fmtNum(pf.listingLow))],
            ["Price data status", esc(pf.priceStatusLabel)],
            ["Price as of", esc(fmtTime(pf.asOf))],
            ["Benchmark", pf.benchmark ? `${esc(pf.benchmark.name)} (${esc(pf.benchmark.symbol)}) ${esc(fmtDate(pf.benchmark.from))} → ${esc(fmtDate(pf.benchmark.to))}: ${pf.benchmark.returnPct != null ? `${pf.benchmark.returnPct >= 0 ? "+" : ""}${fmtNum(pf.benchmark.returnPct)}%` : "—"}` : "Benchmark data unavailable"],
            ["Return vs benchmark (since issue)", pf.relativeToBenchmarkPct != null ? `${pf.relativeToBenchmarkPct >= 0 ? "+" : ""}${fmtNum(pf.relativeToBenchmarkPct)}%` : "Not available"],
          ])}
          <ul class="ii-list">${(pf.notes || []).map((n: string) => `<li>${esc(n)}</li>`).join("")}</ul>`
        : empty("LISTING PERFORMANCE UNAVAILABLE", esc(pf.note || "No reliable market price source is available for this IPO yet."));
      return `
        ${statusLine(p)}
        <div class="ii-card">${cardHead("11 · Listing Performance", pf.available ? "DELAYED · YAHOO DAILY" : "UNAVAILABLE", pf.available ? "green" : "amber")}${card}</div>
        ${perfChartCard(p, pf)}
        <div class="ii-card">${cardHead("Sector and board performance", "NOT IN FEED", "amber")}<p class="ii-muted">IPO performance by sector and SME versus mainboard comparisons need a wider listed-IPO dataset with sector labels. Those fields are not in the connected feeds, so no comparison is drawn. Mainboard US and NSE listings are labelled historical or delayed with the source time shown.</p></div>
        ${sourcesList(p, ex ? ex.sources || [] : [])}`;
    });
  };

  const renderRisk = () => {
    const host = pane("risk");
    host.innerHTML = withProfile("Reading risk indicators and official document links.", (p) => {
      const r = p.risk || {};
      const docs = p.documents || { items: [], note: "" };
      const flags = r.calculatedIndicators || [];
      return `
        ${statusLine(p)}
        <div class="ii-card">${cardHead("9 · Risk Analysis · calculated indicators", "CALCULATED FROM DATA")}
          ${flags.length ? `<div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Severity</th><th>Indicator</th><th>Evidence</th></tr></thead><tbody>${flags.map((f: any) => `<tr><td><span class="ii-sev ii-sev-${esc(f.severity)}">${esc(String(f.severity).toUpperCase())}</span></td><td>${esc(f.label)}</td><td>${esc(f.evidence)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="ii-muted">No calculated risk indicators from the loaded data.</p>`}
          <p class="ii-muted">These are calculated from the loaded figures only. They are not quoted from the DRHP/RHP.</p>
        </div>
        <div class="ii-card">${cardHead("Risk factors from DRHP/RHP text", "NOT EXTRACTED YET", "amber")}
          <p class="ii-muted">${esc(r.extractionNote || "")}</p>
          <div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Risk category</th><th>Status</th><th>Where to read it</th></tr></thead><tbody>${(r.categories || []).map((c: any) => `<tr><td>${esc(c.label)}</td><td><i>Not extracted</i></td><td>${esc(c.where || "DRHP / RHP")}</td></tr>`).join("")}</tbody></table></div>
          <p class="ii-muted">Use of proceeds: ${esc(r.useOfProceeds || "Not published in the connected feed.")}</p>
          <p class="ii-muted">OFS details: ${esc(r.ofs || "Not published in the connected feed.")}</p>
        </div>
        <div class="ii-card">${cardHead("10 · Documents", docs.status === "connected" ? `${docs.items.length} DOCUMENTS` : docs.status === "not-applicable" ? "OFFICIAL PORTALS" : "UNAVAILABLE", docs.status === "unavailable" ? "amber" : "green")}
          <p class="ii-muted">${esc(docs.note || "")}</p>
          ${docs.items.length ? `<div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Type</th><th>Date</th><th>Document</th><th>Source</th></tr></thead><tbody>${docs.items.map((d: any, i: number) => `<tr><td>${esc(d.form || d.group)}</td><td>${esc(fmtDate(d.date))}</td><td><a class="ii-link" href="${esc(safeUrl(d.url))}" target="_blank" rel="noopener noreferrer">${esc(d.title)} ↗</a> <button type="button" class="ii-mini" data-ii-act="bookmark-toggle" data-id="${esc(p.deal.id)}" data-name="${esc(p.deal.name)}" data-title="${esc(d.title)}" data-url="${esc(d.url)}" data-idx="${i}">${bookmarks.some((b) => b.url === d.url) ? "BOOKMARKED" : "BOOKMARK"}</button></td><td>${esc(d.source || "")}</td></tr>`).join("")}</tbody></table></div>` : empty("NO DOCUMENTS RETURNED", "No document was returned by the connected sources for this IPO.")}
        </div>
        ${sourcesList(p)}`;
    });
  };

  const renderScore = () => {
    const host = pane("score");
    host.innerHTML = withProfile("Building the transparent score from loaded data.", (p) => {
      const s = p.score || {};
      return `
        ${statusLine(p)}
        <div class="ii-card">${cardHead("12 · IPO Intelligence Score", s.overall != null ? `OVERALL ${s.overall} / 100` : "NOT SCORED", s.overall != null ? "green" : "amber")}
          <div class="ii-score-head"><div class="ii-score-num">${s.overall != null ? esc(String(s.overall)) : "—"}<span>/ 100</span></div><div><b>Data completeness: ${esc(String(s.completeness ?? 0))}%</b><p class="ii-muted">${esc(String(s.scoredComponents ?? 0))} of ${esc(String(s.totalComponents ?? 8))} components scored from available data. Missing components are left unscored, not estimated.</p></div></div>
          <div class="ii-bars">${(s.components || []).map((c: any) => `<div class="ii-bar-row"><div class="ii-bar-label"><b>${esc(c.label)}</b><span>${c.status === "scored" ? `${esc(String(c.score))} / 100` : "Not assessed"}</span></div><div class="ii-bar"><i style="width:${c.status === "scored" ? Number(c.score) : 0}%"></i></div>${(c.evidence || []).length ? `<ul class="ii-list">${c.evidence.map((e: string) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}${c.missing ? `<p class="ii-muted">Missing: ${esc(c.missing)}</p>` : ""}</div>`).join("")}</div>
        </div>
        <div class="ii-card">${cardHead("Missing information", `${(s.missing || []).length} ITEMS`, (s.missing || []).length ? "amber" : "green")}${(s.missing || []).length ? `<ul class="ii-list">${s.missing.map((m: string) => `<li>${esc(m)}</li>`).join("")}</ul>` : `<p class="ii-muted">All eight components were scored.</p>`}<p class="ii-muted">${esc(s.disclaimer || "")}</p></div>
        <div class="ii-card">${cardHead("Methodology", "TRANSPARENT RULES")}<ol class="ii-list">${(s.methodology || []).map((m: string) => `<li>${esc(m)}</li>`).join("")}</ol></div>
        ${sourcesList(p)}`;
    });
  };

  const SUGGESTED = [
    "Explain this IPO in simple language.",
    "Is the company financially profitable?",
    "How expensive is its valuation compared with peers?",
    "What are the biggest risks?",
    "How much money is being raised through the fresh issue?",
    "Who are the anchor investors?",
    "What does the RHP or S-1 reveal?",
    "Summarise the financial statements.",
    "What should I investigate before making a decision?",
  ];

  const renderAi = () => {
    const host = pane("ai");
    host.innerHTML = withProfile("Loading the data that the analyst can cite.", (p) => {
      const ai = aiData && aiData._id === p.deal.id ? aiData : null;
      return `
        ${statusLine(p)}
        <div class="ii-card">${cardHead("AI IPO Analyst", "RETRIEVAL-BASED · NO GENERATIVE MODEL CONNECTED", "amber")}
          <p class="ii-muted">This analyst answers by retrieving facts and calculations from the loaded IPO profile and citing its sources. It does not generate opinions, invent figures or guarantee returns. It is not an official company or regulatory statement.</p>
          <form class="ii-ai-form" data-ii-ai-form novalidate><label><span>ASK ABOUT ${esc(p.deal.name.toUpperCase())}</span><input type="text" data-ii-ai-q placeholder="Ask a question…" maxlength="300" value="${esc(ai ? ai.question : "")}" /></label><button type="submit" class="ii-btn ii-btn-primary">ASK</button></form>
          <div class="ii-sugg">${SUGGESTED.map((q) => `<button type="button" class="ii-sugg-btn" data-ii-act="ai-ask" data-q="${esc(q)}">${esc(q)}</button>`).join("")}</div>
          ${aiLoading ? `<p class="ii-muted">Retrieving facts from the loaded profile…</p>` : aiError ? `<p class="ii-err">${esc(aiError)}</p>` : ai ? `
            <div class="ii-ai-answer"><div class="ii-ai-q">Q: ${esc(ai.question)}</div><p class="ii-ai-a">${esc(ai.answer)}</p>
              ${(ai.facts || []).length ? `<h4>Facts from sources</h4><ul class="ii-list">${ai.facts.map((x: string) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
              ${(ai.calculations || []).length ? `<h4>Calculations</h4><ul class="ii-list">${ai.calculations.map((x: string) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
              ${(ai.assumptions || []).length ? `<h4>Assumptions</h4><ul class="ii-list">${ai.assumptions.map((x: string) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
              ${(ai.missing || []).length ? `<h4>Missing or outdated data</h4><ul class="ii-list">${ai.missing.map((x: string) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
              <h4>Citations</h4><div class="ii-sources">${(ai.citations || []).map((c: any) => c.url ? `<a href="${esc(safeUrl(c.url))}" target="_blank" rel="noopener noreferrer">${esc(c.name)}${c.asOf ? ` · ${esc(c.asOf)}` : ""} ↗</a>` : `<span>${esc(c.name)}${c.asOf ? ` · ${esc(c.asOf)}` : ""}</span>`).join("")}</div>
              <p class="ii-muted">${esc(ai.disclaimer || "")}</p></div>` : ""}
        </div>`;
    });
  };

  const askAi = async (q: string) => {
    if (!selected || !q.trim()) return;
    const id = selected.id;
    aiLoading = true;
    aiError = "";
    if (tab === "ai") renderAi();
    try {
      const data = await apiGet(`/api/ipo-intel?view=ai&id=${encodeURIComponent(id)}&q=${encodeURIComponent(q.trim())}`);
      data._id = id;
      aiData = data;
    } catch (err) {
      aiError = err instanceof Error ? err.message : String(err);
    } finally {
      aiLoading = false;
      if (tab === "ai") renderAi();
    }
  };

  /* ---------------- IPO LIFECYCLE DASHBOARD ---------------- */

  const statusCls = (st: string) => (st === "completed" ? "done" : st === "upcoming" ? "up" : st === "delayed" ? "late" : st === "cancelled" ? "can" : "na");
  const subDataFor = (p: Profile) => {
    const ex = extraCache.get(`${p.deal.id}:subscription`);
    return (ex && ex.subscription) || p.subscription || {};
  };
  const perfDataFor = (p: Profile) => {
    const ex = extraCache.get(`${p.deal.id}:performance`);
    return (ex && ex.performance) || p.performance || {};
  };

  const monthGridHtml = (month: string, events: { date: string; type: string; label: string; dealId?: string; dealName?: string }[]) => {
    const [y, m] = month.split("-").map(Number);
    const startOffset = new Date(`${month}-01T00:00:00Z`).getUTCDay();
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: string[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(`<div class="ii-cal-cell ii-cal-blank" aria-hidden="true"></div>`);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${month}-${String(d).padStart(2, "0")}`;
      const evs = events.filter((e) => e.date === iso);
      const isToday = iso === todayStr();
      cells.push(`<div class="ii-cal-cell${isToday ? " is-today" : ""}"><span class="ii-cal-day">${d}</span>${evs.slice(0, 3).map((e) => {
        const cls = `ii-cal-ev ii-cal-${esc(e.type)}`;
        const title = `${e.date} · ${e.label}${e.dealName ? ` · ${e.dealName}` : ""}`;
        return e.dealId ? `<button type="button" class="${cls}" data-ii-act="profile" data-id="${esc(e.dealId)}" title="${esc(title)}">${esc(e.label)}</button>` : `<span class="${cls}" title="${esc(title)}">${esc(e.label)}</span>`;
      }).join("")}${evs.length > 3 ? `<span class="ii-cal-more">+${evs.length - 3}</span>` : ""}</div>`);
    }
    return `<div class="ii-cal"><div class="ii-cal-head">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => `<span>${d}</span>`).join("")}</div><div class="ii-cal-grid">${cells.join("")}</div></div>`;
  };

  const timelineHtml = (milestones: any[]) => `<ol class="ii-tl" aria-label="IPO lifecycle milestones">${milestones.map((m: any) => `<li class="ii-tl-item ii-tl-${statusCls(m.status)}">
      <div class="ii-tl-node" aria-hidden="true">${esc(String(m.order))}</div>
      <div class="ii-tl-card">
        <div class="ii-tl-top"><b>${esc(m.name)}</b><span class="ii-ms ii-ms-${esc(m.status)}">${esc(MS_LABEL[m.status] || m.status)}</span></div>
        <div class="ii-tl-date"><b>${m.date ? esc(m.date) : "Date not published"}</b><span>${esc(m.date ? (m.dateType === "scheduled" ? "Scheduled date" : "Actual date") : "No date in connected feed")}</span></div>
        <p>${esc(m.description || "")}</p>
        <div class="ii-tl-foot">${m.source && m.source.url ? `<a class="ii-link" href="${esc(safeUrl(m.source.url))}" target="_blank" rel="noopener noreferrer">${esc(m.source.name || "Official source")} ↗</a>` : `<span>${esc((m.source && m.source.name) || "Source")}</span>`}<span>Updated ${esc(fmtTime(m.updatedAt || ""))}</span></div>
      </div>
    </li>`).join("")}</ol>`;

  const dealCalendarCard = (p: Profile, milestones: any[]) => {
    const anchor = p.deal.openDate || p.deal.listingDate || p.deal.filedDate || p.deal.expectedDate || todayStr();
    const month = String(anchor).slice(0, 7);
    const typeOf = (key: string) => (key === "open" ? "opening" : key === "close" ? "closing" : key === "listing" ? "listing" : "filing");
    const shortOf = (key: string) => (key === "open" ? "Open" : key === "close" ? "Close" : key === "listing" ? "Listing" : key === "drhp" ? "DRHP" : "RHP");
    const events = milestones.filter((m) => m.date && ["open", "close", "listing", "drhp", "rhp"].includes(m.key) && String(m.date).slice(0, 7) === month).map((m) => ({ date: m.date, type: typeOf(m.key), label: shortOf(m.key) }));
    const rows = [["Opening date", "open"], ["Closing date", "close"], ["Allotment date", "allotment"], ["Refund date", "refund"], ["Demat credit date", "demat"], ["Listing date", "listing"]].map(([label, key]) => {
      const m = milestones.find((x) => x.key === key);
      return `<tr><td>${esc(label)}</td><td>${m && m.date ? esc(m.date) : "<i>Not published</i>"}</td><td><span class="ii-ms ii-ms-${esc((m && m.status) || "unavailable")}">${esc(MS_LABEL[(m && m.status) || "unavailable"])}</span></td><td>${esc((m && m.description) || "")}</td></tr>`;
    }).join("");
    return `<div class="ii-card">${cardHead("Milestone calendar · " + month, rows ? "6 MILESTONE TYPES" : "")}
      <p class="ii-muted">Dates for this IPO in ${esc(month)} come from the connected feeds only. Allotment, refund and demat dates are not published by the connected feeds.</p>
      ${monthGridHtml(month, events)}
      <div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Milestone</th><th>Date</th><th>Status</th><th>Detail</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  };

  const renderLifecycle = () => {
    const host = pane("lifecycle");
    host.innerHTML = withProfile("Reading lifecycle milestones, subscription snapshots and listing prices.", (p) => {
      const id = p.deal.id;
      const lcEx = extraCache.get(`${id}:lifecycle`);
      const lcErr = extraErrors.get(`${id}:lifecycle`);
      if (!lcEx && !extraLoading.has(`${id}:lifecycle`)) ensureExtra(id, "lifecycle");
      if (!extraCache.has(`${id}:subscription`) && !extraLoading.has(`${id}:subscription`)) ensureExtra(id, "subscription");
      if (!extraCache.has(`${id}:performance`) && !extraLoading.has(`${id}:performance`)) ensureExtra(id, "performance");
      if (!lcEx) {
        return `${statusLine(p)}${lcErr
          ? empty("LIFECYCLE UNAVAILABLE", esc(lcErr), `<div class="ii-actions"><button type="button" class="ii-btn" data-ii-act="lifecycle-refresh" data-id="${esc(id)}">TRY AGAIN</button></div>`)
          : empty("LOADING IPO LIFECYCLE…", "Reading milestone dates, subscription snapshots and price data from the connected sources.")}`;
      }
      const lc = lcEx.lifecycle || {};
      const ms: any[] = lc.milestones || [];
      const pr = lc.progress || {};
      const counts = pr.counts || {};
      const sub = subDataFor(p);
      const pf = perfDataFor(p);
      const d: Deal = p.deal;
      const subLoading = !extraCache.has(`${id}:subscription`) && extraLoading.has(`${id}:subscription`);
      const perfLoading = !extraCache.has(`${id}:performance`) && extraLoading.has(`${id}:performance`);
      const subCard = subLoading
        ? `<div class="ii-card">${cardHead("Interactive subscription chart · day-wise multiple", "LOADING…")}<p class="ii-muted">Reading NSE category-wise subscription snapshots…</p></div>`
        : subChartCard(p, sub);
      const perfCard = perfLoading || (pf && pf.deferred && !extraCache.has(`${id}:performance`))
        ? `<div class="ii-card">${cardHead("Interactive listing performance chart", "LOADING…")}<p class="ii-muted">Reading daily listing prices and benchmark history from Yahoo Finance…</p></div>`
        : perfChartCard(p, pf);
      const activityRows: { date: string; tag: string; text: string }[] = [];
      for (const m of ms) if (m.date) activityRows.push({ date: String(m.date), tag: "MILESTONE", text: `${m.name} · ${MS_LABEL[m.status] || m.status}${m.dateType === "scheduled" ? " (scheduled)" : ""}` });
      for (const h of sub.history || []) activityRows.push({ date: String(h.date), tag: "SUB SNAPSHOT", text: `Total ${h.total != null ? `${fmtNum(h.total)}×` : "—"}${h.qib != null ? ` · QIB ${fmtNum(h.qib)}×` : ""}${h.nii != null ? ` · NII ${fmtNum(h.nii)}×` : ""}${h.retail != null ? ` · Retail ${fmtNum(h.retail)}×` : ""}${h.fetchedAt ? ` · fetched ${fmtTime(h.fetchedAt)}` : ""}` });
      if (pf.available && pf.listingDate) activityRows.push({ date: String(pf.listingDate), tag: "PRICE DATA", text: `First daily close ${fmtNum(pf.listingPrice)} ${pf.currency || ""} · daily prices as of ${fmtTime(pf.asOf || "")}` });
      activityRows.push({ date: String(p.fetchedAt || "").slice(0, 10), tag: "PROFILE LOAD", text: `Profile record fetched ${fmtTime(p.fetchedAt || "")} · writes: ${p.writes ?? 0}` });
      activityRows.sort((a, b) => b.date.localeCompare(a.date) || a.tag.localeCompare(b.tag));
      const docs: any[] = (p.documents && p.documents.items) || [];
      const extraSources = [
        ...((lcEx && lcEx.sources) || []),
        ...((extraCache.get(`${id}:subscription`) || {}).sources || []),
        ...((extraCache.get(`${id}:performance`) || {}).sources || []),
      ];
      const pct = Math.min(100, Math.max(0, Number(pr.percent) || 0));
      return `
        ${statusLine(p)}
        <div class="ii-card">${cardHead("Lifecycle progress · current verified stage", `${pr.completed ?? 0} / ${pr.total ?? 12} VERIFIED`, pr.outcome === "cancelled" ? "amber" : "green")}
          <div class="ii-progress">
            <div class="ii-progress-head"><b>${esc(pr.currentStageLabel || "Not started")}</b><span>${esc(String(pct))}% of milestones verified</span></div>
            <div class="ii-progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Lifecycle progress"><i style="width:${pct}%"></i></div>
            <div class="ii-ms-counts">${(["completed", "upcoming", "delayed", "cancelled", "unavailable"] as string[]).map((k) => `<span class="ii-ms ii-ms-${k}">${esc(MS_LABEL[k])}: ${esc(String(counts[k] ?? 0))}</span>`).join("")}</div>
            <p class="ii-muted">${esc(pr.note || "")}</p>
          </div>
        </div>
        <div class="ii-card">${cardHead("IPO overview", d.stageLabel || "", pr.outcome === "cancelled" ? "amber" : "green")}${kv([
          ["Stage", `<span class="ii-st ii-st-${stageCls(d.stage)}">${esc(d.stageLabel)}</span>`],
          ["Ticker · exchange", esc(`${d.ticker || "—"} · ${d.exchange || "—"}`)],
          ["Country", esc(d.country || "—")],
          ["Price band", esc(d.priceText || "Not announced")],
          ["Issue size", d.offerValue != null ? `${esc(fmtMoney(d.offerValue, d.currency))}${d.offerValueEstimated ? " *" : ""}` : "Not published"],
          ["Open / close", esc(`${d.openDate || "—"} → ${d.closeDate || "—"}`)],
          ["Listing / expected", esc(d.listingDate || d.expectedDate || "—")],
          ["Official link", d.sourceUrl ? `<a class="ii-link" href="${esc(safeUrl(d.sourceUrl))}" target="_blank" rel="noopener noreferrer">${esc(d.source || "Provider page")} ↗</a>` : "Not available"],
        ])}<div class="ii-actions"><button type="button" class="ii-btn" data-ii-act="tab" data-tab="profile">RESEARCH PROFILE</button><button type="button" class="ii-btn" data-ii-act="tab" data-tab="risk">OFFICIAL DOCUMENTS</button><button type="button" class="ii-btn" data-ii-act="tab" data-tab="subscription">SUBSCRIPTION TAB</button><button type="button" class="ii-btn" data-ii-act="tab" data-tab="performance">PERFORMANCE TAB</button></div></div>
        <div class="ii-card">${cardHead("Lifecycle timeline · announcement to listing", "12 MILESTONES")}
          ${timelineHtml(ms)}
          <ul class="ii-list">${(lc.notes || []).map((n: string) => `<li>${esc(n)}</li>`).join("")}</ul>
        </div>
        ${subCard}
        ${perfCard}
        ${dealCalendarCard(p, ms)}
        <div class="ii-card">${cardHead("Official documents", docs.length ? `${docs.length} LINK${docs.length === 1 ? "" : "S"}` : "NO DOCUMENTS", docs.length ? "green" : "amber")}
          ${docs.length ? `<div class="ii-list">${docs.slice(0, 14).map((x: any) => `<li><a class="ii-link" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">${esc(x.form || x.group || "Document")} · ${esc(x.title || x.url)} ↗</a>${x.date ? ` <span class="ii-dim">${esc(fmtDate(x.date))}</span>` : ""} <span class="ii-dim">${esc(x.source || "")}</span></li>`).join("")}</div>${docs.length > 14 ? `<p class="ii-muted">${docs.length - 14} more in the Risk &amp; Documents tab.</p>` : ""}` : empty("NO DOCUMENTS RETURNED", "No official document link was returned by the connected sources for this IPO.")}
        </div>
        <div class="ii-card">${cardHead("Activity history", `${activityRows.length} RECORDS`)}
          <p class="ii-muted">Dated records kept for this IPO: lifecycle milestones, each stored daily subscription snapshot and the price data fetch. New records are added; earlier records are kept.</p>
          <div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>Date</th><th>Record</th><th>Detail</th></tr></thead><tbody>${activityRows.map((r) => `<tr><td>${esc(r.date || "—")}</td><td><span class="ii-ms ii-ms-na">${esc(r.tag)}</span></td><td>${esc(r.text)}</td></tr>`).join("")}</tbody></table></div>
        </div>
        <div class="ii-card">${cardHead("Data sources", `${((p.sources || []).length + extraSources.length)} LISTED`)}${sourcesList(p, extraSources)}</div>
        <p class="ii-msg" data-ii-msg aria-live="polite">${esc(msg)}</p>`;
    });
  };

  /* ---------------- IPO MILESTONE CALENDAR ---------------- */

  const calParams = () => {
    if (calView === "week") {
      const from = weekStartOf(calAnchor);
      const to = addDays(from, 6);
      return { key: `range:${from}:${to}`, query: `view=calendar&from=${from}&to=${to}` };
    }
    return { key: `month:${calMonth}`, query: `view=calendar&month=${calMonth}` };
  };

  const loadCalendar = async () => {
    const { key, query } = calParams();
    if (calCache.has(key)) {
      if (tab === "calendar") renderCalendar();
      return;
    }
    calLoading = true;
    calError = "";
    if (tab === "calendar") renderCalendar();
    try {
      const data = await apiGet(`/api/ipo-intel?${query}`);
      calCache.set(key, data);
    } catch (err) {
      calError = err instanceof Error ? err.message : String(err);
    } finally {
      calLoading = false;
      if (tab === "calendar" && calParams().key === key) renderCalendar();
    }
  };

  const renderCalendar = () => {
    const host = pane("calendar");
    const { key } = calParams();
    const data = calCache.get(key);
    const events: any[] = data && Array.isArray(data.events) ? data.events : [];
    const loading = calLoading && !data;
    const err = calError && !data ? calError : "";
    const [my, mm] = calMonth.split("-").map(Number);
    const monthLabel = new Date(Date.UTC(my, (mm || 1) - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
    const ws = weekStartOf(calAnchor);
    const title = calView === "week" ? `${ws} → ${addDays(ws, 6)}` : monthLabel;
    const evBtn = (e: any) => `<button type="button" class="ii-cal-event ii-type-${esc(e.type)}" data-ii-act="profile" data-id="${esc(e.dealId)}"><span class="ii-cal-edate">${esc(e.date)}</span><b>${esc(e.label)}</b><span class="ii-cal-ename">${esc(e.dealName)}${e.ticker ? ` · ${esc(e.ticker)}` : ""}${e.exchange ? ` · ${esc(e.exchange)}` : ""}</span><span class="ii-ms ii-ms-${esc(e.status)}">${esc(MS_LABEL[e.status] || e.status)}</span></button>`;
    const controls = `<div class="ii-cal-ctl">
      <div class="ii-legend" role="group" aria-label="Calendar view">${([["month", "Month"], ["week", "Week"], ["list", "List"]] as [string, string][]).map(([k, lbl]) => `<button type="button" class="ii-legend-btn${calView === k ? " is-on" : ""}" data-ii-act="calendar-view" data-view="${k}" aria-pressed="${calView === k}">${lbl}</button>`).join("")}</div>
      <div class="ii-cal-nav"><button type="button" class="ii-btn" data-ii-act="calendar-prev" aria-label="Previous period">‹ PREV</button><button type="button" class="ii-btn" data-ii-act="calendar-today">TODAY</button><button type="button" class="ii-btn" data-ii-act="calendar-next" aria-label="Next period">NEXT ›</button></div>
      <label class="ii-cal-date"><span>JUMP TO DATE (${calView === "week" ? "WEEK" : "MONTH"})</span><input type="date" data-ii-cal-date value="${esc(calView === "week" ? ws : `${calMonth}-01`)}" /></label>
    </div>`;
    let body = "";
    if (loading || (!data && !err)) {
      body = empty("LOADING MILESTONE CALENDAR…", "Reading dated opening, closing, filing, listing and withdrawal records from the loaded window.");
    } else if (err) {
      body = empty("MILESTONE CALENDAR UNAVAILABLE", esc(err), `<div class="ii-actions"><button type="button" class="ii-btn" data-ii-act="calendar-retry">TRY AGAIN</button></div>`);
    } else if (calView === "month") {
      const gridEvents = events.map((e: any) => ({ date: e.date, type: e.type, label: CAL_TYPE_LABEL[e.type] || e.label, dealId: e.dealId, dealName: e.dealName }));
      body = `${monthGridHtml(calMonth, gridEvents)}${events.length ? `<p class="ii-muted">Short labels in cells: Open / Close = issue opening and closing, File = registration statement (DRHP equivalent for US), List = listing or expected listing, Wdrn = withdrawn. Tap an event to open the IPO profile; use List or Week for full labels.</p>` : empty("NO MILESTONE EVENTS IN THIS PERIOD", "No dated IPO milestone is in the loaded window for this month. Try the previous or next month.")}`;
    } else if (calView === "week") {
      body = `<div class="ii-cal-week">${Array.from({ length: 7 }, (_, i) => {
        const iso = addDays(ws, i);
        const evs = events.filter((e: any) => e.date === iso);
        const wd = new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
        return `<div class="ii-cal-wday${iso === todayStr() ? " is-today" : ""}"><div class="ii-cal-wdate"><b>${esc(iso)}</b><span>${esc(wd)}</span></div><div class="ii-cal-wevents">${evs.length ? evs.map(evBtn).join("") : `<span class="ii-muted">No milestone events</span>`}</div></div>`;
      }).join("")}</div>`;
    } else {
      body = events.length ? `<div class="ii-cal-list">${events.map(evBtn).join("")}</div>` : empty("NO MILESTONE EVENTS IN THIS PERIOD", "No dated IPO milestone is in the loaded window for this month. Try the previous or next month.");
    }
    const cnt = (data && data.counts) || {};
    host.innerHTML = `
      ${controls}
      <div class="ii-result-head"><b>${esc(title)} · ${events.length} EVENT${events.length === 1 ? "" : "S"}</b><span>${["opening", "closing", "filing", "listing", "withdrawn"].map((k) => `${k}: ${cnt[k] ?? 0}`).join(" · ")}</span></div>
      ${body}
      <div class="ii-card" style="margin-top:10px">${cardHead("Calendar coverage and limits", "HONEST LIMITS", "amber")}
        <ul class="ii-list">${((data && data.notes) || ["Events are built from dated deal records in the loaded window (about two months back and two months ahead, plus open and forthcoming NSE issues)."]).map((n: string) => `<li>${esc(n)}</li>`).join("")}</ul>
        <p class="ii-muted"><b>Not published in the connected feeds (never invented):</b> ${((data && data.unavailableTypes) || []).map((x: any) => `${esc(x.label)} — ${esc(x.note)}`).join(" ") || "Allotment, refund and demat dates."}</p>
        <div class="ii-sources">${((data && data.sources) || []).map((x: any) => `<span>${esc(x.name)} · ${esc(x.status || "")}${x.fetchedAt ? ` · ${esc(fmtTime(x.fetchedAt))}` : ""}${x.period ? ` · ${esc(x.period)}` : ""}</span>`).join("")}</div>
      </div>`;
  };

  /* ---------------- COMPARE LAB ---------------- */
  const ensureCompare = () => {
    if (tab !== "compare" || !compareIds.length) return;
    for (const id of compareIds) {
      const known = compareData.get(id) || profileCache.get(id);
      if (known) compareData.set(id, known);
      else if (!profileLoading.has(id)) {
        compareLoading = true;
        ensureProfile(id, false, () => {
          const p = profileCache.get(id);
          if (p) compareData.set(id, p);
          compareLoading = false;
          if (tab === "compare") renderCompare();
        });
      }
      if (!extraCache.has(`${id}:performance`) && !extraLoading.has(`${id}:performance`)) {
        ensureExtra(id, "performance", () => {
          if (tab === "compare") renderCompare();
        });
      }
    }
  };

  const renderCompare = () => {
    const host = pane("compare");
    const ids = compareIds;
    if (!ids.length) {
      host.innerHTML = empty("NO IPOS IN THE COMPARE LAB", "Open an IPO profile from the Radar, Search or Profile tab and choose ADD TO COMPARE. You can compare up to four IPOs. Each column uses the same source-backed values as its profile.", `<div class="ii-actions"><button type="button" class="ii-btn ii-btn-primary" data-ii-act="tab" data-tab="radar">OPEN MARKET RADAR</button></div>`);
      return;
    }
    ensureCompare();
    const profiles = ids.map((id) => compareData.get(id) || profileCache.get(id)).filter(Boolean) as Profile[];
    const cf = compareFilter;
    const included = profiles.filter((p) => {
      const d = p.deal;
      if (cf.country !== "all" && String(d.countryIso || "") !== cf.country) return false;
      if (/^\d{4}-\d{2}-\d{2}$/.test(cf.from) && String(d.eventDate || "") < cf.from) return false;
      if (/^\d{4}-\d{2}-\d{2}$/.test(cf.to) && String(d.eventDate || "") > cf.to) return false;
      return true;
    });
    const showIds = included.map((p) => p.deal.id);
    const names = showIds.map((id) => {
      const p = included.find((x) => x.deal.id === id);
      return p ? p.deal.name : id;
    });
    const row = (label: string, fn: (p: Profile) => string) => `<tr><td>${esc(label)}</td>${showIds.map((id) => {
      const p = included.find((x) => x.deal.id === id);
      return `<td>${p ? fn(p) : "<i>Loading…</i>"}</td>`;
    }).join("")}</tr>`;
    const money = (v: any, cur: string) => (v && v.value != null ? esc(fmtMoney(v.value, cur)) : "—");
    const subCell = (p: Profile) => (p.subscription && p.subscription.available ? `${esc(fmtNum(p.subscription.total))}×` : "—");
    const perfOf = (p: Profile) => { const ex = extraCache.get(`${p.deal.id}:performance`); return (ex && ex.performance) || p.performance || {}; };
    const METRICS: { key: string; label: string; kind: "money" | "multiple" | "percent" }[] = [
      { key: "issueSize", label: "Issue size", kind: "money" },
      { key: "priceBand", label: "Price band midpoint", kind: "money" },
      { key: "subscription", label: "Subscription multiple", kind: "multiple" },
      { key: "pe", label: "P/E at issue", kind: "multiple" },
      { key: "listingGain", label: "Listing gain/loss (vs issue)", kind: "percent" },
      { key: "sinceIssue", label: "Post-listing return (since issue)", kind: "percent" },
    ];
    const metric = METRICS.find((m) => m.key === compareMetric) || METRICS[0];
    const rawOf = (p: Profile): { value: number | null; currency: string; note: string } => {
      const d = p.deal;
      if (metric.key === "issueSize") return { value: d.offerValue != null ? Number(d.offerValue) : null, currency: d.currency || "", note: "Issue size is not published." };
      if (metric.key === "priceBand") return { value: d.priceMid != null ? Number(d.priceMid) : null, currency: d.currency || "", note: "Price band is not announced." };
      if (metric.key === "subscription") return { value: p.subscription && p.subscription.available && p.subscription.total != null ? Number(p.subscription.total) : null, currency: "", note: "No subscription figure from the connected feed." };
      if (metric.key === "pe") return { value: p.valuation && p.valuation.peAtIssue && p.valuation.peAtIssue.value != null ? Number(p.valuation.peAtIssue.value) : null, currency: "", note: "P/E at issue is not available." };
      const pf = perfOf(p);
      if (!pf.available) return { value: null, currency: "", note: "Not listed, or no price data yet." };
      if (metric.key === "listingGain") return { value: pf.listingGainPct != null ? Number(pf.listingGainPct) : null, currency: "", note: "Listing gain/loss is not available." };
      return { value: pf.sinceListingPct != null ? Number(pf.sinceListingPct) : null, currency: "", note: "Post-listing return is not available." };
    };
    const baseCur = metric.kind === "money" ? (included.map(rawOf).find((x) => x.value != null) || { currency: "" }).currency : "";
    const compared = included.map((p) => {
      const r = rawOf(p);
      let reason = "";
      if (r.value == null) reason = r.note;
      else if (metric.kind === "money" && r.currency !== baseCur) reason = `different reporting currency (${r.currency || "unknown"}); only ${baseCur || "same-currency"} IPOs are compared for this metric`;
      let label = "";
      if (r.value != null) {
        if (metric.kind === "money") label = `${fmtMoney(r.value, r.currency)} ${r.currency || ""}`.trim();
        else if (metric.kind === "multiple") label = `${fmtNum(r.value)}×`;
        else label = signed(r.value);
      }
      return { p, value: reason ? null : r.value, label, reason };
    });
    const chartRows = compared.filter((x) => x.value != null);
    const excludedRows = compared.filter((x) => x.value == null);
    const maxAbs = Math.max(...chartRows.map((x) => Math.abs(Number(x.value))), 0) || 1;
    const compareChart = `<div class="ii-card">${cardHead("IPO comparison chart", `${metric.label.toUpperCase()} · ${chartRows.length} COMPARED`)}
      <div class="ii-cbars">${chartRows.length ? chartRows.map((x) => `<div class="ii-cbar"><div class="ii-cbar-head"><b>${esc(x.p.deal.name)}</b><span>${esc(x.label)}${x.p.deal.offerValueEstimated && metric.key === "issueSize" ? " *" : ""}</span></div><div class="ii-cbar-track"><i class="${Number(x.value) < 0 ? "neg" : ""}" style="width:${Math.max(2, (Math.abs(Number(x.value)) / maxAbs) * 100).toFixed(1)}%"></i></div><span class="ii-cbar-sub">${esc(x.p.deal.ticker || "—")} · ${esc(x.p.deal.exchange || "—")} · ${esc(x.p.deal.country || "—")}</span></div>`).join("") : `<p class="ii-muted">No included IPO has a compatible value for this metric.</p>`}</div>
      ${excludedRows.length ? `<p class="ii-muted"><b>Excluded from this metric (not compatible):</b> ${excludedRows.map((x) => `${esc(x.p.deal.name)} — ${esc(String(x.reason).replace(/\.$/, ""))}`).join("; ")}.</p>` : ""}
      <p class="ii-muted">Only compatible data is compared: money and valuation metrics compare IPOs in the same reporting currency; subscription multiples use the NSE snapshot where published; listing gains and post-listing returns use delayed daily prices for listed IPOs only.${metric.kind === "money" ? ` Reporting currency shown: ${esc(baseCur || "n/a")}.` : ""} Date and category filters use the IPO event date and country in the deal feed.</p>
    </div>`;
    const compareForm = `<form class="ii-filters" data-ii-compare-form novalidate>
      <label><span>CATEGORY (COUNTRY)</span><select data-ii-cf="country"><option value="all"${cf.country === "all" ? " selected" : ""}>All categories</option><option value="USA"${cf.country === "USA" ? " selected" : ""}>United States · Mainboard</option><option value="IND"${cf.country === "IND" ? " selected" : ""}>India · NSE Mainboard</option></select></label>
      <label><span>IPO EVENT DATE FROM</span><input type="date" data-ii-cf="from" value="${esc(cf.from)}" /></label>
      <label><span>IPO EVENT DATE TO</span><input type="date" data-ii-cf="to" value="${esc(cf.to)}" /></label>
      <label><span>COMPARISON CHART METRIC</span><select data-ii-cf="metric">${METRICS.map((m) => `<option value="${m.key}"${m.key === metric.key ? " selected" : ""}>${esc(m.label)}</option>`).join("")}</select></label>
      <div class="ii-filter-actions"><button type="submit" class="ii-btn ii-btn-primary">APPLY</button><button type="button" class="ii-btn" data-ii-act="compare-reset">RESET</button></div>
    </form>`;
    const table = `
      <div class="ii-table-wrap"><table class="ii-table ii-compare"><thead><tr><th>Measure</th>${showIds.map((id) => `<th>${esc(names[showIds.indexOf(id)] || id)} <button type="button" class="ii-mini" data-ii-act="compare-remove" data-id="${esc(id)}">REMOVE</button></th>`).join("")}</tr></thead><tbody>
        ${row("Stage", (p) => esc(p.deal.stageLabel))}
        ${row("Exchange · country", (p) => esc(`${p.deal.exchange || "—"} · ${p.deal.country || "—"}`))}
        ${row("Price band", (p) => esc(p.deal.priceText || "Not announced"))}
        ${row("Issue size", (p) => (p.deal.offerValue != null ? esc(fmtMoney(p.deal.offerValue, p.deal.currency)) + (p.deal.offerValueEstimated ? " *" : "") : "—"))}
        ${row("Fresh issue / OFS (feed label)", (p) => esc(p.deal.issueType || "Not published"))}
        ${row("Revenue (latest annual, source currency)", (p) => money(p.financials && p.financials.revenue, p.financials && p.financials.currency))}
        ${row("Net income", (p) => money(p.financials && p.financials.netIncome, p.financials && p.financials.currency))}
        ${row("Net margin (calculated)", (p) => {
          const r = p.financials && p.financials.revenue && p.financials.revenue.value;
          const n = p.financials && p.financials.netIncome && p.financials.netIncome.value;
          return r && n != null ? `${((n / r) * 100).toFixed(1)}%` : "—";
        })}
        ${row("Total liabilities", (p) => money(p.financials && p.financials.totalLiabilities, p.financials && p.financials.currency))}
        ${row("Shareholders' equity", (p) => money(p.financials && p.financials.stockholdersEquity, p.financials && p.financials.currency))}
        ${row("P/E at issue (calculated)", (p) => (p.valuation && p.valuation.peAtIssue && p.valuation.peAtIssue.value != null ? `${esc(fmtNum(p.valuation.peAtIssue.value, 1))}×` : p.valuation && p.valuation.peAtIssue && p.valuation.peAtIssue.note ? "Not meaningful" : "—"))}
        ${row("P/B at issue (calculated)", (p) => (p.valuation && p.valuation.pbAtIssue && p.valuation.pbAtIssue.value != null ? `${esc(fmtNum(p.valuation.pbAtIssue.value))}×` : "—"))}
        ${row("Subscription (latest)", subCell)}
        ${row("Anchor investors", () => "Not available from feeds")}
        ${row("Calculated risk indicators", (p) => esc(String(((p.risk && p.risk.calculatedIndicators) || []).length)))}
        ${row("Listing gain/loss (delayed)", (p) => { const pf = perfOf(p); return pf.available && pf.listingGainPct != null ? `${pf.listingGainPct >= 0 ? "+" : ""}${esc(fmtNum(pf.listingGainPct))}%` : "—"; })}
        ${row("Return since issue (delayed)", (p) => { const pf = perfOf(p); return pf.available && pf.sinceListingPct != null ? `${pf.sinceListingPct >= 0 ? "+" : ""}${esc(fmtNum(pf.sinceListingPct))}%` : "—"; })}
        ${row("Intelligence score (scored components)", (p) => (p.score && p.score.overall != null ? `${esc(String(p.score.overall))} / 100 · ${esc(String(p.score.completeness))}% data` : "Not scored"))}
      </tbody></table></div>`;
    host.innerHTML = `
      ${compareForm}
      <div class="ii-result-head"><b>${included.length} OF ${ids.length} SELECTED IPO${ids.length === 1 ? "" : "S"} INCLUDED</b><span>${esc(cf.country === "all" ? "All categories" : cf.country === "USA" ? "United States" : "India")}${cf.from || cf.to ? ` · ${esc(cf.from || "…")} → ${esc(cf.to || "…")}` : ""}</span></div>
      ${compareChart}
      ${included.length ? `<div class="ii-card">${cardHead("IPO COMPARISON LAB", `${showIds.length} OF ${ids.length} INCLUDED`)}<p class="ii-muted">Values are shown as reported by each source in its own reporting currency. Comparisons across currencies are not converted. “—” means not published by the connected sources. Subscription is a delayed NSE snapshot. Listing returns use delayed daily data. Source and as-of times are in each IPO profile.</p>${table}<p class="ii-muted">* Issue size estimated by the feed from shares × price band high.</p>${compareLoading ? `<p class="ii-muted">Loading missing profiles…</p>` : ""}</div>` : empty("NO IPOS IN THE COMPARE LAB MATCH THESE FILTERS", "Change the category or IPO event date filters, or reset them. IPOs that do not match the selected category or date range are not compared.", `<div class="ii-actions"><button type="button" class="ii-btn" data-ii-act="compare-reset">RESET FILTERS</button><button type="button" class="ii-btn" data-ii-act="tab" data-tab="radar">OPEN MARKET RADAR</button></div>`)}
      <p class="ii-msg" data-ii-msg aria-live="polite">${esc(msg)}</p>`;
  };

  /* ---------------- WORKSPACE ---------------- */
  const knownNames = new Map<string, string>();
  if (selected) knownNames.set(selected.id, selected.name);
  if (radarData && Array.isArray(radarData.items)) for (const d of radarData.items) knownNames.set(d.id, d.name);
  for (const id of watchIds) {
    const p = profileCache.get(id);
    if (p) knownNames.set(id, p.deal.name);
  }

  const renderWorkspace = () => {
    const host = pane("workspace");
    const p = selected ? profileCache.get(selected.id) : null;
    const saved = watchIds.map((id) => {
      const prof = profileCache.get(id);
      return { id, name: knownNames.get(id) || id, deal: prof ? prof.deal : null };
    });
    const reminders: string[] = [];
    if (alerts.enabled) {
      const today = new Date().toISOString().slice(0, 10);
      const soon = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      for (const s of saved) {
        const d = s.deal;
        if (!d) continue;
        if (d.closeDate && d.closeDate >= today && d.closeDate <= soon) reminders.push(`${s.name} closes on ${d.closeDate}`);
        if (d.listingDate && d.listingDate >= today && d.listingDate <= soon) reminders.push(`${s.name} is expected to list/price on ${d.listingDate}`);
      }
    }
    host.innerHTML = `
      <div class="ii-card">${cardHead("WATCHLIST & SAVED IPOS", `${watchIds.length} SAVED`)}
        ${saved.length ? `<div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>IPO</th><th>Stage</th><th>Close / listing</th><th></th></tr></thead><tbody>${saved.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.deal ? s.deal.stageLabel : "—")}</td><td>${s.deal ? esc(`${s.deal.closeDate || "—"} / ${s.deal.listingDate || s.deal.expectedDate || "—"}`) : "—"}</td><td><button type="button" class="ii-btn" data-ii-act="profile" data-id="${esc(s.id)}">OPEN</button> <button type="button" class="ii-mini" data-ii-act="watch-toggle" data-id="${esc(s.id)}">REMOVE</button></td></tr>`).join("")}</tbody></table></div>` : `<p class="ii-muted">No saved IPOs yet. Use SAVE on a radar row, an IPO profile or the selected bar.</p>`}
      </div>
      <div class="ii-card">${cardHead("ALERTS & REMINDERS", alerts.enabled ? "ON · THIS DEVICE ONLY" : "OFF")}
        <p class="ii-muted">Reminders are checked in this module when you open it and saved on this device. The platform has no sign-in and no email/SMS/push service is connected, so alerts cannot be sent while the site is closed.</p>
        <div class="ii-actions"><button type="button" class="ii-btn${alerts.enabled ? " is-on" : ""}" data-ii-act="alerts-toggle">${alerts.enabled ? "TURN ALERTS OFF" : "TURN ALERTS ON"}</button></div>
        ${alerts.enabled ? `<ul class="ii-list">${reminders.length ? reminders.map((r) => `<li>${esc(r)}</li>`).join("") : `<li>No saved IPO closes or lists within the next three days.</li>`}</ul>` : ""}
      </div>
      <div class="ii-card">${cardHead("RESEARCH NOTES & TAGS", p ? esc(p.deal.name) : "SELECT AN IPO")}
        ${selected ? `
          <form class="ii-noteform" data-ii-note-form novalidate><label><span>ADD A PRIVATE NOTE</span><textarea data-ii-note-text rows="2" maxlength="1000" placeholder="Your research note…"></textarea></label><button type="submit" class="ii-btn ii-btn-primary">SAVE NOTE</button></form>
          ${(notes[selected.id] || []).length ? `<ul class="ii-notes">${(notes[selected.id] || []).map((n) => `<li><p>${esc(n.text)}</p><span>${esc(fmtTime(n.at))} <button type="button" class="ii-mini" data-ii-act="note-del" data-note="${esc(n.id)}">DELETE</button></span></li>`).join("")}</ul>` : `<p class="ii-muted">No notes for this IPO yet.</p>`}
          <form class="ii-tagform" data-ii-tag-form novalidate><label><span>ADD A CUSTOM TAG</span><input type="text" data-ii-tag-text maxlength="24" placeholder="For example: high-growth" /></label><button type="submit" class="ii-btn">ADD TAG</button></form>
          <div class="ii-taglist">${(tags[selected.id] || []).length ? (tags[selected.id] || []).map((t) => `<button type="button" class="ii-chip" data-ii-act="tag-del" data-tag="${esc(t)}" title="Remove tag">${esc(t)} ×</button>`).join("") : `<span class="ii-muted">No tags for this IPO.</span>`}</div>` : `<p class="ii-muted">Choose an IPO to add notes and tags.</p>`}
      </div>
      <div class="ii-card">${cardHead("COMPARE SLOTS", `${compareIds.length} / 4`)}${compareIds.length ? `<p class="ii-muted">${compareIds.map((id) => esc(knownNames.get(id) || id)).join(" · ")}</p><div class="ii-actions"><button type="button" class="ii-btn" data-ii-act="tab" data-tab="compare">OPEN COMPARE LAB</button><button type="button" class="ii-btn" data-ii-act="compare-clear">CLEAR SLOTS</button></div>` : `<p class="ii-muted">No IPOs in the compare slots.</p>`}</div>
      <div class="ii-card">${cardHead("DOCUMENT BOOKMARKS", String(bookmarks.length))}${bookmarks.length ? `<div class="ii-table-wrap"><table class="ii-table"><thead><tr><th>IPO</th><th>Document</th><th></th></tr></thead><tbody>${bookmarks.map((b, i) => `<tr><td>${esc(b.name)}</td><td><a class="ii-link" href="${esc(safeUrl(b.url))}" target="_blank" rel="noopener noreferrer">${esc(b.title)} ↗</a></td><td><button type="button" class="ii-mini" data-ii-act="bookmark-del" data-idx="${i}">REMOVE</button></td></tr>`).join("")}</tbody></table></div>` : `<p class="ii-muted">Bookmark a document from the Risk & Documents tab.</p>`}</div>
      <div class="ii-card">${cardHead("RESEARCH HISTORY", String(history.length))}${history.length ? `<ul class="ii-list">${history.map((h) => `<li>${esc(h.name)} · ${esc(fmtTime(h.at))} <button type="button" class="ii-mini" data-ii-act="profile" data-id="${esc(h.id)}">OPEN</button></li>`).join("")}</ul>` : `<p class="ii-muted">No IPO research history yet.</p>`}</div>
      <p class="ii-msg" data-ii-msg aria-live="polite">${esc(msg)}</p>`;
  };

  /* ---------------- tab plumbing ---------------- */
  const renderTab = () => {
    if (tab === "radar") renderRadar();
    else if (tab === "search") renderSearch();
    else if (tab === "profile") renderProfilePane();
    else if (tab === "lifecycle") renderLifecycle();
    else if (tab === "calendar") renderCalendar();
    else if (tab === "fundamentals") renderFundamentals();
    else if (tab === "subscription") renderSubscription();
    else if (tab === "ownership") renderOwnership();
    else if (tab === "performance") renderPerformance();
    else if (tab === "risk") renderRisk();
    else if (tab === "score") renderScore();
    else if (tab === "ai") renderAi();
    else if (tab === "compare") renderCompare();
    else if (tab === "workspace") renderWorkspace();
  };

  const setTab = (name: string) => {
    if (!TABS.some((t) => t.id === name)) name = "radar";
    tab = name;
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.iiTab === name)));
    $$<HTMLElement>("[data-ii-pane]").forEach((p) => (p.hidden = p.dataset.iiPane !== name));
    msg = "";
    if (name === "calendar") void loadCalendar();
    else renderTab();
  };

  tabs.forEach((t) => t.addEventListener("click", () => setTab(t.dataset.iiTab || "radar")));

  const toggleCompare = (id: string) => {
    if (compareIds.includes(id)) compareIds = compareIds.filter((x) => x !== id);
    else if (compareIds.length >= 4) {
      msg = "The Compare Lab holds up to four IPOs. Remove one first.";
      renderTab();
      return;
    } else compareIds = [...compareIds, id];
    saveStore(K.compare, compareIds);
    renderSelectedBar();
    msg = compareIds.includes(id) ? "Added to the Compare Lab." : "Removed from the Compare Lab.";
    renderTab();
  };
  const toggleWatch = (id: string) => {
    watchIds = watchIds.includes(id) ? watchIds.filter((x) => x !== id) : [...watchIds, id];
    saveStore(K.watch, watchIds);
    renderSelectedBar();
    msg = watchIds.includes(id) ? "Saved to your watchlist (this device)." : "Removed from your watchlist.";
    renderTab();
  };

  section.addEventListener("click", (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-ii-act]");
    if (!el) return;
    const act = el.dataset.iiAct || "";
    const id = el.dataset.id || "";
    if (act === "tab") setTab(el.dataset.tab || "radar");
    else if (act === "profile") selectById(id);
    else if (act === "profile-refresh") {
      profileCache.delete(id);
      profileErrors.delete(id);
      ensureProfile(id, true);
      renderTab();
    } else if (act === "radar-refresh") void loadRadar();
    else if (act === "radar-page") {
      radarState.page = Math.max(1, Number(el.dataset.page) || 1);
      void loadRadar();
    } else if (act === "radar-reset") {
      radarState = { q: "", status: "all", market: "all", exchange: "all", from: "", to: "", minSize: "", maxSize: "", sort: "date-asc", page: 1 };
      void loadRadar();
    } else if (act === "compare-toggle") toggleCompare(id);
    else if (act === "watch-toggle") toggleWatch(id);
    else if (act === "compare-remove") {
      compareIds = compareIds.filter((x) => x !== id);
      saveStore(K.compare, compareIds);
      renderSelectedBar();
      renderCompare();
    } else if (act === "compare-clear") {
      compareIds = [];
      saveStore(K.compare, compareIds);
      renderSelectedBar();
      renderWorkspace();
    } else if (act === "open-universe") {
      const kind = el.dataset.kind === "global" ? "global" : "sec";
      const detail = {
        kind,
        cik: el.dataset.cik || "",
        lei: "",
        symbol: el.dataset.symbol || "",
        ticker: el.dataset.ticker || el.dataset.symbol || "",
        name: el.dataset.name || "",
        exchange: el.dataset.exchange || "",
      };
      window.dispatchEvent(new CustomEvent("akverse:open-company", { detail }));
      document.getElementById("company-universe")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (act === "ai-ask") void askAi(el.dataset.q || "");
    else if (act === "alerts-toggle") {
      alerts = { enabled: !alerts.enabled, ids: [...watchIds] };
      saveStore(K.alerts, alerts);
      renderWorkspace();
    } else if (act === "note-del") {
      if (selected) {
        notes[selected.id] = (notes[selected.id] || []).filter((n) => n.id !== el.dataset.note);
        saveStore(K.notes, notes);
        renderWorkspace();
      }
    } else if (act === "tag-del") {
      if (selected) {
        tags[selected.id] = (tags[selected.id] || []).filter((t) => t !== el.dataset.tag);
        saveStore(K.tags, tags);
        renderWorkspace();
      }
    } else if (act === "bookmark-toggle") {
      const url = el.dataset.url || "";
      const urlSafe = safeUrl(url);
      if (!urlSafe) return;
      if (bookmarks.some((b) => b.url === url)) bookmarks = bookmarks.filter((b) => b.url !== url);
      else bookmarks = [{ id: el.dataset.id || "", name: el.dataset.name || "", title: el.dataset.title || "Document", url: urlSafe, at: new Date().toISOString() }, ...bookmarks];
      saveStore(K.bookmarks, bookmarks);
      msg = "Document bookmarks updated.";
      renderTab();
    } else if (act === "bookmark-del") {
      bookmarks = bookmarks.filter((_, i) => i !== Number(el.dataset.idx));
      saveStore(K.bookmarks, bookmarks);
      renderWorkspace();
    } else if (act === "sub-series-toggle") {
      const k = el.dataset.series || "";
      if (k) {
        subSeriesOn[k] = !(subSeriesOn[k] !== false);
        renderTab();
      }
    } else if (act === "perf-range") {
      perfRange = el.dataset.range || "ALL";
      renderTab();
    } else if (act === "perf-bench-toggle") {
      perfShowBenchmark = !perfShowBenchmark;
      renderTab();
    } else if (act === "lifecycle-refresh") {
      extraCache.delete(`${id}:lifecycle`);
      extraErrors.delete(`${id}:lifecycle`);
      ensureExtra(id, "lifecycle");
      renderTab();
    } else if (act === "calendar-view") {
      calView = el.dataset.view === "week" ? "week" : el.dataset.view === "list" ? "list" : "month";
      calError = "";
      void loadCalendar();
    } else if (act === "calendar-prev" || act === "calendar-next") {
      const dir = act === "calendar-prev" ? -1 : 1;
      if (calView === "week") calAnchor = addDays(calAnchor, dir * 7);
      else {
        calMonth = monthAdd(calMonth, dir);
        calAnchor = `${calMonth}-01`;
      }
      calError = "";
      void loadCalendar();
    } else if (act === "calendar-today") {
      calAnchor = todayStr();
      calMonth = calAnchor.slice(0, 7);
      calError = "";
      void loadCalendar();
    } else if (act === "calendar-retry") {
      calError = "";
      void loadCalendar();
    } else if (act === "compare-reset") {
      compareFilter = { from: "", to: "", country: "all" };
      renderCompare();
    }
  });

  section.addEventListener("change", (ev) => {
    const input = ev.target as HTMLInputElement;
    if (input.matches("[data-ii-cal-date]") && input.value) {
      calAnchor = input.value;
      calMonth = input.value.slice(0, 7);
      calError = "";
      void loadCalendar();
    }
  });

  const showChartTip = (ev: PointerEvent) => {
    const host = (ev.target as HTMLElement).closest<HTMLElement>("[data-chart-id]");
    if (!host) return;
    const model = chartModels.get(host.dataset.chartId || "");
    const svg = host.querySelector("svg");
    const tip = host.querySelector<HTMLElement>(".ii-chart-tip");
    if (!model || !svg || !tip || !model.cols.length) return;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const frac = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
    const vbX = frac * model.W;
    let best = model.cols[0];
    let bestD = Infinity;
    for (const c of model.cols) {
      const d = Math.abs(c.x - vbX);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    tip.innerHTML = model.tip(best);
    tip.hidden = false;
    const pct = Math.min(88, Math.max(12, (best.x / model.W) * 100));
    tip.style.left = `${pct}%`;
    tip.style.right = "auto";
    tip.style.transform = pct > 60 ? "translateX(-85%)" : pct < 30 ? "translateX(-15%)" : "translateX(-50%)";
  };
  section.addEventListener("pointermove", showChartTip);
  section.addEventListener("pointerdown", showChartTip);
  section.addEventListener("pointerout", (ev) => {
    const from = (ev.target as HTMLElement).closest<HTMLElement>("[data-chart-id]");
    if (!from) return;
    const to = ev.relatedTarget as Node | null;
    if (to && from.contains(to)) return;
    const tip = from.querySelector<HTMLElement>(".ii-chart-tip");
    if (tip) tip.hidden = true;
  });

  section.addEventListener("submit", (ev) => {
    const form = ev.target as HTMLFormElement;
    if (form.matches("[data-ii-radar-form]")) {
      ev.preventDefault();
      const f = (name: string) => (form.querySelector(`[data-ii-f="${name}"]`) as HTMLInputElement | HTMLSelectElement | null)?.value ?? "";
      radarState = { q: f("q"), status: f("status") || "all", market: f("market") || "all", exchange: f("exchange") || "all", from: f("from"), to: f("to"), minSize: f("minSize"), maxSize: f("maxSize"), sort: f("sort") || "date-asc", page: 1 };
      void loadRadar();
    } else if (form.matches("[data-ii-search-form]")) {
      ev.preventDefault();
      const input = form.querySelector<HTMLInputElement>("[data-ii-search-input]");
      void runSearch(input?.value || "");
    } else if (form.matches("[data-ii-ai-form]")) {
      ev.preventDefault();
      const input = form.querySelector<HTMLInputElement>("[data-ii-ai-q]");
      void askAi(input?.value || "");
    } else if (form.matches("[data-ii-note-form]")) {
      ev.preventDefault();
      const input = form.querySelector<HTMLTextAreaElement>("[data-ii-note-text]");
      const text = (input?.value || "").trim().slice(0, 1000);
      if (!selected || !text) return;
      const item = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text, at: new Date().toISOString() };
      notes[selected.id] = [item, ...(notes[selected.id] || [])].slice(0, 50);
      saveStore(K.notes, notes);
      msg = "Note saved on this device.";
      renderWorkspace();
    } else if (form.matches("[data-ii-compare-form]")) {
      ev.preventDefault();
      const f = (name: string) => (form.querySelector(`[data-ii-cf="${name}"]`) as HTMLInputElement | HTMLSelectElement | null)?.value ?? "";
      compareFilter = { from: f("from"), to: f("to"), country: f("country") || "all" };
      compareMetric = f("metric") || "issueSize";
      renderCompare();
    } else if (form.matches("[data-ii-tag-form]")) {
      ev.preventDefault();
      const input = form.querySelector<HTMLInputElement>("[data-ii-tag-text]");
      const tag = (input?.value || "").trim().replace(/[<>]/g, "").slice(0, 24);
      if (!selected || !tag) return;
      const list = tags[selected.id] || [];
      if (!list.includes(tag) && list.length < 12) tags[selected.id] = [...list, tag];
      saveStore(K.tags, tags);
      msg = "Tag added.";
      renderWorkspace();
    }
  });

  quickSearch.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    const q = quickSearch.value.trim();
    if (!q) return;
    setTab("search");
    void runSearch(q);
  });

  renderSelectedBar();
  setTab("radar");
  void loadRadar();

  // Route /ipo-intelligence opens this section directly.
  const openFromPath = () => {
    if (window.location.pathname.replace(/\/+$/, "") !== "/ipo-intelligence") return;
    const jump = () => {
      const el = document.getElementById("ipo-intelligence");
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
  window.addEventListener("akverse:ipo-intel-route", openFromPath);
  openFromPath();
}
