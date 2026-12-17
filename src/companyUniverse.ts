import { COMPANY_UNIVERSE } from "./content";
import "./companyUniverse.css";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const TABS: { id: string; label: string; soon?: boolean }[] = [
  { id: "search", label: "COMPANY SEARCH" },
  { id: "profile", label: "PROFILE" },
  { id: "relationships", label: "RELATIONSHIPS" },
  { id: "ownership", label: "OWNERSHIP" },
  { id: "compare", label: "COMPARE" },
  { id: "watchlist", label: "WATCHLISTS" },
  { id: "filings", label: "FILINGS", soon: true },
  { id: "events", label: "EVENTS", soon: true },
  { id: "ai", label: "AI RESEARCH", soon: true },
];

const REGIONS = ["All regions", "North America", "Europe", "Asia-Pacific", "Middle East", "Africa", "Latin America"];
const SECTORS = ["All sectors", "Technology", "Financials", "Healthcare", "Energy", "Industrials", "Consumer", "Materials", "Utilities", "Real estate", "Communication"];

const COMPARE_METRICS = [
  "Market capitalisation",
  "Revenue",
  "Net income",
  "Diluted EPS",
  "P/E ratio",
  "Dividend yield",
  "Employees",
  "Headquarters",
];

const CAP_TAGS: { text: string; cls: string }[] = [
  { text: "INTERFACE READY · DATA NOT CONNECTED", cls: "amber" },
  { text: "INTERFACE READY · DATA NOT CONNECTED", cls: "amber" },
  { text: "ILLUSTRATIVE PREVIEW", cls: "amber" },
  { text: "INTERFACE READY · DATA NOT CONNECTED", cls: "amber" },
  { text: "COMING SOON", cls: "" },
  { text: "INTERFACE READY · DATA NOT CONNECTED", cls: "amber" },
  { text: "COMING SOON", cls: "" },
  { text: "COMING SOON", cls: "" },
  { text: "COMING SOON", cls: "" },
  { text: "COMING SOON", cls: "" },
  { text: "LOCAL · THIS DEVICE", cls: "green" },
  { text: "WATCHLISTS LOCAL · ALERTS COMING SOON", cls: "amber" },
];

type GraphNode = { id: string; label: string; sub: string; x: number; y: number; layer: "ownership" | "subsidiary" | "partner" };
const GRAPH_NODES: GraphNode[] = [
  { id: "parent", label: "ULTIMATE PARENT", sub: "Illustrative placeholder", x: 110, y: 78, layer: "ownership" },
  { id: "holdco", label: "HOLDING COMPANY", sub: "Illustrative placeholder", x: 350, y: 58, layer: "ownership" },
  { id: "subject", label: "SUBJECT COMPANY", sub: "Search target", x: 400, y: 184, layer: "ownership" },
  { id: "subA", label: "SUBSIDIARY A", sub: "Illustrative placeholder", x: 620, y: 96, layer: "subsidiary" },
  { id: "subB", label: "SUBSIDIARY B", sub: "Illustrative placeholder", x: 640, y: 252, layer: "subsidiary" },
  { id: "jv", label: "JOINT VENTURE", sub: "Illustrative placeholder", x: 118, y: 262, layer: "partner" },
  { id: "partner", label: "SUPPLY PARTNER", sub: "Illustrative placeholder", x: 400, y: 312, layer: "partner" },
];
const GRAPH_EDGES: { a: string; b: string; layer: "ownership" | "subsidiary" | "partner" }[] = [
  { a: "parent", b: "holdco", layer: "ownership" },
  { a: "holdco", b: "subject", layer: "ownership" },
  { a: "subject", b: "subA", layer: "subsidiary" },
  { a: "subject", b: "subB", layer: "subsidiary" },
  { a: "subject", b: "jv", layer: "partner" },
  { a: "subject", b: "partner", layer: "partner" },
];

function graphMarkup(): string {
  const byId = new Map(GRAPH_NODES.map((n) => [n.id, n]));
  const edges = GRAPH_EDGES.map((e) => {
    const a = byId.get(e.a);
    const b = byId.get(e.b);
    if (!a || !b) return "";
    return `<line class="cu-edge" data-cu-edge="${e.layer}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" />`;
  }).join("");
  const nodes = GRAPH_NODES.map(
    (n) => `
      <g class="cu-node${n.id === "subject" ? " is-subject" : ""}" data-cu-node="${n.id}" data-cu-node-layer="${n.layer}" tabindex="0" role="button" aria-label="${esc(n.label)} illustrative node">
        <circle cx="${n.x}" cy="${n.y}" r="${n.id === "subject" ? 26 : 20}" />
        <circle class="cu-node-ring" cx="${n.x}" cy="${n.y}" r="${n.id === "subject" ? 34 : 27}" />
        <text x="${n.x}" y="${n.y + (n.id === "subject" ? 46 : 38)}" text-anchor="middle">${esc(n.label)}</text>
      </g>`,
  ).join("");
  return `<svg class="cu-graph" data-cu-graph viewBox="0 0 760 360" role="img" aria-label="Illustrative corporate relationship graph. Placeholder nodes only, not real company data.">${edges}${nodes}</svg>`;
}

function profileBlocks(): string {
  return [
    ["Overview", ["Business description", "Ticker and exchange", "Country and headquarters", "Sector and industry"]],
    ["Financials", ["Revenue and net income", "Margins and EPS", "Balance sheet", "Valuation multiples"]],
    ["Leadership", ["Board and executives", "Ownership stakes", "Compensation", "Governance notes"]],
    ["Filings", ["Annual reports", "Quarterly filings", "Regulatory disclosures", "Source citations"]],
    ["Events", ["Results", "Deals and mergers", "Leadership changes", "Dividends"]],
  ]
    .map(
      ([title, fields]) => `
      <div class="cu-block">
        <div class="cu-block-head"><b>${esc(title as string)}</b><span class="tag amber">COMING SOON</span></div>
        <ul>${(fields as string[]).map((f) => `<li><span>${esc(f)}</span><i>—</i></li>`).join("")}</ul>
      </div>`,
    )
    .join("");
}

const STORE_COMPARE = "akverse-universe-compare-v1";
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
            <span class="tag green">WORKSPACE PREVIEW</span>
            <span class="tag amber">DATA SOURCE NOT CONNECTED</span>
          </div>
        </div>

        <div class="cu-notice" role="note">
          <i aria-hidden="true"></i>
          <span><b>NO COMPANY RECORDS ARE DISPLAYED YET.</b> Search, profile, relationship, ownership and comparison tools are ready for a data source. Watchlists and comparison labels are stored on this device only. Every feature that needs connected data is marked.</span>
        </div>

        <div class="cu-workspace">
          <div class="cu-tabs" role="tablist" aria-label="Company Universe workspace">
            ${TABS.map(
              (t, i) =>
                `<button class="cu-tab" type="button" role="tab" data-cu-tab="${t.id}" aria-selected="${i === 0}">${esc(t.label)}${t.soon ? ' <em>SOON</em>' : ""}</button>`,
            ).join("")}
          </div>

          <!-- SEARCH -->
          <div class="cu-pane" data-cu-pane="search" role="tabpanel">
            <form class="cu-search" data-cu-search-form novalidate>
              <label class="cu-field cu-field-grow"><span>COMPANY NAME, TICKER OR IDENTIFIER</span>
                <input type="search" data-cu-query placeholder="For example, a company name or ticker" autocomplete="off" />
              </label>
              <label class="cu-field"><span>REGION</span>
                <select data-cu-region>${REGIONS.map((r) => `<option>${esc(r)}</option>`).join("")}</select>
              </label>
              <label class="cu-field"><span>SECTOR</span>
                <select data-cu-sector>${SECTORS.map((s) => `<option>${esc(s)}</option>`).join("")}</select>
              </label>
              <button class="btn small primary cu-search-btn" type="submit">SEARCH</button>
            </form>
            <div class="cu-result" data-cu-search-result aria-live="polite">
              <div class="cu-empty">
                <b>SEARCH READY · DATA NOT CONNECTED</b>
                <p>Type a company name or ticker and run a search. The workspace will accept the query, but it cannot return company records until a licensed company data source is connected.</p>
              </div>
            </div>
            <div class="cu-plan">
              <div><span class="label">Planned result fields</span><p>Company name · Ticker · Exchange · Country · Sector · Market capitalisation</p></div>
              <div><span class="label">Planned sources</span><p>SEC EDGAR · Companies House · Exchange filings · Annual reports</p></div>
            </div>
          </div>

          <!-- PROFILE -->
          <div class="cu-pane" data-cu-pane="profile" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Company profile</div>
                <h3 data-cu-profile-name>NO COMPANY SELECTED</h3>
                <p class="cu-hint" data-cu-profile-note>Select a company label from search, comparison or watchlists to preview the profile layout. Profile data is not available until a company data source is connected.</p>
              </div>
              <span class="tag amber">DATA NOT CONNECTED</span>
            </div>
            <div class="cu-profile-grid">${profileBlocks()}</div>
          </div>

          <!-- RELATIONSHIPS -->
          <div class="cu-pane" data-cu-pane="relationships" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Corporate relationship graph</div>
                <h3>Relationship map · interface preview</h3>
                <p class="cu-hint">This graph shows the interaction pattern only. Nodes and links are illustrative placeholders, not real companies or ownership ties. Relationship data is not connected yet.</p>
              </div>
              <span class="tag amber">ILLUSTRATIVE · NOT REAL DATA</span>
            </div>
            <div class="cu-graph-tools" role="group" aria-label="Relationship layers">
              <button class="chip" type="button" data-cu-layer="all" aria-pressed="true">ALL LAYERS</button>
              <button class="chip" type="button" data-cu-layer="ownership" aria-pressed="false">OWNERSHIP</button>
              <button class="chip" type="button" data-cu-layer="subsidiary" aria-pressed="false">SUBSIDIARIES</button>
              <button class="chip" type="button" data-cu-layer="partner" aria-pressed="false">PARTNERSHIPS</button>
            </div>
            <div class="cu-graph-wrap">${graphMarkup()}</div>
            <div class="cu-node-info" data-cu-node-info aria-live="polite"><span class="label">Selected node</span><p>Click or focus a node to inspect it. Node details appear when relationship data is connected.</p></div>
          </div>

          <!-- OWNERSHIP -->
          <div class="cu-pane" data-cu-pane="ownership" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Ownership and subsidiary explorer</div>
                <h3>Ownership tree · interface preview</h3>
                <p class="cu-hint">Rows below are structural placeholders. Ownership percentages and subsidiary records are not connected yet.</p>
              </div>
              <span class="tag amber">COMING SOON · DATA NOT CONNECTED</span>
            </div>
            <div class="cu-own-controls">
              <label class="cu-range"><span>MINIMUM OWNERSHIP THRESHOLD</span>
                <input type="range" data-cu-own-range min="0" max="100" step="5" value="0" aria-label="Minimum ownership threshold" />
                <output data-cu-own-out>≥ 0%</output>
              </label>
              <label class="cu-field"><span>DISPLAY DEPTH</span>
                <select data-cu-depth><option value="2">2 levels</option><option value="3" selected>3 levels</option><option value="4">4 levels</option></select>
              </label>
            </div>
            <div class="cu-tree" data-cu-tree>
              <div class="cu-tree-row" data-level="1"><span class="cu-tree-l1">ULTIMATE PARENT</span><i>—% owned</i><span class="tag">PLACEHOLDER</span></div>
              <div class="cu-tree-row" data-level="2"><span class="cu-tree-l2">INTERMEDIATE HOLDING</span><i>—% owned</i><span class="tag">PLACEHOLDER</span></div>
              <div class="cu-tree-row" data-level="3"><span class="cu-tree-l3">OPERATING SUBSIDIARY A</span><i>—% owned</i><span class="tag">PLACEHOLDER</span></div>
              <div class="cu-tree-row" data-level="3"><span class="cu-tree-l3">OPERATING SUBSIDIARY B</span><i>—% owned</i><span class="tag">PLACEHOLDER</span></div>
              <div class="cu-tree-row" data-level="4"><span class="cu-tree-l4">REGIONAL UNIT</span><i>—% owned</i><span class="tag">PLACEHOLDER</span></div>
            </div>
            <p class="cu-hint" data-cu-own-note>Ownership records are not invented. Filters are ready for a connected ownership data source.</p>
          </div>

          <!-- COMPARE -->
          <div class="cu-pane" data-cu-pane="compare" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Financial intelligence and comparison</div>
                <h3>Company comparison · interface preview</h3>
                <p class="cu-hint">Add up to three company labels. Every financial value stays blank until a financial data source is connected.</p>
              </div>
              <span class="tag amber">DATA NOT CONNECTED</span>
            </div>
            <form class="cu-inline-form" data-cu-compare-form novalidate>
              <input type="text" data-cu-compare-input placeholder="Add company name or ticker label" aria-label="Company name or ticker label" maxlength="60" />
              <button class="btn small primary" type="submit">ADD TO COMPARE</button>
            </form>
            <p class="cu-msg" data-cu-compare-msg aria-live="polite"></p>
            <div data-cu-compare></div>
            <p class="cu-hint">Company labels and comparison slots are stored on this device only. All values stay blank until data is connected.</p>
          </div>

          <!-- WATCHLISTS -->
          <div class="cu-pane" data-cu-pane="watchlist" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Company watchlists and alerts</div>
                <h3>Private watchlists · local to this device</h3>
                <p class="cu-hint">Create lists and add company name or ticker labels. Lists are saved in this browser only and are not uploaded.</p>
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
              <p>Price, filing and event alerts need connected market and filing data plus a notification service. No alerts are sent and no notification is scheduled.</p>
            </div>
          </div>

          <!-- FILINGS -->
          <div class="cu-pane" data-cu-pane="filings" role="tabpanel" hidden>
            <div class="cu-pane-head">
              <div>
                <div class="label">Document and filing intelligence</div>
                <h3>Filings search · coming soon</h3>
                <p class="cu-hint">Annual reports, quarterly filings and official disclosures will be searchable with source dates and direct links.</p>
              </div>
              <span class="tag amber">COMING SOON · NOT CONNECTED</span>
            </div>
            <div class="cu-soon-grid">
              <div><b>Planned searches</b><p>Annual report, quarterly filing, prospectus, regulatory notice, shareholder circular.</p></div>
              <div><b>Planned sources</b><p>SEC EDGAR, Companies House, exchange disclosure files and company investor pages.</p></div>
              <div><b>Source honesty</b><p>Each document will show its source, filing date and original link. No document text is generated or invented.</p></div>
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
  tabs.forEach((t) => t.addEventListener("click", () => selectTab(t.dataset.cuTab ?? "search")));

  /* ---------------- profile ---------------- */
  const profileName = $<HTMLElement>("[data-cu-profile-name]");
  const profileNote = $<HTMLElement>("[data-cu-profile-note]");
  const setProfile = (label: string) => {
    profileName.textContent = label.toUpperCase();
    profileNote.textContent = `Profile preview for “${label}”. Layout preview only: business, financial, leadership, filing and event fields stay empty until a company data source is connected.`;
  };

  /* ---------------- compare and watchlists storage ---------------- */
  const storedCompare = loadStore<unknown>(STORE_COMPARE, []);
  let compare: string[] = Array.isArray(storedCompare) ? storedCompare.filter((x): x is string => typeof x === "string").slice(0, 3) : [];
  const storedWatch = loadStore<unknown>(STORE_WATCH, []);
  let watchlists: WatchList[] = Array.isArray(storedWatch)
    ? storedWatch
        .filter((w): w is WatchList => Boolean(w) && typeof w === "object" && typeof (w as WatchList).id === "string" && typeof (w as WatchList).name === "string" && Array.isArray((w as WatchList).items))
        .map((w) => ({ id: w.id, name: w.name, items: w.items.filter((x) => typeof x === "string") }))
    : [];

  /* ---------------- compare ---------------- */
  const compareHost = $<HTMLElement>("[data-cu-compare]");
  const compareMsg = $<HTMLElement>("[data-cu-compare-msg]");
  const compareInput = $<HTMLInputElement>("[data-cu-compare-input]");
  const renderCompare = () => {
    if (!compare.length) {
      compareHost.innerHTML = `<div class="cu-empty"><b>NO COMPANIES IN THE COMPARISON</b><p>Add up to three company name or ticker labels. Metric rows stay blank because no financial data source is connected.</p></div>`;
      return;
    }
    compareHost.innerHTML = `
      <div class="cu-table-wrap">
        <table class="cu-table">
          <thead><tr><th scope="col">METRIC</th>${compare
            .map(
              (c, i) => `<th scope="col">
                <div class="cu-col-head">
                  <button type="button" class="cu-col-name" data-cu-open-profile="${esc(c)}" title="Open profile preview">${esc(c)}</button>
                  <button type="button" class="cu-col-remove" data-cu-compare-remove="${i}" aria-label="Remove ${esc(c)} from comparison">×</button>
                </div>
              </th>`,
            )
            .join("")}</tr></thead>
          <tbody>${COMPARE_METRICS.map(
            (m) => `<tr><th scope="row">${esc(m)}</th>${compare.map(() => "<td>—</td>").join("")}</tr>`,
          ).join("")}</tbody>
        </table>
      </div>`;
    $$<HTMLButtonElement>("[data-cu-compare-remove]").forEach((b) =>
      b.addEventListener("click", () => {
        compare.splice(Number(b.dataset.cuCompareRemove), 1);
        saveStore(STORE_COMPARE, compare);
        renderCompare();
      }),
    );
  };
  const addCompare = (raw: string): boolean => {
    const label = raw.trim().replace(/\s+/g, " ").slice(0, 60);
    if (!label) return false;
    if (compare.some((c) => c.toLowerCase() === label.toLowerCase())) {
      compareMsg.textContent = `“${label}” is already in the comparison.`;
      return true;
    }
    if (compare.length >= 3) {
      compareMsg.textContent = "The comparison holds three companies. Remove one before adding another.";
      return true;
    }
    compare = [...compare, label];
    saveStore(STORE_COMPARE, compare);
    compareMsg.textContent = `Added “${label}”. Values stay blank until data is connected.`;
    renderCompare();
    return true;
  };
  $<HTMLFormElement>("[data-cu-compare-form]").addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (!addCompare(compareInput.value)) compareMsg.textContent = "Type a company name or ticker label first.";
    else compareInput.value = "";
  });
  renderCompare();

  /* ---------------- watchlists ---------------- */
  const watchHost = $<HTMLElement>("[data-cu-watchlists]");
  const watchMsg = $<HTMLElement>("[data-cu-wl-msg]");
  const watchForm = $<HTMLFormElement>("[data-cu-wl-form]");
  const watchInput = $<HTMLInputElement>("[data-cu-wl-input]");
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
        watchMsg.textContent = "A watchlist holds up to 25 company labels.";
        return true;
      }
      list.items.push(label);
      persistWatch();
    }
    watchMsg.textContent = `“${label}” saved to “${list.name}” on this device. Alerts are not connected.`;
    renderWatch();
    return true;
  };
  const renderWatch = () => {
    if (!watchlists.length) {
      watchHost.innerHTML = `<div class="cu-empty"><b>NO WATCHLISTS YET</b><p>Create a private watchlist above, then add company name or ticker labels. Lists stay in this browser only.</p></div>`;
      return;
    }
    watchHost.innerHTML = watchlists
      .map(
        (w) => `
        <div class="cu-wl" data-cu-wl="${esc(w.id)}">
          <div class="cu-wl-head">
            <div><b>${esc(w.name)}</b><span class="label">${w.items.length} ${w.items.length === 1 ? "label" : "labels"}</span></div>
            <button class="cu-col-remove" type="button" data-cu-wl-delete="${esc(w.id)}" aria-label="Delete watchlist ${esc(w.name)}">×</button>
          </div>
          <div class="cu-wl-items">
            ${w.items.length ? w.items.map((it) => `<span class="cu-wl-item"><button type="button" class="cu-wl-open" data-cu-open-profile="${esc(it)}">${esc(it)}</button><button type="button" class="cu-wl-remove" data-cu-wl-remove="${esc(it)}" aria-label="Remove ${esc(it)} from ${esc(w.name)}">×</button></span>`).join("") : `<p class="cu-hint">No companies added yet. Add a name or ticker label below.</p>`}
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
            watchMsg.textContent = "A watchlist holds up to 25 company labels.";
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

  /* ---------------- search ---------------- */
  const searchForm = $<HTMLFormElement>("[data-cu-search-form]");
  const queryInput = $<HTMLInputElement>("[data-cu-query]");
  const searchResult = $<HTMLElement>("[data-cu-search-result]");
  searchForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const q = queryInput.value.trim().replace(/\s+/g, " ").slice(0, 80);
    if (!q) {
      searchResult.innerHTML = `<div class="cu-empty"><b>TYPE A COMPANY TO SEARCH</b><p>Enter a company name, ticker or identifier. No records are returned until a company data source is connected.</p></div>`;
      return;
    }
    const region = $<HTMLSelectElement>("[data-cu-region]").value;
    const sector = $<HTMLSelectElement>("[data-cu-sector]").value;
    searchResult.innerHTML = `
      <div class="cu-empty cu-result-card">
        <b>0 COMPANIES RETURNED · DATA SOURCE NOT CONNECTED</b>
        <p>Query “${esc(q)}” · Region: ${esc(region)} · Sector: ${esc(sector)}. The search works, but no company records are displayed because no licensed company data source is connected yet.</p>
        <div class="cu-actions">
          <button class="btn small" type="button" data-cu-use="profile">OPEN PROFILE PREVIEW</button>
          <button class="btn small" type="button" data-cu-use="compare">ADD TO COMPARE</button>
          <button class="btn small" type="button" data-cu-use="watchlist">ADD TO WATCHLIST</button>
        </div>
        <p class="cu-msg" data-cu-use-msg aria-live="polite"></p>
      </div>`;
    const useMsg = searchResult.querySelector<HTMLElement>("[data-cu-use-msg]");
    searchResult.querySelectorAll<HTMLButtonElement>("[data-cu-use]").forEach((b) =>
      b.addEventListener("click", () => {
        const action = b.dataset.cuUse;
        if (action === "profile") {
          setProfile(q);
          selectTab("profile");
        } else if (action === "compare") {
          addCompare(q);
          selectTab("compare");
        } else if (action === "watchlist") {
          addWatchItem(q);
          selectTab("watchlist");
        }
        if (useMsg) useMsg.textContent = `“${q}” passed to the ${action === "watchlist" ? "watchlist" : action} tool. No company record is created.`;
      }),
    );
  });

  /* ---------------- relationship graph ---------------- */
  const svg = $<SVGSVGElement>("[data-cu-graph]");
  const nodeInfo = $<HTMLElement>("[data-cu-node-info]");
  const nodeEls = $$<SVGGElement>("[data-cu-node]");
  const edgeEls = $$<SVGLineElement>("[data-cu-edge]");
  $$<HTMLButtonElement>("[data-cu-layer]").forEach((b) =>
    b.addEventListener("click", () => {
      const layer = b.dataset.cuLayer ?? "all";
      $$<HTMLButtonElement>("[data-cu-layer]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      svg.dataset.layer = layer;
      nodeEls.forEach((n) => {
        const match = layer === "all" || n.dataset.cuNodeLayer === layer || n.dataset.cuNode === "subject";
        n.classList.toggle("is-dim", !match);
      });
      edgeEls.forEach((e) => e.classList.toggle("is-dim", !(layer === "all" || e.dataset.cuEdge === layer)));
      nodeInfo.innerHTML = `<span class="label">Layer filter</span><p>Showing the ${esc(layer === "all" ? "complete illustrative graph" : layer)} layer. Layering works; real company links are not connected yet.</p>`;
    }),
  );
  const selectNode = (node: SVGGElement) => {
    nodeEls.forEach((n) => n.classList.toggle("is-selected", n === node));
    const data = GRAPH_NODES.find((n) => n.id === node.dataset.cuNode);
    if (!data) return;
    nodeInfo.innerHTML = `<span class="label">Selected node · illustrative placeholder</span><p><b>${esc(data.label)}</b> — ${esc(data.sub)}. Node details appear when company relationship data is connected. This node is not a real company or ownership record.</p>`;
  };
  nodeEls.forEach((n) => {
    n.addEventListener("click", () => selectNode(n));
    n.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        selectNode(n);
      }
    });
  });

  /* ---------------- ownership preview ---------------- */
  const ownRange = $<HTMLInputElement>("[data-cu-own-range]");
  const ownOut = $<HTMLOutputElement>("[data-cu-own-out]");
  const ownNote = $<HTMLElement>("[data-cu-own-note]");
  const depthSelect = $<HTMLSelectElement>("[data-cu-depth]");
  const treeRows = $$<HTMLElement>("[data-cu-tree] [data-level]");
  const refreshOwn = () => {
    const v = Number(ownRange.value);
    ownOut.textContent = `≥ ${v}%`;
    ownNote.textContent = `Threshold set to ≥ ${v}%. Rows shown are structural placeholders; ownership percentages are not connected, so no row is filtered out. Records are not invented.`;
  };
  ownRange.addEventListener("input", refreshOwn);
  depthSelect.addEventListener("change", () => {
    const depth = Number(depthSelect.value);
    treeRows.forEach((r) => {
      r.hidden = Number(r.dataset.level) > depth;
    });
  });
  refreshOwn();

  /* ---------------- search result quick actions (delegated for watchlist) ---------------- */
  section.addEventListener("click", (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    const profileBtn = target.closest<HTMLButtonElement>("[data-cu-open-profile]");
    if (profileBtn) {
      setProfile(profileBtn.dataset.cuOpenProfile ?? "");
      selectTab("profile");
    }
  });
}
