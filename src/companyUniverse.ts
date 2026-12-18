import { COMPANY_UNIVERSE } from "./content";
import "./companyUniverse.css";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function trunc(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function cleanName(s: string): string {
  return s.replace(/\.+$/, "");
}

function safeUrl(raw: string): string {
  return /^https?:\/\//i.test(raw) ? raw : "";
}

/* ---------------- shared formatting ---------------- */
function fmtMoney(v: number, currency = "USD", compact = true): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      notation: compact ? "compact" : "standard",
      maximumFractionDigits: 2,
      minimumFractionDigits: compact ? 0 : 2,
    }).format(v);
  } catch {
    return `${v.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency || ""}`.trim();
  }
}

function fmtNum(v: number, digits = 2): string {
  return v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function fmtQty(v: number): string {
  try {
    return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v);
  } catch {
    return v.toLocaleString("en-US");
  }
}

function fmtDateTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
}

function labelQuery(label: string): string {
  const m = label.match(/\(([A-Za-z0-9.\-]{1,12})\)\s*$/);
  return m ? m[1] : label;
}

/* ---------------- types (mirror of worker.js responses) ---------------- */
type SearchItem = {
  kind?: string;
  cik: string;
  lei?: string;
  name: string;
  ticker: string;
  symbol?: string;
  exchange: string;
  exchangeCode?: string;
  region?: string;
  source?: string;
};
type CompanyRef = {
  kind: "sec" | "global";
  cik: string;
  lei: string;
  symbol: string;
  ticker: string;
  name: string;
  exchange: string;
};
type FlowVal = { value: number; end: string; start?: string; fy: number | null; form: string; filed: string; unit?: string; tag?: string };
type Financials = {
  source: string;
  available: boolean;
  error: string;
  revenue: FlowVal | null;
  grossProfit?: FlowVal | null;
  operatingIncome?: FlowVal | null;
  netIncome: FlowVal | null;
  epsDiluted: FlowVal | null;
  dividendsPerShare: FlowVal | null;
  totalAssets: FlowVal | null;
  totalLiabilities: FlowVal | null;
  stockholdersEquity: FlowVal | null;
  cash: FlowVal | null;
  freeCashFlow?: FlowVal | null;
  shares: FlowVal | null;
};
type Quote = { symbol: string; price: number; currency: string; exchange: string; asOf: string };
type Derived = { value: number; currency?: string; unit?: string; basis: string } | null;
type Filing = { form: string; date: string; title: string; url: string; indexUrl: string };
type Profile = {
  status: string;
  kind?: string;
  fetchedAt: string;
  sources: { name: string; url: string; available?: boolean }[];
  company: { cik: string; lei?: string; symbol?: string; name: string; ticker: string; tickers: string[]; exchanges: string[] };
  overview: {
    legalName: string;
    lei?: string;
    cik: string;
    tickers: string[];
    exchanges: string[];
    symbol?: string;
    sic: string;
    sicDescription: string;
    entityType: string;
    category: string;
    fiscalYearEnd: string;
    stateOfIncorporation: string;
    jurisdiction?: string;
    legalForm?: string;
    entityCategory?: string;
    registrationStatus?: string;
    registeredAs?: string;
    registeredAt?: string;
    managingLou?: string;
    registeredDate?: string;
    registryUpdated?: string;
    entityStatus?: string;
    headquarters: { street: string; city: string; region: string; country: string; zip: string };
    legalAddress?: { street: string; city: string; region: string; country: string; zip: string };
    phone: string;
    website: string;
    investorWebsite: string;
    formerNames: { name: string; from: string; to: string }[];
    description: string;
  };
  financials: Financials & { currency: string };
  quote: Quote | null;
  derived: { marketCap: Derived; peRatio: Derived; dividendYield: Derived };
  filings: Filing[];
  notes: string[];
  message?: string;
};
type Parent = {
  lei: string;
  name: string;
  otherNames?: string[];
  jurisdiction: string;
  status: string;
  registration?: string;
  relation: string;
  relationType: string;
  since: string;
};
type Child = { name: string; lei: string; jurisdiction: string; status: string; registration?: string };
type Ownership = {
  status: string;
  kind?: string;
  symbol?: string;
  lei?: string;
  fetchedAt: string;
  source: string;
  sourceUrl: string;
  company: { cik: string; lei?: string; name: string; ticker: string };
  entity: { lei: string; legalName: string; otherNames: string[]; jurisdiction: string; status: string; registration: string; matchScore: number | null; matchedOn: string } | null;
  matchedBy: string;
  parents: Parent[];
  children: Child[];
  childrenTotal: number;
  childrenError: string;
  note?: string;
  message?: string;
  percentagesPublished: boolean;
};
type CompareColumn = {
  cik: string;
  status: string;
  name: string;
  ticker: string;
  exchange: string;
  headquarters?: { city: string; region: string };
  currency?: string;
  financials?: Financials & { currency: string };
  quote?: Quote | null;
  derived?: { marketCap: Derived; peRatio: Derived; dividendYield: Derived };
  message?: string;
};

async function apiGet(path: string): Promise<Record<string, unknown>> {
  const res = await fetch(path, { headers: { accept: "application/json" } });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) throw new Error((data && typeof data.message === "string" && data.message) || `Request failed (${res.status})`);
  if (!data) throw new Error("Empty response");
  if (data.status === "error") throw new Error(typeof data.message === "string" ? data.message : "Request failed");
  return data;
}

/* ---------------- static markup config ---------------- */
const TABS: { id: string; label: string; soon?: boolean }[] = [
  { id: "search", label: "COMPANY SEARCH" },
  { id: "profile", label: "PROFILE" },
  { id: "relationships", label: "RELATIONSHIPS" },
  { id: "ownership", label: "OWNERSHIP" },
  { id: "compare", label: "COMPARE" },
  { id: "watchlist", label: "WATCHLISTS" },
  { id: "filings", label: "FILINGS" },
  { id: "events", label: "EVENTS", soon: true },
  { id: "ai", label: "AI RESEARCH", soon: true },
];

const EXCHANGES = ["All exchanges", "NYSE", "Nasdaq", "CBOE", "OTC", "TXSE", "Other"];

const CAP_TAGS: { text: string; cls: string }[] = [
  { text: "LIVE · SEC EDGAR + GLOBAL LISTINGS", cls: "green" },
  { text: "LIVE · SEC XBRL + GLOBAL REGISTRY", cls: "green" },
  { text: "PARTIAL · GLEIF OWNERSHIP LINKS ONLY", cls: "amber" },
  { text: "LIVE · GLEIF", cls: "green" },
  { text: "COMING SOON", cls: "" },
  { text: "LIVE · SEC XBRL + GLOBAL ANNUAL FINANCIALS", cls: "green" },
  { text: "LIVE · RECENT SEC FILINGS", cls: "green" },
  { text: "COMING SOON", cls: "" },
  { text: "COMING SOON", cls: "" },
  { text: "COMING SOON", cls: "" },
  { text: "LOCAL · THIS DEVICE", cls: "green" },
  { text: "WATCHLISTS LOCAL · ALERTS COMING SOON", cls: "amber" },
];

const STORE_COMPARE = "akverse-universe-compare-v2";
const STORE_WATCH = "akverse-universe-watchlists-v1";

type WatchList = { id: string; name: string; items: string[] };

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
    /* Storage may be blocked; the workspace still works for this visit. */
  }
}

/* ---------------- section markup ---------------- */
export function companyUniverseMarkup(): string {
  return `
  <section class="section" id="company-universe" data-idx="8" aria-labelledby="company-universe-title">
    <div class="section-inner">
      <div class="panel cu-panel">
        <div class="cu-head">
          <div>
            <div class="eyebrow">08 / AKVERSE Company Universe</div>
            <h2 class="section-title" id="company-universe-title">The connected intelligence of <em>global business.</em></h2>
            <p class="lede">${esc(COMPANY_UNIVERSE.intro)}</p>
          </div>
          <div class="cu-status">
            <span class="label">Workspace status</span>
            <span class="tag green">LIVE DATA</span>
            <span class="tag">SEC EDGAR · GLEIF · YAHOO</span>
          </div>
        </div>

        <div class="cu-notice" role="note">
          <i aria-hidden="true"></i>
          <span><b>REAL COMPANY RECORDS FROM PUBLIC SOURCES.</b> Search covers US-listed SEC registrants and global company listings. SEC records show SEC EDGAR profiles, XBRL financials, filings and comparison. Global companies show a Yahoo Finance listing, price and annual reported financials, plus a GLEIF legal entity record and ownership links when a match is found (control relationships, no percentages). Financial figures are shown only where the source publishes them; missing fields are marked not reported. Values are for research only, not investment advice.</span>
        </div>

        <div class="cu-workspace">
          <div class="cu-tabs" role="tablist" aria-label="Company Universe workspace">
            ${TABS.map(
              (t, i) =>
                `<button class="cu-tab" type="button" role="tab" data-cu-tab="${t.id}" aria-selected="${i === 0}">${esc(t.label)}${t.soon ? ' <em>SOON</em>' : ""}</button>`,
            ).join("")}
          </div>

          <div class="cu-selected" data-cu-selected hidden>
            <span class="label">SELECTED COMPANY</span>
            <b data-cu-selected-name></b>
            <button class="btn small" type="button" data-cu-go-search>CHANGE COMPANY</button>
          </div>

          <!-- SEARCH -->
          <div class="cu-pane" data-cu-pane="search" role="tabpanel">
            <div class="cu-pane-head">
              <div>
                <div class="label">Global company discovery · SEC EDGAR + Yahoo Finance + GLEIF</div>
                <h3>Company search</h3>
                <p class="cu-hint">Search US-listed SEC registrants and global company listings by name or ticker. Global listings open a profile with a Yahoo Finance price, annual reported financials and, when matched, a GLEIF legal entity record.</p>
              </div>
              <span class="tag green">LIVE · SEC + GLOBAL</span>
            </div>
            <form class="cu-search" data-cu-search-form novalidate>
              <label class="cu-field cu-field-grow"><span>COMPANY NAME OR TICKER</span>
                <input type="search" data-cu-query placeholder="For example, Apple, Toyota or NESN.SW" autocomplete="off" maxlength="80" />
              </label>
              <label class="cu-field"><span>EXCHANGE</span>
                <select data-cu-exchange>${EXCHANGES.map((r) => `<option>${esc(r)}</option>`).join("")}</select>
              </label>
              <button class="btn small primary cu-search-btn" type="submit">SEARCH</button>
            </form>
            <div class="cu-result" data-cu-search-result aria-live="polite">
              <div class="cu-empty">
                <b>SEARCH COMPANY RECORDS · SEC EDGAR + GLOBAL LISTINGS</b>
                <p>Type a company name or ticker and run a search. SEC results come from the US-listed SEC registrant list. Global listings come from Yahoo Finance, for example Toyota (7203.T), Samsung (005930.KS) or Nestlé (NESN.SW). The Exchange filter applies to SEC listings only; keep All exchanges to include global listings.</p>
              </div>
            </div>
            <div class="cu-plan">
              <div><span class="label">Result fields</span><p>Name · Ticker · Exchange · SEC CIK or global listing. SEC profiles add headquarters, sector, financials and filings. Global profiles add a price, annual reported financials from Yahoo Finance, GLEIF legal entity details and ownership links when matched.</p></div>
              <div><span class="label">Connected sources</span><p>SEC EDGAR (US registrants, XBRL financials, filings) · Yahoo Finance (global listings, share prices and annual financials) · GLEIF (global legal entity registry, ownership and subsidiaries).</p></div>
            </div>
          </div>

          <!-- PROFILE -->
          <div class="cu-pane" data-cu-pane="profile" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Company profile · SEC EDGAR + GLOBAL REGISTRY</div>
                <h3 data-cu-profile-name>NO COMPANY SELECTED</h3>
                <p class="cu-hint" data-cu-profile-note>Search for a company and select a result to load its profile from SEC EDGAR or the global sources.</p>
              </div>
              <span class="tag" data-cu-profile-tag>LIVE · COMPANY DATA</span>
            </div>
            <div class="cu-profile-grid" data-cu-profile-body>
              <div class="cu-empty"><b>CHOOSE A COMPANY</b><p>Open Company Search and select a company. Its profile, financials, filings and latest price will load here.</p><div class="cu-actions"><button class="btn small" type="button" data-cu-go-search>OPEN COMPANY SEARCH</button></div></div>
            </div>
          </div>

          <!-- RELATIONSHIPS -->
          <div class="cu-pane" data-cu-pane="relationships" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Corporate relationship graph · GLEIF</div>
                <h3>Relationship map</h3>
                <p class="cu-hint" data-cu-graph-hint>Select a company to draw its parent and subsidiary control links from GLEIF. Supply and partnership links are not in this source.</p>
              </div>
              <span class="tag" data-cu-graph-tag>SELECT A COMPANY</span>
            </div>
            <div class="cu-graph-tools" role="group" aria-label="Relationship layers">
              <button class="chip" type="button" data-cu-layer="all" aria-pressed="true">ALL LAYERS</button>
              <button class="chip" type="button" data-cu-layer="ownership" aria-pressed="false">OWNERSHIP</button>
              <button class="chip" type="button" data-cu-layer="subsidiary" aria-pressed="false">SUBSIDIARIES</button>
              <button class="chip" type="button" data-cu-layer="partner" aria-pressed="false">PARTNERSHIPS</button>
            </div>
            <div class="cu-graph-wrap" data-cu-graph-wrap>
              <div class="cu-empty"><b>NO COMPANY SELECTED</b><p>Open Company Search and select a company to view its GLEIF ownership and subsidiary links.</p><div class="cu-actions"><button class="btn small" type="button" data-cu-go-search>OPEN COMPANY SEARCH</button></div></div>
            </div>
            <div class="cu-node-info" data-cu-node-info aria-live="polite"><span class="label">Selected node</span><p>Click or focus a node to inspect its GLEIF record.</p></div>
          </div>

          <!-- OWNERSHIP -->
          <div class="cu-pane" data-cu-pane="ownership" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Ownership and subsidiary explorer · GLEIF</div>
                <h3 data-cu-own-title>Ownership tree</h3>
                <p class="cu-hint" data-cu-own-hint>Select a company to load its ultimate parent, direct parent and direct subsidiaries from GLEIF. GLEIF publishes control relationships, not exact ownership percentages.</p>
              </div>
              <span class="tag" data-cu-own-tag>SELECT A COMPANY</span>
            </div>
            <p class="cu-hint" data-cu-own-match></p>
            <div class="cu-own-controls">
              <label class="cu-field"><span>DISPLAY DEPTH</span>
                <select data-cu-depth>
                  <option value="1">1 level</option>
                  <option value="2">2 levels</option>
                  <option value="3">3 levels</option>
                  <option value="4" selected>4 levels (full tree)</option>
                </select>
              </label>
            </div>
            <div class="cu-tree" data-cu-tree>
              <div class="cu-empty"><b>NO COMPANY SELECTED</b><p>Open Company Search and select a company to view its ownership and subsidiary records.</p><div class="cu-actions"><button class="btn small" type="button" data-cu-go-search>OPEN COMPANY SEARCH</button></div></div>
            </div>
            <p class="cu-hint" data-cu-own-note>Ownership percentages are not published by GLEIF, so no percentage threshold is applied and no percentage is estimated.</p>
          </div>

          <!-- COMPARE -->
          <div class="cu-pane" data-cu-pane="compare" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Financial intelligence and comparison · SEC XBRL</div>
                <h3>Company comparison</h3>
                <p class="cu-hint">Add up to three SEC-registered companies by name or ticker. Each column shows the latest annual figures from SEC XBRL filings and the latest price from Yahoo Finance. Global listings use Yahoo Finance figures, not SEC XBRL, so they are not added to this table.</p>
              </div>
              <span class="tag green">LIVE · SEC + YAHOO</span>
            </div>
            <form class="cu-inline-form" data-cu-compare-form novalidate>
              <input type="text" data-cu-compare-input placeholder="Add company name or ticker, for example MSFT" aria-label="Company name or ticker" maxlength="60" />
              <button class="btn small primary" type="submit">ADD TO COMPARE</button>
            </form>
            <p class="cu-msg" data-cu-compare-msg aria-live="polite"></p>
            <div data-cu-compare></div>
            <p class="cu-hint" data-cu-compare-foot>Add up to three companies. Values stay on this device as tickers only; financial data is fetched live from the read-only company API.</p>
          </div>

          <!-- WATCHLISTS -->
          <div class="cu-pane" data-cu-pane="watchlist" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Company watchlists and alerts</div>
                <h3>Private watchlists · local to this device</h3>
                <p class="cu-hint">Create lists and add companies from search. Lists are saved in this browser only and are not uploaded.</p>
              </div>
              <span class="tag green">LOCAL · THIS DEVICE</span>
            </div>
            <form class="cu-inline-form" data-cu-wl-form novalidate>
              <input type="text" data-cu-wl-input placeholder="New watchlist name" aria-label="New watchlist name" maxlength="40" />
              <button class="btn small primary" type="submit">CREATE LIST</button>
            </form>
            <p class="cu-msg" data-cu-wl-msg aria-live="polite"></p>
            <div data-cu-watchlists></div>
            <div class="cu-alert-box">
              <span class="tag amber">ALERTS · COMING SOON</span>
              <p>Price, filing and event alerts need a notification service. No alerts are sent and no notification is scheduled.</p>
            </div>
          </div>

          <!-- FILINGS -->
          <div class="cu-pane" data-cu-pane="filings" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Document and filing intelligence · SEC EDGAR</div>
                <h3>Recent SEC filings</h3>
                <p class="cu-hint">The latest annual, quarterly and current reports for the selected SEC registrant, with direct links to SEC EDGAR. Non-SEC global companies do not have SEC filings here. Full-text search of older filings is not connected yet.</p>
              </div>
              <span class="tag green">LIVE · RECENT FILINGS</span>
            </div>
            <div data-cu-filings-body>
              <div class="cu-empty"><b>NO COMPANY SELECTED</b><p>Open Company Search and select a company to list its recent SEC filings.</p><div class="cu-actions"><button class="btn small" type="button" data-cu-go-search>OPEN COMPANY SEARCH</button></div></div>
            </div>
          </div>

          <!-- EVENTS -->
          <div class="cu-pane" data-cu-pane="events" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Corporate events timeline</div>
                <h3>Company events · coming soon</h3>
                <p class="cu-hint">Dated corporate events will appear on one timeline with source links.</p>
              </div>
              <span class="tag amber">COMING SOON · NOT CONNECTED</span>
            </div>
            <div class="cu-soon-grid">
              <div><b>Event types</b><p>Earnings results, mergers and acquisitions, leadership changes, dividends, capital raises.</p></div>
              <div><b>Timeline view</b><p>Events grouped by year with filters and links to the source document.</p></div>
              <div><b>Current state</b><p>No event data is connected, so the timeline is empty. Nothing is filled with sample events.</p></div>
            </div>
          </div>

          <!-- AI -->
          <div class="cu-pane" data-cu-pane="ai" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">AI research assistant and analyst</div>
                <h3>AI research · coming soon</h3>
                <p class="cu-hint">The assistant will answer company questions with cited sources, and the analyst will build comparisons and research reports. Neither is connected yet.</p>
              </div>
              <span class="tag amber">COMING SOON · NOT CONNECTED</span>
            </div>
            <form class="cu-ai-form" data-cu-ai-form novalidate>
              <label class="cu-field cu-field-grow"><span>RESEARCH QUESTION</span>
                <input type="text" placeholder="AI research is not available yet" aria-label="AI research question" disabled />
              </label>
              <button class="btn small" type="button" disabled>ASK · COMING SOON</button>
            </form>
            <p class="cu-hint">No AI answers, summaries or reports are generated. Answers will only be shown once a connected data source and a working citation system are in place.</p>
          </div>
        </div>

        <div class="cu-cap">
          <div class="label">Capability status</div>
          <div class="cu-cap-grid">
            ${COMPANY_UNIVERSE.features
              .map(
                (f, i) => `
              <div class="cu-cap-item">
                <span class="cu-num">${String(i + 1).padStart(2, "0")}</span>
                <div><b>${esc(f.title)}</b><p>${esc(f.desc)}</p><span class="tag ${CAP_TAGS[i]?.cls ?? ""}">${esc(CAP_TAGS[i]?.text ?? "COMING SOON")}</span></div>
              </div>`,
              )
              .join("")}
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

/* ---------------- mount ---------------- */
export function mountCompanyUniverse(root: ParentNode): void {
  const section = root.querySelector<HTMLElement>("#company-universe");
  if (!section) return;
  const $ = <T extends Element>(sel: string): T => section.querySelector(sel) as T;
  const $$ = <T extends Element>(sel: string): T[] => Array.from(section.querySelectorAll<T>(sel));

  /* ---------------- tabs ---------------- */
  const tabs = $$<HTMLButtonElement>("[data-cu-tab]");
  const panes = $$<HTMLElement>("[data-cu-pane]");
  const selectTab = (name: string) => {
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.cuTab === name)));
    panes.forEach((p) => {
      p.hidden = p.dataset.cuPane !== name;
    });
  };

  /* ---------------- persistent state ---------------- */
  const loadStoredCompare = (): CompanyRef[] => {
    const stored = loadStore<unknown>(STORE_COMPARE, []);
    if (!Array.isArray(stored)) return [];
    return stored
      .filter(
        (x): x is CompanyRef =>
          Boolean(x) &&
          typeof x === "object" &&
          typeof (x as CompanyRef).cik === "string" &&
          typeof (x as CompanyRef).ticker === "string" &&
          typeof (x as CompanyRef).name === "string",
      )
      .slice(0, 3)
      .map((x) => ({ kind: "sec" as const, cik: x.cik, lei: "", symbol: "", ticker: x.ticker, name: x.name, exchange: "" }));
  };
  const storedWatch = loadStore<unknown>(STORE_WATCH, []);
  let watchlists: WatchList[] = Array.isArray(storedWatch)
    ? storedWatch
        .filter(
          (w): w is WatchList =>
            Boolean(w) &&
            typeof w === "object" &&
            typeof (w as WatchList).id === "string" &&
            typeof (w as WatchList).name === "string" &&
            Array.isArray((w as WatchList).items),
        )
        .map((w) => ({ id: w.id, name: w.name, items: w.items.filter((x): x is string => typeof x === "string") }))
    : [];

  let selected: CompanyRef | null = null;
  let profileData: Profile | null = null;
  let profileError = "";
  let profileLoading = false;
  let profileSeq = 0;
  let ownershipData: Ownership | null = null;
  let ownershipError = "";
  let ownershipLoading = false;
  let ownershipSeq = 0;
  let graphLayer = "all";
  let graphInfo = new Map<string, { title: string; body: string }>();
  let graphSummary = "";
  let searchItems = new Map<string, SearchItem>();

  /* ---------------- elements ---------------- */
  const selectedBar = $<HTMLElement>("[data-cu-selected]");
  const selectedName = $<HTMLElement>("[data-cu-selected-name]");
  const profileName = $<HTMLElement>("[data-cu-profile-name]");
  const profileNote = $<HTMLElement>("[data-cu-profile-note]");
  const profileTag = $<HTMLElement>("[data-cu-profile-tag]");
  const profileBody = $<HTMLElement>("[data-cu-profile-body]");
  const graphHint = $<HTMLElement>("[data-cu-graph-hint]");
  const graphTag = $<HTMLElement>("[data-cu-graph-tag]");
  const graphWrap = $<HTMLElement>("[data-cu-graph-wrap]");
  const nodeInfo = $<HTMLElement>("[data-cu-node-info]");
  const ownTitle = $<HTMLElement>("[data-cu-own-title]");
  const ownHint = $<HTMLElement>("[data-cu-own-hint]");
  const ownTag = $<HTMLElement>("[data-cu-own-tag]");
  const ownMatch = $<HTMLElement>("[data-cu-own-match]");
  const ownNote = $<HTMLElement>("[data-cu-own-note]");
  const treeHost = $<HTMLElement>("[data-cu-tree]");
  const depthSelect = $<HTMLSelectElement>("[data-cu-depth]");
  const filingsBody = $<HTMLElement>("[data-cu-filings-body]");
  const compareHost = $<HTMLElement>("[data-cu-compare]");
  const compareMsg = $<HTMLElement>("[data-cu-compare-msg]");
  const compareInput = $<HTMLInputElement>("[data-cu-compare-input]");
  const compareFoot = $<HTMLElement>("[data-cu-compare-foot]");
  const watchHost = $<HTMLElement>("[data-cu-watchlists]");
  const watchMsg = $<HTMLElement>("[data-cu-wl-msg]");
  const watchForm = $<HTMLFormElement>("[data-cu-wl-form]");
  const watchInput = $<HTMLInputElement>("[data-cu-wl-input]");
  const searchForm = $<HTMLFormElement>("[data-cu-search-form]");
  const queryInput = $<HTMLInputElement>("[data-cu-query]");
  const exchangeSelect = $<HTMLSelectElement>("[data-cu-exchange]");
  const searchResult = $<HTMLElement>("[data-cu-search-result]");

  const searchPrompt = (): string =>
    `<div class="cu-empty"><b>NO COMPANY SELECTED</b><p>Open Company Search and select a company to load live records from SEC EDGAR, Yahoo Finance and GLEIF.</p><div class="cu-actions"><button class="btn small" type="button" data-cu-go-search>OPEN COMPANY SEARCH</button></div></div>`;

  const renderSelectedBar = () => {
    if (!selected) {
      selectedBar.hidden = true;
      selectedName.textContent = "";
      return;
    }
    selectedBar.hidden = false;
    selectedName.textContent = selected.kind === "global"
      ? `${selected.name}${selected.ticker ? ` · ${selected.ticker}` : ""} · ${selected.lei ? `LEI ${selected.lei}` : "Global listing"}`
      : `${selected.name}${selected.ticker ? ` · ${selected.ticker}` : ""} · CIK ${selected.cik}`;
  };

  /* ---------------- profile ---------------- */
  const renderProfile = () => {
    if (!selected) {
      profileName.textContent = "NO COMPANY SELECTED";
      profileNote.textContent = "Search for a company and select a result to load its profile from SEC EDGAR or the global sources.";
      profileTag.className = "tag";
      profileTag.textContent = "LIVE · COMPANY DATA";
      profileBody.innerHTML = searchPrompt();
      return;
    }
    if (profileLoading && !profileData) {
      profileName.textContent = selected.name.toUpperCase();
      const globalLoading = selected.kind === "global";
      profileNote.textContent = globalLoading
        ? `Fetching global listing price, annual financials and GLEIF registry record for ${selected.name}…`
        : `Fetching SEC EDGAR profile, XBRL financials and latest price for ${selected.name}…`;
      profileTag.className = "tag amber";
      profileTag.textContent = globalLoading ? "LOADING · GLOBAL SOURCES" : "LOADING · SEC EDGAR";
      profileBody.innerHTML = globalLoading
        ? `<div class="cu-empty"><b>LOADING PROFILE…</b><p>Reading the Yahoo Finance listing, annual financials and GLEIF legal entity record for ${esc(selected.name)} (${esc(selected.ticker)}).</p></div>`
        : `<div class="cu-empty"><b>LOADING PROFILE…</b><p>Reading SEC submissions, XBRL company facts and the latest share price for ${esc(selected.name)} (CIK ${esc(selected.cik)}).</p></div>`;
      return;
    }
    if (profileError || !profileData || profileData.status === "not-found") {
      const msg = profileError || (profileData && profileData.message) || "Company profile is unavailable.";
      profileName.textContent = selected.name.toUpperCase();
      profileNote.textContent = selected.kind === "global"
        ? `Profile request for global listing ${selected.ticker || selected.name}.`
        : `Profile request for CIK ${selected.cik}.`;
      profileTag.className = "tag amber";
      profileTag.textContent = "UNAVAILABLE";
      profileBody.innerHTML = `<div class="cu-empty"><b>PROFILE UNAVAILABLE</b><p>${esc(msg)}</p><div class="cu-actions"><button class="btn small" type="button" data-cu-retry-profile>TRY AGAIN</button><button class="btn small" type="button" data-cu-go-search>CHANGE COMPANY</button></div></div>`;
      return;
    }
    const p = profileData;
    const o = p.overview;
    const f = p.financials;
    const d = p.derived;
    const isGlobal = p.kind === "global" || (!p.company.cik && Boolean(p.company.symbol || p.company.lei));
    const globalName = p.company.ticker || p.company.lei || selected.ticker || selected.name;
    profileName.textContent = p.company.name.toUpperCase();
    const ex = p.company.exchanges.join(", ") || "Exchange not listed";
    profileNote.textContent = isGlobal
      ? `${globalName} · ${ex} · global listing${p.company.lei ? ` · LEI ${p.company.lei}` : " · no GLEIF entity match"} · loaded ${fmtDateTime(p.fetchedAt)} from Yahoo Finance${p.company.lei ? " and GLEIF" : ""}.`
      : `${p.company.tickers.join(", ") || "No ticker"} · ${ex} · CIK ${p.company.cik} · loaded ${fmtDateTime(p.fetchedAt)} from SEC EDGAR${p.quote ? " and Yahoo Finance" : ""}.`;
    profileTag.className = "tag green";
    profileTag.textContent = isGlobal ? (p.company.lei ? "LIVE · YAHOO + GLEIF" : "LIVE · YAHOO") : "LIVE · SEC EDGAR";

    const block = (title: string, tag: string, tagCls: string, inner: string) =>
      `<div class="cu-block"><div class="cu-block-head"><b>${esc(title)}</b><span class="tag ${tagCls}">${esc(tag)}</span></div>${inner}</div>`;
    const list = (items: [string, string][]) =>
      `<ul>${items.map(([k, v]) => `<li><span>${esc(k)}</span><i>${v}</i></li>`).join("")}</ul>`;

    const hq = [
      o.headquarters.street,
      o.headquarters.city,
      o.headquarters.region,
      o.headquarters.zip,
    ]
      .filter(Boolean)
      .join(", ");
    const site = safeUrl(o.website) || safeUrl(o.investorWebsite);
    const former = o.formerNames.length ? o.formerNames.map((n) => `${n.name} (${n.from} → ${n.to})`).join("; ") : "—";
    const fyEnd = o.fiscalYearEnd && o.fiscalYearEnd.length === 4 ? `${o.fiscalYearEnd.slice(0, 2)}-${o.fiscalYearEnd.slice(2)}` : o.fiscalYearEnd || "—";
    const overviewItems: [string, string][] = isGlobal
      ? [
          ["Global ticker", esc(p.company.symbol || p.company.ticker || "—")],
          ["Exchange", esc(ex)],
          ["Legal entity (GLEIF)", esc(o.lei ? o.legalName : "No GLEIF entity match")],
          ["LEI", esc(o.lei || "Not matched")],
          ["Jurisdiction", esc(o.jurisdiction || "Not published")],
          ["Legal form (ELF code)", esc(o.legalForm || "Not published")],
          ["Entity category", esc(o.entityCategory || "Not published")],
          ["Entity status", esc(o.entityStatus || "Not published")],
          ["Registration status", esc(o.registrationStatus || "Not published")],
          ["Registered as", esc(o.registeredAs || "Not published")],
          ["Headquarters (GLEIF)", esc(hq || "Not published in GLEIF data")],
          ["Registry last updated", esc(o.registryUpdated || "Not published")],
        ]
      : [
          ["Ticker & exchange", esc(`${p.company.tickers.join(", ") || "—"} · ${ex}`)],
          ["CIK", esc(p.company.cik)],
          ["Headquarters", esc(hq || "Not published in SEC data")],
          ["Sector (SEC SIC)", esc(o.sicDescription ? `${o.sicDescription} (${o.sic})` : "Not published")],
          ["Fiscal year end", esc(fyEnd)],
          ["Incorporated in", esc(o.stateOfIncorporation || "Not published")],
          ["Filer category", esc(o.category || o.entityType || "Not published")],
          ["Phone", esc(o.phone || "Not published")],
        ];
    if (!isGlobal) {
      if (site) overviewItems.push(["Website", `<a class="cu-link" href="${esc(site)}" target="_blank" rel="noopener noreferrer">${esc(site.replace(/^https?:\/\//, "").slice(0, 34))}</a>`]);
      if (o.formerNames.length) overviewItems.push(["Former names", esc(former)]);
    }

    const finTag = f.available ? (isGlobal ? "LIVE · YAHOO FUNDAMENTALS" : "LIVE · SEC XBRL") : isGlobal ? "NOT IN THIS SOURCE" : "NOT REPORTED";
    let finList: string;
    if (f.available) {
      const yearOf = (v: FlowVal | null) => (v ? `FY ${v.fy ?? v.end.slice(0, 4)}` : "");
      const money = (label: string, v: FlowVal | null) =>
        [v ? `${label} (${yearOf(v)})` : label, v ? esc(fmtMoney(v.value, f.currency)) : "Not reported"] as [string, string];
      const perShare = (label: string, v: FlowVal | null) =>
        [v ? `${label} (${yearOf(v)})` : label, v ? esc(fmtNum(v.value, 2)) : "Not reported"] as [string, string];
      const finRows: [string, string][] = [money("Revenue", f.revenue)];
      if (f.grossProfit) finRows.push(money("Gross profit", f.grossProfit));
      if (f.operatingIncome) finRows.push(money("Operating income", f.operatingIncome));
      finRows.push(money("Net income", f.netIncome));
      finRows.push(perShare("Diluted EPS", f.epsDiluted), perShare("Dividends per share", f.dividendsPerShare));
      finRows.push(
        money("Total assets", f.totalAssets),
        money("Total liabilities", f.totalLiabilities),
        money("Shareholders' equity", f.stockholdersEquity),
        money("Cash & equivalents", f.cash),
      );
      if (f.freeCashFlow) finRows.push(money("Free cash flow", f.freeCashFlow));
      finList = list(finRows);
    } else {
      finList = `<div class="cu-empty cu-inline-empty"><b>${isGlobal ? "NOT PUBLISHED IN THIS SOURCE" : "FINANCIAL FACTS UNAVAILABLE"}</b><p>${esc(f.error || "No annual XBRL facts were returned for this registrant.")}</p></div>`;
    }

    const marketTag = p.quote ? "LIVE · YAHOO PRICE" : "PRICE UNAVAILABLE";
    const marketList = isGlobal
      ? list([
          ["Share price", p.quote ? esc(`${fmtMoney(p.quote.price, p.quote.currency, false)} · ${fmtDateTime(p.quote.asOf)}`) : "Unavailable"],
          ["Currency", esc(p.quote?.currency || "Not published")],
          ["Listing exchange", esc(p.quote?.exchange || ex)],
          ["Shares outstanding", f.shares ? esc(fmtQty(f.shares.value)) : "Not reported in this source"],
          ["Market capitalisation (estimate)", d.marketCap ? esc(fmtMoney(d.marketCap.value, d.marketCap.currency || f.currency)) : "—"],
          ["P/E ratio (annual EPS)", d.peRatio ? esc(fmtNum(d.peRatio.value, 1)) : "Not reported in this source"],
          ["Dividend yield", d.dividendYield ? esc(`${fmtNum(d.dividendYield.value, 2)}%`) : "Not reported in this source"],
        ])
      : list([
          ["Share price", p.quote ? esc(`${fmtMoney(p.quote.price, p.quote.currency, false)} · ${fmtDateTime(p.quote.asOf)}`) : "Unavailable"],
          ["Market capitalisation (estimate)", d.marketCap ? esc(fmtMoney(d.marketCap.value, d.marketCap.currency || f.currency)) : "—"],
          ["P/E ratio (annual EPS)", d.peRatio ? esc(fmtNum(d.peRatio.value, 1)) : "—"],
          ["Dividend yield", d.dividendYield ? esc(`${fmtNum(d.dividendYield.value, 2)}%`) : "—"],
          ["Shares outstanding", f.shares ? esc(fmtQty(f.shares.value)) : "—"],
        ]);

    const filingItems = p.filings.slice(0, 8);
    const filingList = isGlobal
      ? `<div class="cu-empty cu-inline-empty"><b>NO SEC FILINGS FOR NON-SEC COMPANY</b><p>This company is shown from global listing and GLEIF registry data. It is not an SEC registrant, so SEC EDGAR filings are not listed for it.</p></div>`
      : filingItems.length
        ? `<ul>${filingItems
            .map(
              (fl) =>
                `<li><span><a class="cu-link" href="${esc(safeUrl(fl.url))}" target="_blank" rel="noopener noreferrer">${esc(fl.form)} · ${esc(fl.date)}</a></span><i>↗</i></li>`,
            )
            .join("")}</ul>`
        : `<div class="cu-empty cu-inline-empty"><b>NO RECENT FILINGS LISTED</b><p>SEC EDGAR returned no recent annual, quarterly or current reports for this company.</p></div>`;

    const sourceItems = p.sources.map(
      (s) =>
        `<li><span><a class="cu-link" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>${s.available === false ? " (unavailable in this request)" : ""}</span><i>↗</i></li>`,
    );
    const noteList = `<ul>${p.notes.map((n) => `<li><span>${esc(n)}</span></li>`).join("")}${sourceItems.join("")}</ul>`;

    profileBody.innerHTML = [
      block("Overview", isGlobal ? (o.lei ? "LIVE · YAHOO + GLEIF" : "LIVE · YAHOO") : "LIVE · SEC EDGAR", "green", list(overviewItems)),
      block("Financials · latest annual", finTag, f.available ? "green" : "amber", finList),
      block("Market snapshot", marketTag, p.quote ? "green" : "amber", marketList),
      block(isGlobal ? "SEC filings" : "Recent filings", isGlobal ? "NOT SEC REGISTRANT" : "LIVE · SEC EDGAR", isGlobal ? "amber" : "green", filingList),
      block("Sources and notes", "SOURCES", "", noteList),
    ].join("");
  };

  const loadProfile = async () => {
    if (!selected || profileLoading || profileData) return;
    const seq = ++profileSeq;
    profileLoading = true;
    renderProfile();
    try {
      const profileUrl = selected.kind === "global"
        ? `/api/company?view=profile&symbol=${encodeURIComponent(selected.symbol || selected.ticker)}`
        : `/api/company?view=profile&cik=${encodeURIComponent(selected.cik)}`;
      const data = (await apiGet(profileUrl)) as unknown as Profile;
      if (seq !== profileSeq) return;
      if (data.status === "not-found") {
        profileData = null;
        profileError = data.message || (selected.kind === "global" ? "No global listing data was found for this ticker." : "No SEC registrant was found for this CIK.");
      } else {
        profileData = data;
        profileError = "";
        if (selected && data.company) {
          if (selected.kind === "global") {
            selected = {
              ...selected,
              name: data.company.name || selected.name,
              ticker: data.company.ticker || selected.ticker,
              symbol: data.company.symbol || selected.symbol || selected.ticker,
              lei: data.company.lei || selected.lei,
              exchange: data.company.exchanges?.[0] || selected.exchange,
            };
          } else {
            selected = { ...selected, cik: data.company.cik || selected.cik, ticker: data.company.ticker || selected.ticker, name: data.company.name || selected.name };
          }
          renderSelectedBar();
        }
      }
    } catch (err) {
      if (seq !== profileSeq) return;
      profileError = err instanceof Error ? err.message : String(err);
    } finally {
      if (seq === profileSeq) {
        profileLoading = false;
        renderProfile();
        renderFilings();
      }
    }
  };

  const renderFilings = () => {
    if (!selected) {
      filingsBody.innerHTML = searchPrompt();
      return;
    }
    if (profileLoading && !profileData) {
      filingsBody.innerHTML = selected.kind === "global"
        ? `<div class="cu-empty"><b>LOADING PROFILE…</b><p>Reading the global listing profile for ${esc(selected.name)}.</p></div>`
        : `<div class="cu-empty"><b>LOADING FILINGS…</b><p>Reading the latest SEC EDGAR filings for ${esc(selected.name)}.</p></div>`;
      return;
    }
    if (profileError || !profileData || profileData.status === "not-found") {
      const msg = profileError || (profileData && profileData.message) || "Recent filings are unavailable.";
      filingsBody.innerHTML = `<div class="cu-empty"><b>FILINGS UNAVAILABLE</b><p>${esc(msg)}</p><div class="cu-actions"><button class="btn small" type="button" data-cu-retry-profile>TRY AGAIN</button></div></div>`;
      return;
    }
    const p = profileData;
    const isGlobal = p.kind === "global" || (!p.company.cik && Boolean(p.company.symbol || p.company.lei));
    if (isGlobal) {
      filingsBody.innerHTML = `<div class="cu-empty"><b>NO SEC FILINGS FOR NON-SEC COMPANY</b><p>${esc(p.company.name)} is shown from global listing data (Yahoo Finance)${p.company.lei ? " and the GLEIF registry" : ""}. It is not an SEC registrant, so SEC EDGAR filings are not listed for it.</p><div class="cu-actions"><button class="btn small" type="button" data-cu-go-search>OPEN COMPANY SEARCH</button></div></div>`;
      return;
    }
    if (!p.filings.length) {
      filingsBody.innerHTML = `<div class="cu-empty"><b>NO RECENT FILINGS LISTED</b><p>SEC EDGAR returned no recent annual, quarterly or current reports for ${esc(p.company.name)}.</p></div>`;
      return;
    }
    filingsBody.innerHTML = `
      <div class="cu-table-wrap">
        <table class="cu-table cu-table-filings">
          <thead><tr><th scope="col">FORM</th><th scope="col">FILED</th><th scope="col">DESCRIPTION</th><th scope="col">SOURCE</th></tr></thead>
          <tbody>${p.filings
            .map(
              (fl) => `<tr>
                <td><span class="cu-filing-form">${esc(fl.form)}</span></td>
                <td>${esc(fl.date)}</td>
                <td>${esc(fl.title || fl.form)}</td>
                <td><a class="cu-link" href="${esc(safeUrl(fl.url))}" target="_blank" rel="noopener noreferrer">Open filing ↗</a> · <a class="cu-link" href="${esc(safeUrl(fl.indexUrl))}" target="_blank" rel="noopener noreferrer">Index</a></td>
              </tr>`,
            )
            .join("")}</tbody>
        </table>
      </div>
      <p class="cu-hint cu-filings-note">${p.filings.length} most recent filings from SEC EDGAR for ${esc(p.company.name)} (CIK ${esc(p.company.cik)}). Links open sec.gov in a new tab.</p>`;
  };

  /* ---------------- ownership (GLEIF) ---------------- */
  type TreeRow = { level: number; label: string; right: string; tag: string; cls: string };

  const ownershipRows = (data: Ownership): TreeRow[] => {
    const rows: TreeRow[] = [];
    const ult = data.parents.find((x) => x.relation === "Ultimate parent");
    const dir = data.parents.find((x) => x.relation === "Direct parent");
    const same = Boolean(ult && dir && ult.lei === dir.lei);
    // Levels are packed from the top, so a company with no parent still shows
    // its own row at level 1 and its subsidiaries directly below at level 2.
    let level = 1;
    const push = (row: Omit<TreeRow, "level" | "cls">) => {
      rows.push({ ...row, level, cls: `cu-tree-l${Math.min(level, 4)}` });
    };
    if (ult) {
      push({
        label: ult.name,
        right: `LEI ${ult.lei} · ${ult.jurisdiction || "—"}${ult.since ? ` · since ${ult.since}` : ""}`,
        tag: same ? "ULTIMATE & DIRECT PARENT" : "ULTIMATE PARENT",
      });
      level++;
    }
    if (dir && !same) {
      push({
        label: dir.name,
        right: `LEI ${dir.lei} · ${dir.jurisdiction || "—"}${dir.since ? ` · since ${dir.since}` : ""}`,
        tag: "DIRECT PARENT",
      });
      level++;
    }
    if (data.entity) {
      push({
        label: data.company.name,
        right: `LEI ${data.entity.lei} · ${data.entity.jurisdiction || "—"}`,
        tag: "SELECTED COMPANY",
      });
      level++;
    }
    for (const c of data.children) {
      push({
        label: c.name,
        right: `LEI ${c.lei} · ${c.jurisdiction || "—"}`,
        tag: "SUBSIDIARY",
      });
    }
    return rows;
  };

  const applyDepth = () => {
    const depth = Number(depthSelect.value);
    $$<HTMLElement>("[data-cu-tree] [data-level]").forEach((r) => {
      r.hidden = Number(r.dataset.level) > depth;
    });
  };

  const renderOwnership = () => {
    if (!selected) {
      ownTitle.textContent = "Ownership tree";
      ownHint.textContent = "Select a company to load its ultimate parent, direct parent and direct subsidiaries from GLEIF. GLEIF publishes control relationships, not exact ownership percentages.";
      ownTag.className = "tag";
      ownTag.textContent = "SELECT A COMPANY";
      ownMatch.innerHTML = "";
      ownNote.textContent = "Ownership percentages are not published by GLEIF, so no percentage threshold is applied and no percentage is estimated.";
      treeHost.innerHTML = `<div class="cu-empty"><b>NO COMPANY SELECTED</b><p>Open Company Search and select a company to view its ownership and subsidiary records.</p><div class="cu-actions"><button class="btn small" type="button" data-cu-go-search>OPEN COMPANY SEARCH</button></div></div>`;
      return;
    }
    if (ownershipLoading && !ownershipData) {
      ownTitle.textContent = `${selected.name} · ownership`;
      ownHint.textContent = "Loading parent and subsidiary control links from GLEIF…";
      ownTag.className = "tag amber";
      ownTag.textContent = "LOADING · GLEIF";
      ownMatch.innerHTML = "";
      treeHost.innerHTML = `<div class="cu-empty"><b>LOADING OWNERSHIP…</b><p>Looking up the GLEIF legal entity record for ${esc(selected.name)} and its parent and subsidiary links.</p></div>`;
      ownNote.textContent = "";
      return;
    }
    if (ownershipError || !ownershipData) {
      ownTitle.textContent = `${selected.name} · ownership`;
      ownHint.textContent = "Ownership records could not be loaded.";
      ownTag.className = "tag amber";
      ownTag.textContent = "UNAVAILABLE";
      ownMatch.innerHTML = "";
      treeHost.innerHTML = `<div class="cu-empty"><b>OWNERSHIP UNAVAILABLE</b><p>${esc(ownershipError || "GLEIF did not return a response. Try again.")}</p><div class="cu-actions"><button class="btn small" type="button" data-cu-retry-ownership>TRY AGAIN</button></div></div>`;
      ownNote.textContent = "";
      return;
    }
    const data = ownershipData;
    ownTitle.textContent = `${data.company.name} · ownership`;
    if (data.status !== "connected" || !data.entity) {
      ownHint.textContent = "Live GLEIF ownership lookup for the selected company.";
      ownTag.className = "tag amber";
      ownTag.textContent = "NO GLEIF MATCH";
      ownMatch.innerHTML = "";
      treeHost.innerHTML = `<div class="cu-empty"><b>NO GLEIF ENTITY MATCH</b><p>${esc(data.message || "No GLEIF entity with a similar legal name was found, so ownership links are not shown for this company.")}</p><p>GLEIF coverage depends on which legal entities have registered a Legal Entity Identifier (LEI).</p></div>`;
      ownNote.textContent = "No ownership links are invented when GLEIF has no matching entity.";
      return;
    }
    const ent = data.entity;
    ownTag.className = "tag green";
    ownTag.textContent = "LIVE · GLEIF";
    ownHint.textContent = "Rows show the control relationships published by GLEIF for this legal entity. Use Display depth to show more or fewer levels.";
    ownMatch.innerHTML = `<b>GLEIF entity:</b> ${esc(ent.legalName)}${ent.otherNames && ent.otherNames.length ? ` (${esc(ent.otherNames[0])})` : ""} · LEI ${esc(ent.lei)} · jurisdiction ${esc(ent.jurisdiction || "—")} · status ${esc(ent.status || "—")} · ${esc(data.matchedBy || "matched by GLEIF")}.`;
    const rows = ownershipRows(data);
    treeHost.innerHTML = rows
      .map(
        (r) =>
          `<div class="cu-tree-row" data-level="${r.level}"><span class="${r.cls}">${esc(r.label)}</span><i>${esc(r.right)}</i><span class="tag">${esc(r.tag)}</span></div>`,
      )
      .join("");
    const notes: string[] = [data.note || "GLEIF publishes control relationships, not exact ownership percentages."];
    if (data.childrenTotal > data.children.length) notes.push(`Showing ${data.children.length} of ${data.childrenTotal} direct subsidiaries published in GLEIF.`);
    if (data.childrenError) notes.push(data.childrenError);
    ownNote.textContent = notes.join(" ");
    applyDepth();
  };

  const loadOwnership = async () => {
    if (!selected || ownershipLoading || ownershipData) return;
    const seq = ++ownershipSeq;
    ownershipLoading = true;
    renderOwnership();
    try {
      const ownUrl = selected.kind === "global"
        ? `/api/company?view=ownership&symbol=${encodeURIComponent(selected.symbol || selected.ticker)}`
        : `/api/company?view=ownership&cik=${encodeURIComponent(selected.cik)}`;
      const data = (await apiGet(ownUrl)) as unknown as Ownership;
      if (seq !== ownershipSeq) return;
      ownershipData = data;
      ownershipError = "";
    } catch (err) {
      if (seq !== ownershipSeq) return;
      ownershipError = err instanceof Error ? err.message : String(err);
    } finally {
      if (seq === ownershipSeq) {
        ownershipLoading = false;
        renderOwnership();
        renderGraph();
      }
    }
  };

  /* ---------------- relationship graph ---------------- */
  const applyGraphLayer = () => {
    $$<HTMLButtonElement>("[data-cu-layer]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.cuLayer === graphLayer)));
    $$<SVGGElement>("[data-cu-node]").forEach((n) => {
      const match = graphLayer === "all" || n.dataset.cuNodeLayer === graphLayer || n.dataset.cuNode === "subject";
      n.classList.toggle("is-dim", !match);
    });
    $$<SVGLineElement>("[data-cu-edge]").forEach((e) => e.classList.toggle("is-dim", !(graphLayer === "all" || e.dataset.cuEdge === graphLayer)));
  };

  const showNode = (id: string) => {
    $$<SVGGElement>("[data-cu-node]").forEach((n) => n.classList.toggle("is-selected", n.dataset.cuNode === id));
    const hit = graphInfo.get(id);
    if (!hit) return;
    nodeInfo.innerHTML = `<span class="label">${esc(hit.title)}</span><p>${esc(hit.body)}</p>`;
  };

  const graphResetInfo = () => {
    if (graphLayer === "partner") {
      nodeInfo.innerHTML = `<span class="label">Layer filter</span><p>GLEIF publishes ownership and subsidiary control links only. Supply, partnership and joint-venture links are not in this source, so this layer is empty.</p>`;
    } else if (selected) {
      nodeInfo.innerHTML = `<span class="label">Selected company</span><p><b>${esc(selected.name)}</b> — ${esc(graphSummary || "Relationship links are loading.")} Click a node to inspect its GLEIF record.</p>`;
    } else {
      nodeInfo.innerHTML = `<span class="label">Selected node</span><p>Click or focus a node to inspect its GLEIF record.</p>`;
    }
  };

  const renderGraph = () => {
    graphInfo = new Map();
    graphSummary = "";
    if (!selected) {
      graphHint.textContent = "Select a company to draw its parent and subsidiary control links from GLEIF. Supply and partnership links are not in this source.";
      graphTag.className = "tag";
      graphTag.textContent = "SELECT A COMPANY";
      graphWrap.innerHTML = `<div class="cu-empty"><b>NO COMPANY SELECTED</b><p>Open Company Search and select a company to view its GLEIF ownership and subsidiary links.</p><div class="cu-actions"><button class="btn small" type="button" data-cu-go-search>OPEN COMPANY SEARCH</button></div></div>`;
      graphResetInfo();
      return;
    }
    if (ownershipLoading && !ownershipData) {
      graphHint.textContent = "Loading GLEIF ownership and subsidiary links…";
      graphTag.className = "tag amber";
      graphTag.textContent = "LOADING · GLEIF";
      graphWrap.innerHTML = `<div class="cu-empty"><b>LOADING GRAPH…</b><p>Reading GLEIF parent and subsidiary relationships for ${esc(selected.name)}.</p></div>`;
      graphResetInfo();
      return;
    }
    if (ownershipError || !ownershipData) {
      graphHint.textContent = "Relationship records could not be loaded.";
      graphTag.className = "tag amber";
      graphTag.textContent = "UNAVAILABLE";
      graphWrap.innerHTML = `<div class="cu-empty"><b>GRAPH UNAVAILABLE</b><p>${esc(ownershipError || "GLEIF did not return a response.")}</p><div class="cu-actions"><button class="btn small" type="button" data-cu-retry-ownership>TRY AGAIN</button></div></div>`;
      graphResetInfo();
      return;
    }
    const data = ownershipData;
    if (data.status !== "connected" || !data.entity) {
      graphHint.textContent = "GLEIF has no matching legal entity for this company, so no relationship graph is drawn.";
      graphTag.className = "tag amber";
      graphTag.textContent = "NO GLEIF MATCH";
      graphWrap.innerHTML = `<div class="cu-empty"><b>NO GLEIF ENTITY MATCH</b><p>${esc(data.message || "No GLEIF entity with a similar legal name was found.")}</p></div>`;
      graphResetInfo();
      return;
    }
    const ent = data.entity;
    const companyName = cleanName(data.company.name);
    const companyLabel = cleanName(companyName);
    type GNode = { id: string; label: string; x: number; y: number; r: number; layer: "ownership" | "subsidiary" | "partner"; subject?: boolean };
    const nodes: GNode[] = [];
    const edges: { a: string; b: string; layer: "ownership" | "subsidiary" | "partner" }[] = [];
    const parentList: { p: Parent; label: string }[] = [];
    const seen = new Set<string>();
    for (const rel of ["Ultimate parent", "Direct parent"]) {
      const p = data.parents.find((x) => x.relation === rel);
      if (!p || seen.has(p.lei)) continue;
      seen.add(p.lei);
      const both = data.parents.some((x) => x.lei === p.lei && x.relation !== p.relation);
      parentList.push({ p, label: both ? "Ultimate & direct parent" : p.relation });
    }
    parentList.forEach(({ p, label }, i) => {
      const x = parentList.length === 1 ? 380 : 190 + i * 380;
      nodes.push({ id: `p${i}`, label: trunc(p.name, 22).toUpperCase(), x, y: 62, r: 20, layer: "ownership" });
      edges.push({ a: `p${i}`, b: "subject", layer: "ownership" });
      graphInfo.set(`p${i}`, {
        title: `${label} · GLEIF`,
        body: `${cleanName(p.name)}. LEI ${p.lei} · ${p.jurisdiction || "jurisdiction not published"} · status ${p.status || "unknown"}${p.since ? ` · relationship since ${p.since}` : ""}. Relation: ${p.relationType || "consolidation"}.`,
      });
    });
    const subjY = 190;
    nodes.push({ id: "subject", label: trunc(data.company.ticker || companyName, 18).toUpperCase(), x: 380, y: subjY, r: 26, layer: "ownership", subject: true });
    graphInfo.set("subject", {
      title: "Selected company · GLEIF",
      body: `${companyLabel}. LEI ${ent.lei} · ${ent.jurisdiction || "jurisdiction not published"} · status ${ent.status || "unknown"}. ${data.matchedBy || "Matched in GLEIF"}.`,
    });
    const kids = data.children.slice(0, 8);
    kids.forEach((c, i) => {
      const ri = Math.floor(i / 4);
      const countInRow = Math.min(4, kids.length - ri * 4);
      const ci = i % 4;
      const x = countInRow <= 1 ? 380 : 110 + ci * (540 / (countInRow - 1));
      const y = 320 + ri * 86;
      nodes.push({ id: `c${i}`, label: trunc(c.name, 20).toUpperCase(), x, y, r: 16, layer: "subsidiary" });
      edges.push({ a: "subject", b: `c${i}`, layer: "subsidiary" });
      graphInfo.set(`c${i}`, {
        title: "Subsidiary · GLEIF",
        body: `${cleanName(c.name)}. LEI ${c.lei} · ${c.jurisdiction || "jurisdiction not published"} · status ${c.status || "unknown"}. Listed by GLEIF as a direct child consolidated by ${companyLabel}.`,
      });
    });
    const height = kids.length > 4 ? 448 : 404;
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const edgesSvg = edges
      .map((e) => {
        const a = byId.get(e.a);
        const b = byId.get(e.b);
        if (!a || !b) return "";
        return `<line class="cu-edge" data-cu-edge="${e.layer}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" />`;
      })
      .join("");
    const nodesSvg = nodes
      .map(
        (n) => `
      <g class="cu-node${n.subject ? " is-subject" : ""}" data-cu-node="${n.id}" data-cu-node-layer="${n.layer}" tabindex="0" role="button" aria-label="${esc(n.label)} GLEIF node">
        <circle cx="${n.x}" cy="${n.y}" r="${n.r}" />
        <circle class="cu-node-ring" cx="${n.x}" cy="${n.y}" r="${n.r + 8}" />
        <text x="${n.x}" y="${n.y + n.r + 16}" text-anchor="middle">${esc(n.label)}</text>
      </g>`,
      )
      .join("");
    graphWrap.innerHTML = `<svg class="cu-graph" data-cu-graph viewBox="0 0 760 ${height}" role="img" aria-label="Corporate relationship graph from GLEIF for ${esc(companyName)}">${edgesSvg}${nodesSvg}</svg>`;
    graphHint.textContent = `Parent and subsidiary control links from GLEIF for ${companyName}. Node labels are truncated names or tickers; click a node for its LEI details. Supply and partnership links are not in this source.`;
    graphTag.className = "tag green";
    graphTag.textContent = "LIVE · GLEIF";
    graphSummary = `${parentList.length} parent link${parentList.length === 1 ? "" : "s"} and ${data.childrenTotal} direct subsidiary record${data.childrenTotal === 1 ? "" : "s"} published in GLEIF.`;
    $$<SVGGElement>("[data-cu-node]").forEach((n) => {
      n.addEventListener("click", () => showNode(n.dataset.cuNode ?? ""));
      n.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          showNode(n.dataset.cuNode ?? "");
        }
      });
    });
    applyGraphLayer();
    graphResetInfo();
  };

  $$<HTMLButtonElement>("[data-cu-layer]").forEach((b) =>
    b.addEventListener("click", () => {
      graphLayer = b.dataset.cuLayer ?? "all";
      applyGraphLayer();
      $$<SVGGElement>("[data-cu-node]").forEach((n) => n.classList.remove("is-selected"));
      graphResetInfo();
    }),
  );
  depthSelect.addEventListener("change", applyDepth);

  /* ---------------- company selection ---------------- */
  const ensureProfile = () => {
    if (!selected || profileData || profileLoading) return;
    void loadProfile();
  };
  const ensureOwnership = () => {
    if (!selected || ownershipData || ownershipLoading) return;
    void loadOwnership();
  };

  const activate = (name: string) => {
    selectTab(name);
    if (name === "profile" || name === "filings") {
      renderProfile();
      renderFilings();
      ensureProfile();
    }
    if (name === "relationships" || name === "ownership") {
      renderOwnership();
      renderGraph();
      ensureOwnership();
    }
    if (name === "compare") renderCompare();
  };
  tabs.forEach((t) => t.addEventListener("click", () => activate(t.dataset.cuTab ?? "search")));

  const refKey = (r: CompanyRef): string => (r.kind === "global" ? `sym:${r.symbol || r.ticker}` : `cik:${r.cik}`);
  const toRef = (it: SearchItem): CompanyRef =>
    it.kind === "global"
      ? {
          kind: "global",
          cik: "",
          lei: it.lei || "",
          symbol: it.symbol || it.ticker,
          ticker: it.ticker,
          name: it.name,
          exchange: it.exchange || "",
        }
      : { kind: "sec", cik: it.cik, lei: it.lei || "", symbol: "", ticker: it.ticker, name: it.name, exchange: it.exchange || "" };

  const openCompany = (ref: CompanyRef, tab: string) => {
    const changed = !selected || refKey(selected) !== refKey(ref);
    if (changed || (!ref.cik && !ref.symbol)) {
      selected = { ...ref };
      profileData = null;
      ownershipData = null;
      profileError = "";
      ownershipError = "";
      profileLoading = false;
      ownershipLoading = false;
      profileSeq++;
      ownershipSeq++;
    }
    renderSelectedBar();
    renderProfile();
    renderFilings();
    renderOwnership();
    renderGraph();
    activate(tab);
  };

  const resolveCompany = async (raw: string): Promise<CompanyRef | null> => {
    const q = raw.trim().replace(/\s+/g, " ").slice(0, 80);
    if (!q) return null;
    const data = await apiGet(`/api/company?view=search&q=${encodeURIComponent(q)}`);
    const items = (Array.isArray(data.items) ? data.items : []) as SearchItem[];
    if (!items.length) return null;
    const Q = q.toUpperCase();
    const hit =
      items.find((it) => it.ticker === Q) ||
      items.find((it) => it.name.toUpperCase() === Q) ||
      items.find((it) => it.kind !== "global" && it.name.toUpperCase().includes(Q)) ||
      items.find((it) => it.name.toUpperCase().includes(Q)) ||
      items[0];
    return toRef(hit);
  };

  /* ---------------- search ---------------- */
  const itemKey = (it: SearchItem): string => (it.kind === "global" ? `sym:${it.symbol || it.ticker}` : it.cik);
  const renderSearchResults = (q: string, data: { total: number; items: SearchItem[]; exchange: string; source: string; note?: string; fetchedAt: string; exchangeOptions: string[] }) => {
    searchItems = new Map(data.items.map((it) => [itemKey(it), it]));
    const head = `<div class="cu-result-head"><b>${data.total} COMPAN${data.total === 1 ? "Y" : "IES"} FOUND</b><span>Query “${esc(q)}” · ${esc(data.exchange)} · showing ${data.items.length} · ${esc(data.source)}</span></div>`;
    if (!data.items.length) {
      searchResult.innerHTML = `${head}<div class="cu-empty"><b>NO MATCHING COMPANY</b><p>No SEC registrant or global listing matched “${esc(q)}”${data.exchange && data.exchange !== "All exchanges" ? ` on ${esc(data.exchange)}` : ""}. Check the spelling, try a ticker such as AAPL, 7203.T or NESN.SW, or set Exchange to All exchanges to include global listings.</p></div>`;
      return;
    }
    const list = data.items
      .map((it) => {
        const global = it.kind === "global";
        const key = itemKey(it);
        const sub = global
          ? `${it.ticker} · ${it.exchange || "Exchange not listed"} · GLOBAL LISTING · Yahoo Finance`
          : `${it.ticker} · ${it.exchange || "Exchange not listed"} · SEC registrant · CIK ${it.cik}`;
        return `
        <div class="cu-result-card" data-cu-result="${esc(key)}">
          <div class="cu-result-main">
            <b>${esc(it.name)}</b>
            <span>${esc(sub)}</span>
          </div>
          <div class="cu-actions">
            <button class="btn small primary" type="button" data-cu-use="profile" data-cu-key="${esc(key)}">OPEN PROFILE</button>
            ${global ? "" : `<button class="btn small" type="button" data-cu-use="compare" data-cu-key="${esc(key)}">ADD TO COMPARE</button>`}
            <button class="btn small" type="button" data-cu-use="watchlist" data-cu-key="${esc(key)}">ADD TO WATCHLIST</button>
          </div>
        </div>`;
      })
      .join("");
    searchResult.innerHTML = `${head}<div class="cu-result-list">${list}</div>${data.note ? `<p class="cu-hint">${esc(data.note)}</p>` : ""}<p class="cu-msg" data-cu-use-msg aria-live="polite"></p>`;
    const useMsg = searchResult.querySelector<HTMLElement>("[data-cu-use-msg]");
    searchResult.querySelectorAll<HTMLButtonElement>("[data-cu-use]").forEach((b) =>
      b.addEventListener("click", () => {
        const item = searchItems.get(b.dataset.cuKey ?? "");
        if (!item) return;
        const ref = toRef(item);
        const action = b.dataset.cuUse;
        if (action === "profile") {
          openCompany(ref, "profile");
        } else if (action === "compare") {
          if (ref.kind !== "sec") {
            if (useMsg) useMsg.textContent = "This is a global listing, not an SEC registrant. The comparison table uses SEC XBRL financials only.";
            return;
          }
          addCompareItem(ref);
          activate("compare");
        } else if (action === "watchlist") {
          addWatchItem(`${item.name} (${item.ticker})`);
          if (useMsg) useMsg.textContent = `“${item.name} (${item.ticker})” added to the watchlist on this device.`;
        }
      }),
    );
  };

  const runSearch = async () => {
    const q = queryInput.value.trim().replace(/\s+/g, " ").slice(0, 80);
    if (!q) {
      searchResult.innerHTML = `<div class="cu-empty"><b>TYPE A COMPANY TO SEARCH</b><p>Enter a company name or ticker, for example Apple or AAPL.</p></div>`;
      return;
    }
    const exchange = exchangeSelect.value;
    searchResult.innerHTML = `<div class="cu-empty"><b>SEARCHING SEC EDGAR AND GLOBAL LISTINGS…</b><p>Looking up “${esc(q)}”${exchange !== "All exchanges" ? ` on ${esc(exchange)}` : ""}.</p></div>`;
    try {
      const data = (await apiGet(`/api/company?view=search&q=${encodeURIComponent(q)}&exchange=${encodeURIComponent(exchange)}`)) as unknown as {
        total: number;
        items: SearchItem[];
        exchange: string;
        source: string;
        note?: string;
        fetchedAt: string;
        exchangeOptions: string[];
      };
      renderSearchResults(q, data);
    } catch (err) {
      searchResult.innerHTML = `<div class="cu-empty"><b>SEARCH UNAVAILABLE</b><p>${esc(err instanceof Error ? err.message : String(err))}</p><p>The company search service did not respond. Try again shortly.</p></div>`;
    }
  };
  searchForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void runSearch();
  });

  /* ---------------- compare ---------------- */
  let compare: CompanyRef[] = loadStoredCompare();
  const compareColumns = new Map<string, CompareColumn>();
  const compareErrors = new Map<string, string>();
  let compareLoading = false;
  let compareError = "";
  let compareSeq = 0;

  const compareCell = (item: CompanyRef, fn: (c: CompareColumn) => string): string => {
    const col = compareColumns.get(item.cik);
    if (!col) {
      if (compareErrors.has(item.cik)) return `<span class="cu-cell-missing" title="${esc(compareErrors.get(item.cik) ?? "")}">Unavailable</span>`;
      return `<span class="cu-cell-wait">…</span>`;
    }
    if (col.status !== "connected") return `<span class="cu-cell-missing" title="${esc(col.message || "")}">Unavailable</span>`;
    const v = fn(col);
    return v ? esc(v) : "—";
  };

  const COMPARE_ROWS: { label: string; fn: (c: CompareColumn) => string }[] = [
    { label: "Market capitalisation (estimate)", fn: (c) => (c.derived?.marketCap ? fmtMoney(c.derived.marketCap.value, c.derived.marketCap.currency || c.currency || "USD") : "") },
    { label: "Revenue · latest annual", fn: (c) => (c.financials?.revenue ? fmtMoney(c.financials.revenue.value, c.financials.currency) : "") },
    { label: "Net income · latest annual", fn: (c) => (c.financials?.netIncome ? fmtMoney(c.financials.netIncome.value, c.financials.currency) : "") },
    { label: "Diluted EPS · latest annual", fn: (c) => (c.financials?.epsDiluted ? fmtNum(c.financials.epsDiluted.value, 2) : "") },
    { label: "P/E ratio (annual EPS)", fn: (c) => (c.derived?.peRatio ? fmtNum(c.derived.peRatio.value, 1) : "") },
    { label: "Dividend yield", fn: (c) => (c.derived?.dividendYield ? `${fmtNum(c.derived.dividendYield.value, 2)}%` : "") },
    { label: "Total assets · latest annual", fn: (c) => (c.financials?.totalAssets ? fmtMoney(c.financials.totalAssets.value, c.financials.currency) : "") },
    { label: "Headquarters", fn: (c) => [c.headquarters?.city, c.headquarters?.region].filter(Boolean).join(", ") },
    { label: "Exchange", fn: (c) => c.exchange || "" },
  ];

  const renderCompare = () => {
    if (!compare.length) {
      compareHost.innerHTML = `<div class="cu-empty"><b>NO COMPANIES IN THE COMPARISON</b><p>Add up to three SEC-registered companies by name or ticker above, for example Apple, MSFT or NVDA. Each column loads live financial data from SEC EDGAR and a latest price from Yahoo Finance. Global listings use Yahoo Finance figures, not SEC XBRL, so they are not added to this table.</p></div>`;
      compareFoot.textContent = "Comparison slots are stored on this device as SEC tickers only. Financial data is fetched live from the read-only company API.";
      return;
    }
    compareHost.innerHTML = `
      <div class="cu-table-wrap">
        <table class="cu-table cu-table-compare">
          <thead><tr><th scope="col">METRIC</th>${compare
            .map(
              (c, i) => `<th scope="col">
                <div class="cu-col-head">
                  <button type="button" class="cu-col-name" data-cu-open-profile data-cu-cik="${esc(c.cik)}" data-cu-ticker="${esc(c.ticker)}" data-cu-name="${esc(c.name)}" title="Open profile">${esc(c.ticker || c.name)}<span class="cu-col-sub">${esc(c.name)}</span></button>
                  <button type="button" class="cu-col-remove" data-cu-compare-remove="${i}" aria-label="Remove ${esc(c.name)} from comparison">×</button>
                </div>
              </th>`,
            )
            .join("")}</tr></thead>
          <tbody>${COMPARE_ROWS.map(
            (row) => `<tr><th scope="row">${esc(row.label)}</th>${compare.map((c) => `<td>${compareCell(c, row.fn)}</td>`).join("")}</tr>`,
          ).join("")}</tbody>
        </table>
      </div>`;
    $$<HTMLButtonElement>("[data-cu-compare-remove]").forEach((b) =>
      b.addEventListener("click", () => {
        compare.splice(Number(b.dataset.cuCompareRemove), 1);
        saveStore(STORE_COMPARE, compare);
        compareError = "";
        renderCompare();
        void loadCompare();
      }),
    );
    if (compareLoading) {
      compareFoot.textContent = "Loading live SEC financials and latest prices for the selected companies…";
    } else if (compareError) {
      compareFoot.textContent = `Comparison data unavailable: ${compareError}`;
    } else {
      const ok = compare.filter((c) => compareColumns.has(c.cik)).length;
      compareFoot.textContent = ok === compare.length
        ? "Latest annual SEC XBRL figures and latest Yahoo Finance price. Market capitalisation = price × latest reported shares (estimate). Not investment advice."
        : "Columns marked “Unavailable” could not be loaded from SEC EDGAR. This table compares SEC-registered companies only. Remove the company and add it again to retry.";
    }
  };

  const loadCompare = async () => {
    if (!compare.length) return;
    const missing = compare.filter((c) => !compareColumns.has(c.cik) && !compareErrors.has(c.cik));
    if (!missing.length) {
      renderCompare();
      return;
    }
    const seq = ++compareSeq;
    compareLoading = true;
    compareError = "";
    for (const c of missing) compareErrors.delete(c.cik);
    renderCompare();
    try {
      const data = (await apiGet(`/api/company?view=compare&ciks=${compare.map((c) => encodeURIComponent(c.cik)).join(",")}`)) as unknown as { columns: CompareColumn[] };
      if (seq !== compareSeq) return;
      for (const col of data.columns || []) {
        const item = compare.find((c) => c.cik === col.cik);
        if (!item) continue;
        if (col.status === "connected") {
          compareColumns.set(col.cik, col);
          compareErrors.delete(col.cik);
          if (col.name) item.name = col.name;
          if (col.ticker) item.ticker = col.ticker;
        } else {
          compareErrors.set(col.cik, col.message || "No data returned for this CIK.");
        }
      }
      saveStore(STORE_COMPARE, compare);
    } catch (err) {
      if (seq !== compareSeq) return;
      compareError = err instanceof Error ? err.message : String(err);
    } finally {
      if (seq === compareSeq) {
        compareLoading = false;
        renderCompare();
      }
    }
  };

  function addCompareItem(ref: CompanyRef): boolean {
    const label = `${ref.name}${ref.ticker ? ` (${ref.ticker})` : ""}`;
    if (compare.some((c) => c.cik === ref.cik)) {
      compareMsg.textContent = `“${label}” is already in the comparison.`;
      return true;
    }
    if (compare.length >= 3) {
      compareMsg.textContent = "The comparison holds three companies. Remove one before adding another.";
      return true;
    }
    compare = [...compare, { kind: "sec" as const, cik: ref.cik, lei: "", symbol: "", ticker: ref.ticker, name: ref.name, exchange: ref.exchange || "" }];
    saveStore(STORE_COMPARE, compare);
    compareMsg.textContent = `Added “${label}”. Loading its SEC financials…`;
    void loadCompare();
    return true;
  }

  $<HTMLFormElement>("[data-cu-compare-form]").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const raw = compareInput.value.trim().replace(/\s+/g, " ").slice(0, 60);
    if (!raw) {
      compareMsg.textContent = "Type a company name or ticker first, for example MSFT.";
      return;
    }
    compareMsg.textContent = `Looking up “${raw}”…`;
    try {
      const ref = await resolveCompany(raw);
      if (!ref) {
        compareMsg.textContent = `No company matched “${raw}”. Try a ticker such as AAPL or a full company name.`;
        return;
      }
      if (ref.kind !== "sec") {
        compareMsg.textContent = `“${ref.name}” is a global listing, not an SEC registrant. This comparison table uses SEC XBRL financials only.`;
        return;
      }
      if (addCompareItem(ref)) compareInput.value = "";
      activate("compare");
      renderCompare();
    } catch (err) {
      compareMsg.textContent = `Lookup failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  });

  /* ---------------- watchlists ---------------- */
  const persistWatch = () => saveStore(STORE_WATCH, watchlists);
  const ensureWatchlist = (): WatchList => {
    if (watchlists.length) return watchlists[0];
    const list: WatchList = { id: `wl-${Date.now().toString(36)}`, name: "My Watchlist", items: [] };
    watchlists = [list];
    persistWatch();
    return list;
  };
  const addWatchItem = (raw: string): boolean => {
    const label = raw.trim().replace(/\s+/g, " ").slice(0, 60);
    if (!label) return false;
    const list = ensureWatchlist();
    if (!list.items.some((x) => x.toLowerCase() === label.toLowerCase())) {
      if (list.items.length >= 25) {
        watchMsg.textContent = "A watchlist holds up to 25 companies.";
        return true;
      }
      list.items.push(label);
      persistWatch();
    }
    watchMsg.textContent = `“${label}” saved to “${list.name}” on this device. Click it to open its profile. Alerts are not connected.`;
    renderWatch();
    return true;
  };
  const renderWatch = () => {
    if (!watchlists.length) {
      watchHost.innerHTML = `<div class="cu-empty"><b>NO WATCHLISTS YET</b><p>Create a private watchlist above, then add companies from search. Lists stay in this browser only.</p></div>`;
      return;
    }
    watchHost.innerHTML = watchlists
      .map(
        (w) => `
        <div class="cu-wl" data-cu-wl="${esc(w.id)}">
          <div class="cu-wl-head">
            <div><b>${esc(w.name)}</b><span class="label">${w.items.length} ${w.items.length === 1 ? "company" : "companies"}</span></div>
            <button class="cu-col-remove" type="button" data-cu-wl-delete="${esc(w.id)}" aria-label="Delete watchlist ${esc(w.name)}">×</button>
          </div>
          <div class="cu-wl-items">
            ${w.items.length ? w.items.map((it) => `<span class="cu-wl-item"><button type="button" class="cu-wl-open" data-cu-open-watch="${esc(it)}">${esc(it)}</button><button type="button" class="cu-wl-remove" data-cu-wl-remove="${esc(it)}" aria-label="Remove ${esc(it)} from ${esc(w.name)}">×</button></span>`).join("") : `<p class="cu-hint">No companies added yet. Add a company from search or type a name below.</p>`}
          </div>
          <form class="cu-inline-form cu-inline-sm" data-cu-wl-item-form="${esc(w.id)}" novalidate>
            <input type="text" placeholder="Add company name or ticker" aria-label="Add company to ${esc(w.name)}" maxlength="60" />
            <button class="btn small" type="submit">ADD</button>
          </form>
        </div>`,
      )
      .join("");
    $$<HTMLButtonElement>("[data-cu-wl-delete]").forEach((b) =>
      b.addEventListener("click", () => {
        watchlists = watchlists.filter((w) => w.id !== b.dataset.cuWlDelete);
        persistWatch();
        renderWatch();
      }),
    );
    $$<HTMLButtonElement>("[data-cu-wl-remove]").forEach((b) => {
      b.addEventListener("click", () => {
        const wlId = b.closest<HTMLElement>(".cu-wl")?.dataset.cuWl;
        const list = watchlists.find((w) => w.id === wlId);
        if (!list) return;
        const removeLabel = b.dataset.cuWlRemove ?? "";
        const at = list.items.findIndex((x) => x === removeLabel);
        if (at >= 0) list.items.splice(at, 1);
        persistWatch();
        renderWatch();
      });
    });
    $$<HTMLFormElement>("[data-cu-wl-item-form]").forEach((f) => {
      f.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const inp = f.querySelector<HTMLInputElement>("input");
        if (!inp) return;
        const label = inp.value.trim().replace(/\s+/g, " ").slice(0, 60);
        if (!label) return;
        const list = watchlists.find((w) => w.id === f.dataset.cuWlItemForm);
        if (!list) return;
        if (!list.items.some((x) => x.toLowerCase() === label.toLowerCase())) {
          if (list.items.length >= 25) {
            watchMsg.textContent = "A watchlist holds up to 25 companies.";
            return;
          }
          list.items.push(label);
          persistWatch();
        }
        watchMsg.textContent = `“${label}” saved to “${list.name}” on this device. Alerts are not connected.`;
        renderWatch();
      });
    });
  };
  watchForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const name = watchInput.value.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!name) {
      watchMsg.textContent = "Type a watchlist name first.";
      return;
    }
    if (watchlists.length >= 6) {
      watchMsg.textContent = "Up to six watchlists can be kept on this device.";
      return;
    }
    if (watchlists.some((w) => w.name.toLowerCase() === name.toLowerCase())) {
      watchMsg.textContent = `A watchlist named “${name}” already exists.`;
      return;
    }
    watchlists = [...watchlists, { id: `wl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name, items: [] }];
    persistWatch();
    watchInput.value = "";
    watchMsg.textContent = `Watchlist “${name}” created on this device.`;
    renderWatch();
  });
  renderWatch();

  /* ---------------- delegated clicks and startup ---------------- */
  section.addEventListener("click", (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    if (target.closest("[data-cu-go-search]")) {
      activate("search");
      queryInput.focus();
      return;
    }
    if (target.closest("[data-cu-retry-profile]")) {
      profileData = null;
      profileError = "";
      profileLoading = false;
      ensureProfile();
      return;
    }
    if (target.closest("[data-cu-retry-ownership]")) {
      ownershipData = null;
      ownershipError = "";
      ownershipLoading = false;
      ensureOwnership();
      return;
    }
    const prof = target.closest<HTMLButtonElement>("[data-cu-open-profile]");
    if (prof) {
      openCompany({ kind: "sec", cik: prof.dataset.cuCik ?? "", lei: "", symbol: "", ticker: prof.dataset.cuTicker ?? "", name: prof.dataset.cuName ?? "", exchange: "" }, "profile");
      return;
    }
    const wl = target.closest<HTMLButtonElement>("[data-cu-open-watch]");
    if (wl) {
      const label = wl.dataset.cuOpenWatch ?? "";
      watchMsg.textContent = `Looking up “${label}” in SEC EDGAR and global listings…`;
      void (async () => {
        try {
          const ref = await resolveCompany(labelQuery(label));
          if (!ref) {
            watchMsg.textContent = `No SEC registrant or global listing matched “${label}”. Open the company in search and add it with its ticker.`;
            return;
          }
          watchMsg.textContent = "";
          openCompany(ref, "profile");
        } catch (err) {
          watchMsg.textContent = `Lookup failed: ${err instanceof Error ? err.message : String(err)}`;
        }
      })();
    }
  });

  /* Open a company sent from another module (for example IPO Intelligence). */
  window.addEventListener("akverse:open-company", (event) => {
    const d = (event as CustomEvent<Partial<CompanyRef>>).detail || {};
    const kind: CompanyRef["kind"] = d.kind === "global" ? "global" : "sec";
    const rawCik = String(d.cik || "").trim();
    const cik = kind === "sec" && /^\d{1,10}$/.test(rawCik) ? rawCik.replace(/^0+/, "").padStart(10, "0") : "";
    const symbol = kind === "global" ? String(d.symbol || "").toUpperCase() : "";
    if (!cik && !symbol) return;
    openCompany({ kind, cik, lei: d.lei || "", symbol, ticker: d.ticker || symbol, name: d.name || "", exchange: d.exchange || "" }, "profile");
  });

  renderSelectedBar();
  renderProfile();
  renderFilings();
  renderOwnership();
  renderGraph();
  renderCompare();
  void loadCompare();
  selectTab("search");
}
