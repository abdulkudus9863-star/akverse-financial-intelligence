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

  /* Subscription, ownership and listing performance load as separate requests so each API call stays light. */
  const ensureExtra = (id: string, kind: "subscription" | "ownership" | "performance", after?: () => void) => {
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
        else if (tab === kind) renderTab();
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
      const histSeries = hist.filter((h: any) => h.total != null).map((h: any) => ({ t: h.date, c: Number(h.total) }));
      const histChart = histSeries.length >= 2 ? lineChart(histSeries, "Daily total subscription times", "daily snapshots") : "";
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
        <div class="ii-card">${cardHead("Daily demand", hist.length ? `${hist.length} DAY${hist.length === 1 ? "" : "S"} STORED` : "NO DAILY SNAPSHOTS YET")}
          ${histChart}
          ${histTable}
          <p class="ii-muted">${esc(s.historyNote || "Day-wise subscription history is not available.")}</p>
        </div>
        ${sourcesList(p, ex ? ex.sources || [] : [])}`;
    });
  };

  const lineChart = (series: { t: string; c: number }[], label: string, metaWord = "daily closes"): string => {
    if (!series.length) return "";
    const w = 720;
    const h = 180;
    const vals = series.map((s) => s.c);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const pts = series.map((s, i) => `${((i / Math.max(1, series.length - 1)) * w).toFixed(1)},${(h - 14 - ((s.c - min) / span) * (h - 28)).toFixed(1)}`).join(" ");
    return `<div class="ii-chart"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#00E676" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" /><line x1="0" x2="${w}" y1="${h - 14}" y2="${h - 14}" stroke="rgba(191,197,202,0.18)" stroke-width="1" /></svg><div class="ii-chart-meta"><span>${esc(series[0].t)}</span><span>${series.length} ${esc(metaWord)} · low ${esc(fmtNum(min))} · high ${esc(fmtNum(max))}</span><span>${esc(series[series.length - 1].t)}</span></div></div>`;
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
          ${lineChart(pf.series || [], `Daily closing price since listing for ${p.deal.name}`)}
          <ul class="ii-list">${(pf.notes || []).map((n: string) => `<li>${esc(n)}</li>`).join("")}</ul>`
        : empty("LISTING PERFORMANCE UNAVAILABLE", esc(pf.note || "No reliable market price source is available for this IPO yet."));
      return `
        ${statusLine(p)}
        <div class="ii-card">${cardHead("11 · Listing Performance", pf.available ? "DELAYED · YAHOO DAILY" : "UNAVAILABLE", pf.available ? "green" : "amber")}${card}</div>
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
    const names = ids.map((id) => {
      const p = profiles.find((x) => x.deal.id === id);
      return p ? p.deal.name : id;
    });
    const row = (label: string, fn: (p: Profile) => string) => `<tr><td>${esc(label)}</td>${ids.map((id) => {
      const p = profiles.find((x) => x.deal.id === id);
      return `<td>${p ? fn(p) : "<i>Loading…</i>"}</td>`;
    }).join("")}</tr>`;
    const money = (v: any, cur: string) => (v && v.value != null ? esc(fmtMoney(v.value, cur)) : "—");
    const subCell = (p: Profile) => (p.subscription && p.subscription.available ? `${esc(fmtNum(p.subscription.total))}×` : "—");
    const perfOf = (p: Profile) => { const ex = extraCache.get(`${p.deal.id}:performance`); return (ex && ex.performance) || p.performance || {}; };
    const table = `
      <div class="ii-table-wrap"><table class="ii-table ii-compare"><thead><tr><th>Measure</th>${ids.map((id) => `<th>${esc(names[ids.indexOf(id)] || id)} <button type="button" class="ii-mini" data-ii-act="compare-remove" data-id="${esc(id)}">REMOVE</button></th>`).join("")}</tr></thead><tbody>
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
      <div class="ii-card">${cardHead("IPO COMPARISON LAB", `${ids.length} SELECTED`)}<p class="ii-muted">Values are shown as reported by each source in its own reporting currency. Comparisons across currencies are not converted. “—” means not published by the connected sources. Subscription is a delayed NSE snapshot. Listing returns use delayed daily data. Source and as-of times are in each IPO profile.</p>${table}<p class="ii-muted">* Issue size estimated by the feed from shares × price band high.</p>${compareLoading ? `<p class="ii-muted">Loading missing profiles…</p>` : ""}</div>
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
    renderTab();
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
    }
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
