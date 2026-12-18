import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../worker.js";

/* ---------- D1 shim over in-memory SQLite (read-only for page requests) ---------- */
const sqlite = new DatabaseSync(":memory:");
class Stmt {
  constructor(sql, args = []) {
    this.sql = sql;
    this.args = args;
  }
  bind(...args) {
    return new Stmt(this.sql, args);
  }
  async all() {
    return { results: sqlite.prepare(this.sql).all(...this.args), success: true };
  }
  async first() {
    const row = sqlite.prepare(this.sql).get(...this.args);
    return row === undefined ? null : row;
  }
  async run() {
    const r = sqlite.prepare(this.sql).run(...this.args);
    return { success: true, meta: { changes: Number(r.changes) } };
  }
}
const DB = {
  prepare(sql) {
    return new Stmt(sql);
  },
  async batch(stmts) {
    const out = [];
    sqlite.exec("BEGIN");
    try {
      for (const s of stmts) out.push(await s.run());
      sqlite.exec("COMMIT");
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
    return out;
  },
};
sqlite.exec(`CREATE TABLE IF NOT EXISTS ipo_subscription_daily (
  deal_id TEXT NOT NULL, date TEXT NOT NULL, symbol TEXT, name TEXT,
  total REAL, qib REAL, nii REAL, retail REAL, employee REAL, shareholder REAL,
  consolidated_total REAL, categories_json TEXT, consolidated_json TEXT,
  source TEXT, source_url TEXT, fetched_at TEXT, updated_at TEXT,
  PRIMARY KEY (deal_id, date)
)`);
const insertSnap = sqlite.prepare("INSERT INTO ipo_subscription_daily (deal_id, date, symbol, name, total, qib, nii, retail, employee, shareholder, consolidated_total, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
insertSnap.run("in-ATOM", "2026-12-16", "ATOM", "Atom Test Limited", 1.5, 2.0, 1.2, 1.1, null, null, 1.6, "2026-12-16T12:00:00.000Z");
insertSnap.run("in-ATOM", "2026-12-17", "ATOM", "Atom Test Limited", 2.21, 3.0, 4.0, 2.0, 0.5, null, 2.2, "2026-12-17T12:00:00.000Z");

/* ---------- mocked public providers ---------- */
const jsonRes = (obj, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => "application/json", getSetCookie: () => [] },
  json: async () => obj,
  text: async () => JSON.stringify(obj),
});
const notFound = () => jsonRes({ errors: [{ status: "404" }] }, 404);
const htmlRes = (html) => ({ ok: true, status: 200, headers: { get: () => "text/html", getSetCookie: () => ["nsit=abc; path=/"] }, text: async () => html, json: async () => ({}) });

const NOW = new Date();
const CUR_MONTH = `${NOW.getUTCFullYear()}-${String(NOW.getUTCMonth() + 1).padStart(2, "0")}`;
const TODAY = NOW.toISOString().slice(0, 10);
const LIST_DATE = TODAY;
const usDate = (iso) => { const [y, m, d] = iso.split("-"); return `${m}/${d}/${y}`; };

const IPOX_LEI = "IPOXLEI000000000001";
const leiRecord = (id, name) => ({
  data: {
    id,
    type: "lei-records",
    attributes: {
      lei: id,
      entity: { legalName: { name }, transliteratedOtherNames: [], jurisdiction: "US-DE", status: "ACTIVE", legalForm: { id: "XYZ" }, category: "GENERAL", registeredAs: "123", headquartersAddress: { addressLines: ["1 IPO WAY"], city: "NEW YORK", region: "US-NY", country: "US", postalCode: "10001" } },
      registration: { status: "ISSUED", initialRegistrationDate: "2020-01-01T00:00:00Z", lastUpdateDate: "2026-01-01T00:00:00Z" },
    },
  },
});

const sharesRow = { end: LIST_DATE, val: 100, accn: "a", fy: 2026, fp: "FY", form: "10-K", filed: LIST_DATE };
const annual = (start, end, val, fy) => ({ start, end, val, accn: "a", fy, fp: "FY", form: "10-K", filed: `${fy}-11-01` });
const IPOX_FACTS = {
  cik: 9000001,
  entityName: "IPO Test Inc.",
  facts: {
    dei: { EntityCommonStockSharesOutstanding: { units: { shares: [sharesRow] } } },
    "us-gaap": {
      RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [annual("2024-10-01", "2025-09-30", 800, 2025), annual("2025-10-01", "2026-09-30", 1000, 2026)] } },
      GrossProfit: { units: { USD: [annual("2025-10-01", "2026-09-30", 500, 2026)] } },
      OperatingIncomeLoss: { units: { USD: [annual("2025-10-01", "2026-09-30", 200, 2026)] } },
      NetIncomeLoss: { units: { USD: [annual("2024-10-01", "2025-09-30", 80, 2025), annual("2025-10-01", "2026-09-30", 120, 2026)] } },
      EarningsPerShareDiluted: { units: { "USD/shares": [annual("2025-10-01", "2026-09-30", 2, 2026)] } },
      Assets: { units: { USD: [{ end: "2026-09-30", val: 2000, accn: "a", fy: 2026, fp: "FY", form: "10-K", filed: "2026-11-01" }] } },
      Liabilities: { units: { USD: [{ end: "2026-09-30", val: 1000, accn: "a", fy: 2026, fp: "FY", form: "10-K", filed: "2026-11-01" }] } },
      StockholdersEquity: { units: { USD: [{ end: "2026-09-30", val: 1000, accn: "a", fy: 2026, fp: "FY", form: "10-K", filed: "2026-11-01" }] } },
      CashAndCashEquivalentsAtCarryingValue: { units: { USD: [{ end: "2026-09-30", val: 300, accn: "a", fy: 2026, fp: "FY", form: "10-K", filed: "2026-11-01" }] } },
      NetCashProvidedByUsedInOperatingActivities: { units: { USD: [annual("2025-10-01", "2026-09-30", 150, 2026)] } },
    },
  },
};

const IPOX_SUB = {
  cik: "0009000001",
  name: "IPO Test Inc.",
  tickers: ["IPOX"],
  exchanges: ["Nasdaq"],
  sic: "7372",
  sicDescription: "Services-Prepackaged Software",
  entityType: "operating",
  category: "Emerging growth company",
  fiscalYearEnd: "0930",
  stateOfIncorporationDescription: "DE",
  phones: "",
  lei: "",
  description: "IPO Test Inc. provides a test research platform.",
  addresses: { business: { street1: "1 IPO WAY", city: "NEW YORK", stateOrCountry: "NY", zipCode: "10001" } },
  filings: {
    recent: {
      form: ["424B4", "10-K"],
      filingDate: ["2026-12-01", "2026-11-01"],
      accessionNumber: ["0009000001-26-000002", "0009000001-26-000001"],
      primaryDocument: ["ipo424b4.htm", "ipo10k.htm"],
      primaryDocDescription: ["Prospectus", "Annual report"],
    },
  },
};

const nasdaqRows = () => ({
  data: {
    upcoming: { rows: [] },
    priced: {
      rows: [
        {
          companyName: "IPO Test Inc.",
          dealID: "9001",
          proposedTickerSymbol: "IPOX",
          proposedExchange: "Nasdaq",
          proposedSharePrice: "$20.00-$24.00",
          sharesOffered: "10,000,000",
          dollarValueOfSharesOffered: "$220,000,000",
          filedDate: usDate("2026-11-01"),
          pricedDate: usDate(LIST_DATE),
        },
      ],
    },
    filed: { rows: [] },
    withdrawn: { rows: [] },
    lastUpdatedTime: "test",
  },
});

const nseCurrent = () => [
  {
    symbol: "ATOM",
    companyName: "Atom Test Limited",
    issuePrice: "120-127",
    issueSize: "1000000",
    noOfTime: "5.25",
    issueType: "Offer for Sale + Fresh Issue",
    issueStartDate: TODAY,
    issueEndDate: new Date(NOW.getTime() + 2 * 86400000).toISOString().slice(0, 10),
  },
];

const nseDetail = () => ({
  companyName: "Atom Test Limited",
  metaInfo: { symbol: "ATOM" },
  bidDetails: [
    { category: "Qualified Institutional Buyers(QIBs)", noOfSharesOffered: "300000", noOfsharesBid: "900000", noOfTime: "3.0" },
    { category: "Non Institutional Investors", noOfSharesOffered: "150000", noOfsharesBid: "600000", noOfTime: "4.0" },
    { category: "Retail Individual Investors(RIIs)", noOfSharesOffered: "350000", noOfsharesBid: "700000", noOfTime: "2.0" },
    { category: "Employees", noOfSharesOffered: "20000", noOfsharesBid: "10000", noOfTime: "0.5" },
    { category: "Total", noOfSharesOffered: "1000000", noOfsharesBid: "2210000", noOfTime: "2.21" },
  ],
  activeCat: {
    dataList: [
      { category: "Category", noOfShareOffered: "No.of shares offered/reserved", noOfSharesBid: "No. of shares bid for", noOfTotalMeant: "No. of times of total meant for the category" },
      { category: "Qualified Institutional Buyers(QIBs)", noOfShareOffered: "300000", noOfSharesBid: "900000", noOfTotalMeant: "3.0" },
      { category: "Non Institutional Investors", noOfShareOffered: "150000", noOfSharesBid: "600000", noOfTotalMeant: "4.0" },
      { category: "Retail Individual Investors(RIIs)", noOfShareOffered: "350000", noOfSharesBid: "700000", noOfTotalMeant: "2.0" },
      { category: "Total", noOfShareOffered: "1000000", noOfSharesBid: "2200000", noOfTotalMeant: "2.2" },
    ],
  },
  issueInfo: { dataList: [] },
});

const yahooChart = (prices, extra = {}) => ({
  chart: {
    result: [
      {
        meta: { regularMarketPrice: prices[prices.length - 1], currency: "USD", fullExchangeName: "NasdaqGS", exchangeName: "NMS", regularMarketTime: 1797000000, ...extra },
        timestamp: prices.map((_, i) => Math.floor(NOW.getTime() / 1000) - (prices.length - 1 - i) * 86400),
        indicators: { quote: [{ open: prices, high: prices.map((p) => p + 1), low: prices.map((p) => p - 1), close: prices, volume: prices.map(() => 1000) }] },
      },
    ],
    error: null,
  },
});

globalThis.fetch = async (rawUrl) => {
  const u = String(rawUrl);
  const d = decodeURIComponent(u);
  if (u.includes("api.nasdaq.com/api/ipo/calendar")) {
    return jsonRes(u.includes(`date=${CUR_MONTH}`) ? nasdaqRows() : { data: { upcoming: { rows: [] }, priced: { rows: [] }, filed: { rows: [] }, withdrawn: { rows: [] } } });
  }
  if (u.startsWith("https://www.nseindia.com/market-data/") ) return htmlRes("<html>nse</html>");
  if (u.includes("/api/ipo-current-issue")) return jsonRes(nseCurrent());
  if (u.includes("/api/all-upcoming-issues")) return jsonRes([]);
  if (u.includes("/api/ipo-detail?symbol=ATOM")) return jsonRes(nseDetail());
  if (u.includes("company_tickers.json")) return jsonRes({ 0: { cik_str: 9000001, ticker: "IPOX", title: "IPO Test Inc." } });
  if (u.includes("submissions/CIK0009000001.json")) return jsonRes(IPOX_SUB);
  if (u.includes("companyfacts/CIK0009000001.json")) return jsonRes(IPOX_FACTS);
  if (u.includes("data.sec.gov/submissions/") || u.includes("data.sec.gov/api/xbrl/companyfacts/")) return notFound();
  if (u.includes("query1.finance.yahoo.com/v8/finance/chart/IPOX")) return jsonRes(yahooChart([22, 24, 26], { shortName: "IPO TEST", longName: "IPO Test Inc." }));
  if (u.includes("finance.yahoo.com/v8/finance/chart/%5EGSPC") || u.includes("chart/%5EGSPC")) return jsonRes(yahooChart([5000, 5050, 5100], { currency: "USD" }));
  if (u.includes("finance.yahoo.com/v8/finance/chart/ATOM.NS")) return notFound();
  if (u.includes("finance.yahoo.com/ws/fundamentals-timeseries/")) return jsonRes({ timeseries: { result: [] } });
  if (u.includes("finance.yahoo.com/v1/finance/search")) return jsonRes({ quotes: [] });
  if (u.includes("efts.sec.gov/LATEST/search-index")) {
    return jsonRes({
      hits: {
        total: { value: 1 },
        hits: [{ _id: "0009000001-26-000002:ipo424b4.htm", _source: { ciks: ["0009000001"], display_names: ["IPO Test Inc.  (IPOX)  (CIK 0009000001)"], form: "424B4", file_type: "424B4", file_date: "2026-12-01" } }],
      },
    });
  }
  if (u.includes("api.gleif.org")) {
    if (u.includes("fuzzycompletions") && d.includes("IPO Test Inc.")) {
      return jsonRes({ data: [{ attributes: { value: "IPO Test Inc." }, relationships: { "lei-records": { data: { id: IPOX_LEI } } } }] });
    }
    if (u.includes("fuzzycompletions") || d.includes("filter[entity.legalName]") || d.includes("filter[fulltext]")) return jsonRes({ data: [] });
    if (u.includes(`/lei-records/${IPOX_LEI}/direct-parent-relationship`)) return notFound();
    if (u.includes(`/lei-records/${IPOX_LEI}/ultimate-parent-relationship`)) return notFound();
    if (u.includes(`/lei-records/${IPOX_LEI}/direct-children`)) return jsonRes({ meta: { pagination: { total: 0 } }, data: [] });
    if (u.includes(`/lei-records/${IPOX_LEI}`)) return jsonRes(leiRecord(IPOX_LEI, "IPO Test Inc."));
    return notFound();
  }
  throw new Error("unexpected fetch " + u);
};

const env = { DB, ASSETS: { fetch: async () => new Response("asset") } };
async function call(path) {
  const res = await worker.fetch(new Request(`https://akverse.example${path}`), env);
  return { res, body: await res.json() };
}

/* ---------- wiring ---------- */

test("IPO Intelligence is wired as Section 09 before About with all internal areas and honest labels", () => {
  const src = readFileSync(new URL("../src/ipoIntelligence.ts", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../src/ui.ts", import.meta.url), "utf8");
  const content = readFileSync(new URL("../src/content.ts", import.meta.url), "utf8");
  assert.match(content, /\{ id: "ipo-intelligence", label: "IPO Intelligence", index: "09"/);
  assert.match(content, /\{ id: "about", label: "About", index: "11"/);
  assert.match(ui, /ipoIntelligenceSection\(\),\s*\n\s*capitalUniverseSection\(\),\s*\n\s*aboutSection\(\),/);
  assert.match(ui, /mountIpoIntelligence\(sectionsHost\)/);
  assert.match(src, /\/api\/ipo-intel\?view=profile&id=/);
  assert.match(src, /\/api\/ipo-intel\?view=search&q=/);
  assert.match(src, /\/api\/ipo-intel\?view=ai&id=/);
  for (const id of ["radar", "search", "profile", "subscription", "fundamentals", "ownership", "performance", "risk", "score", "ai", "compare", "workspace"]) {
    assert.match(src, new RegExp(`id: "${id}"`), `tab ${id} exists`);
  }
  assert.match(src, /NO GENERATIVE MODEL CONNECTED/);
  assert.match(src, /not investment advice/i);
  assert.match(src, /Not extracted/);
});

/* ---------- radar + search ---------- */

test("IPO radar lists US and NSE deals with stage labels, filters and honest limits", async () => {
  const { res, body } = await call("/api/ipo-intel?view=radar");
  assert.equal(res.status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.writes, 0);
  const us = body.items.find((i) => i.id === "us-9001");
  assert.ok(us, "US priced deal appears");
  assert.equal(us.name, "IPO Test Inc.");
  assert.equal(us.stage, "recently-listed");
  assert.equal(us.marketType, "Mainboard");
  assert.equal(us.dataStatus, "historical");
  const ind = body.items.find((i) => i.id === "in-ATOM");
  assert.ok(ind, "NSE open issue appears");
  assert.equal(ind.stage, "closing-soon");
  assert.equal(ind.dataStatus, "delayed");
  assert.equal(ind.subscription, 5.25);
  assert.match(ind.issueType, /Fresh Issue/);
  assert.ok(body.notes.some((n) => /SME IPOs, industry labels, lot size and registrar are not published/.test(n)));

  const sme = await call("/api/ipo-intel?view=radar&market=sme");
  assert.equal(sme.body.total, 0, "SME is not covered and returns no rows");
  const usOnly = await call("/api/ipo-intel?view=radar&exchange=Nasdaq");
  assert.deepEqual(usOnly.body.items.map((i) => i.id), ["us-9001"]);
  const closed = await call("/api/ipo-intel?view=radar&status=closed");
  assert.equal(closed.body.items.length, 0);
  const q = await call("/api/ipo-intel?view=radar&q=Atom");
  assert.deepEqual(q.body.items.map((i) => i.id), ["in-ATOM"]);
});

test("unified IPO search returns deal matches and related Company Universe companies", async () => {
  const { res, body } = await call("/api/ipo-intel?view=search&q=Atom");
  assert.equal(res.status, 200);
  assert.equal(body.status, "connected");
  assert.ok(body.deals.some((d) => d.id === "in-ATOM"));
  assert.ok(body.notCovered.some((x) => /Industry/.test(x.field)));
  assert.ok(body.notCovered.some((x) => /Investor/.test(x.field)));
  const missing = await call("/api/ipo-intel?view=search&q=");
  assert.equal(missing.res.status, 400);
});

/* ---------- profile / fundamentals / ownership / performance / docs / score ---------- */

test("US IPO profile combines SEC financials, valuation, EDGAR documents, GLEIF ownership, listing performance and a transparent score", async () => {
  const { res, body } = await call("/api/ipo-intel?view=profile&id=us-9001");
  assert.equal(res.status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.writes, 0);
  assert.equal(body.deal.name, "IPO Test Inc.");
  assert.equal(body.company.universe.kind, "sec");
  assert.equal(body.company.universe.cik, "0009000001");
  assert.equal(body.financials.available, true);
  assert.equal(body.financials.provider, "SEC EDGAR XBRL company facts");
  assert.equal(body.financials.revenue.value, 1000);
  assert.equal(body.financials.currency, "USD");
  assert.ok(body.financialHistory.length >= 2, "multi-year history is returned");
  assert.equal(body.financialHistory[0].revenue, 1000);
  assert.equal(body.financialHistory[1].revenue, 800);
  assert.equal(body.valuation.peAtIssue.value, 11, "issue price 22 / EPS 2");
  assert.equal(body.valuation.issueMarketCap.value, 2200, "issue price 22 x 100 shares");
  assert.equal(body.valuation.pbAtIssue.value, 2.2, "issue market cap 2200 / equity 1000");
  assert.equal(body.valuation.ev.value, 2900, "2200 + liabilities 1000 - cash 300");
  assert.equal(body.valuation.ebitdaMultiple.value, null);
  assert.equal(body.valuation.peerComparison.available, false);
  assert.equal(body.documents.status, "connected");
  assert.ok(body.documents.items.some((d) => d.form === "424B4" && d.url.includes("sec.gov/Archives/edgar/data/9000001/")));
  assert.equal(body.ownership.deferred, true, "ownership loads in its own light request");
  assert.equal(body.performance.deferred, true, "performance loads in its own light request");
  assert.equal(body.risk.extracted, false);
  assert.ok(body.risk.categories.length >= 10);
  assert.equal(body.subscription.available, false, "Nasdaq calendar has no subscription demand");

  const own = await call("/api/ipo-intel?view=ownership&id=us-9001");
  assert.equal(own.res.status, 200);
  assert.equal(own.body.status, "connected");
  assert.equal(own.body.writes, 0);
  assert.equal(own.body.ownership.available, true);
  assert.equal(own.body.ownership.entity.lei, IPOX_LEI);
  assert.equal(own.body.ownership.percentagesPublished, false);
  assert.equal(own.body.ownership.shareholding.available, false, "promoter/anchor data is not invented");

  const perf = await call("/api/ipo-intel?view=performance&id=us-9001");
  assert.equal(perf.res.status, 200);
  assert.equal(perf.body.status, "connected");
  assert.equal(perf.body.writes, 0);
  const pf = perf.body.performance;
  assert.equal(pf.available, true);
  assert.equal(pf.issuePrice, 22);
  assert.equal(pf.listingPrice, 22);
  assert.equal(pf.currentPrice, 26);
  assert.ok(Math.abs(pf.sinceListingPct - ((26 - 22) / 22) * 100) < 1e-9);
  assert.equal(pf.benchmark.symbol, "^GSPC");
  assert.ok(pf.series.length >= 2);

  const s = body.score;
  assert.ok(s.overall != null && s.overall > 0 && s.overall <= 100);
  assert.equal(s.totalComponents, 8);
  assert.equal(s.components.find((c) => c.key === "industryPosition").status, "not_assessed");
  assert.equal(s.components.find((c) => c.key === "governance").status, "not_assessed");
  assert.equal(s.scoredComponents, 6);
  assert.equal(s.completeness, 75);
  assert.ok(s.methodology.length >= 8);
  assert.match(s.disclaimer, /not a prediction of listing gains/);
  assert.ok(s.missing.some((m) => /Industry position/.test(m)));
});

test("NSE IPO profile shows real subscription, official document portals and honest unavailable financials", async () => {
  const { res, body } = await call("/api/ipo-intel?view=profile&id=in-ATOM");
  assert.equal(res.status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.deal.countryIso, "IND");
  assert.equal(body.subscription.available, true);
  assert.equal(body.subscription.total, 2.21, "NSE category-wise detail total is used");
  assert.match(body.subscription.statusLabel, /delayed snapshot/);
  assert.equal(body.subscription.categories.length, 4);
  const cat = (name) => body.subscription.categories.find((c) => c.name === name);
  assert.equal(cat("QIB").value, 3);
  assert.equal(cat("NII").value, 4);
  assert.equal(cat("Retail").value, 2);
  assert.equal(cat("Employee").value, 0.5);
  assert.equal(cat("QIB").sharesBid, 900000);
  assert.equal(body.subscription.consolidated.available, true);
  assert.equal(body.subscription.consolidated.total, 2.2);
  assert.equal(body.subscription.history.length, 2, "stored daily snapshots are returned");
  assert.equal(body.subscription.history[0].date, "2026-12-16");
  assert.equal(body.subscription.history[1].total, 2.21);
  assert.match(body.subscription.historyNote, /day-wise history API/);
  assert.ok(body.sources.some((s) => /ipo-detail/.test(s.name)));
  assert.equal(body.financials.available, false);
  assert.match(body.financials.error, /No connected source|No annual/i);
  assert.equal(body.documents.status, "not-applicable");
  assert.ok(body.documents.items.some((d) => /NSE/.test(d.source)));
  assert.ok(body.documents.items.some((d) => /BSE/.test(d.source)));
  assert.ok(body.documents.items.some((d) => /SEBI/.test(d.source)));
  assert.equal(body.performance.deferred, true);
  assert.equal(body.ownership.deferred, true);
  assert.equal(body.score.overall, null, "no components are scored without data");
  assert.equal(body.score.completeness, 0);
  assert.equal(body.writes, 0);

  const sub = await call("/api/ipo-intel?view=subscription&id=in-ATOM");
  assert.equal(sub.res.status, 200);
  assert.equal(sub.body.status, "connected");
  assert.equal(sub.body.writes, 0);
  assert.equal(sub.body.subscription.total, 2.21);
  assert.equal(sub.body.subscription.categories.find((c) => c.name === "Retail").value, 2);
  assert.equal(sub.body.subscription.history.length, 2);

  const own = await call("/api/ipo-intel?view=ownership&id=in-ATOM");
  assert.equal(own.res.status, 200);
  assert.equal(own.body.ownership.available, false);
  const perf = await call("/api/ipo-intel?view=performance&id=in-ATOM");
  assert.equal(perf.res.status, 200);
  assert.equal(perf.body.performance.available, false);
  assert.match(perf.body.performance.note, /not listed yet/i);

  const missing = await call("/api/ipo-intel?view=profile&id=us-does-not-exist");
  assert.equal(missing.res.status, 200);
  assert.equal(missing.body.status, "not-found");
  const bad = await call("/api/ipo-intel?view=profile&id=bad%20id");
  assert.equal(bad.res.status, 400);
});

/* ---------- AI analyst ---------- */

test("retrieval-based IPO analyst answers from loaded data with citations and names missing data", async () => {
  const profit = await call(`/api/ipo-intel?view=ai&id=us-9001&q=${encodeURIComponent("Is the company financially profitable?")}`);
  assert.equal(profit.res.status, 200);
  assert.equal(profit.body.mode, "retrieval-based");
  assert.match(profit.body.modeLabel, /no generative model connected/i);
  assert.match(profit.body.answer, /reported a profit/i);
  assert.ok(profit.body.facts.some((f) => /Net income FY 2026/.test(f)));
  assert.ok(profit.body.citations.length >= 1);
  assert.match(profit.body.disclaimer, /not investment advice/i);

  const anchor = await call(`/api/ipo-intel?view=ai&id=us-9001&q=${encodeURIComponent("Who are the anchor investors?")}`);
  assert.match(anchor.body.answer, /not in the connected feeds/i);
  assert.ok(anchor.body.missing.some((m) => /anchor investors/i.test(m)));

  const val = await call(`/api/ipo-intel?view=ai&id=us-9001&q=${encodeURIComponent("How expensive is its valuation compared with peers?")}`);
  assert.match(val.body.answer, /P\/E about 11\.0×/);
  assert.match(val.body.answer, /Peer multiples are not published/);

  const ind = await call(`/api/ipo-intel?view=ai&id=in-ATOM&q=${encodeURIComponent("Summarise the financial statements.")}`);
  assert.match(ind.body.answer, /No financial statements are available/i);
  assert.equal(ind.body.writes, 0);

  const sub = await call(`/api/ipo-intel?view=ai&id=in-ATOM&q=${encodeURIComponent("What is the subscription demand by category?")}`);
  assert.match(sub.body.answer, /QIB 3×/);
  assert.match(sub.body.answer, /NII 4×/);
  assert.match(sub.body.answer, /Retail 2×/);
  assert.match(sub.body.answer, /Daily snapshots recorded: 2 day\(s\)/);
  assert.ok(sub.body.citations.some((c) => /ipo-detail/.test(c.name)));

  const noQ = await call("/api/ipo-intel?view=ai&id=us-9001");
  assert.equal(noQ.res.status, 400);
});

/* ---------- IPO lifecycle, calendar and chart data ---------- */

test("IPO lifecycle has 12 ordered milestones with honest statuses, sources and progress", async () => {
  const us = await call("/api/ipo-intel?view=lifecycle&id=us-9001");
  assert.equal(us.res.status, 200);
  assert.equal(us.body.status, "connected");
  assert.equal(us.body.writes, 0);
  const ms = us.body.lifecycle.milestones;
  assert.equal(ms.length, 12);
  assert.deepEqual(ms.map((m) => m.key), ["announcement", "drhp", "regulatory", "rhp", "priceBand", "open", "subscription", "close", "allotment", "refund", "demat", "listing"]);
  const byKey = (k) => ms.find((m) => m.key === k);
  for (const m of ms) {
    assert.ok(m.name && m.status && m.description && m.source && m.updatedAt, "milestone has full fields");
    assert.ok(["completed", "upcoming", "delayed", "cancelled", "unavailable"].includes(m.status), "known status");
  }
  assert.equal(byKey("announcement").status, "unavailable", "announcement date is not invented");
  assert.equal(byKey("drhp").date, "2026-11-01");
  assert.equal(byKey("drhp").status, "completed");
  assert.equal(byKey("rhp").date, "2026-12-01", "424B prospectus date from EDGAR");
  assert.equal(byKey("listing").date, LIST_DATE);
  assert.equal(byKey("listing").status, "completed");
  assert.equal(byKey("subscription").status, "unavailable", "US listings have no subscription feed");
  for (const k of ["allotment", "refund", "demat"]) assert.equal(byKey(k).status, "unavailable", `${k} is not published in the feed`);
  assert.equal(us.body.lifecycle.progress.total, 12);
  assert.equal(us.body.lifecycle.progress.currentStage.key, "listing");
  assert.ok(us.body.lifecycle.progress.completed >= 4);
  assert.match(us.body.lifecycle.progress.note, /does not follow an identical regulatory sequence/i);

  const ind = await call("/api/ipo-intel?view=lifecycle&id=in-ATOM");
  assert.equal(ind.res.status, 200);
  assert.equal(ind.body.writes, 0);
  const im = (k) => ind.body.lifecycle.milestones.find((m) => m.key === k);
  assert.equal(im("open").date, TODAY);
  assert.equal(im("open").status, "completed");
  assert.equal(im("close").status, "upcoming");
  assert.equal(im("subscription").status, "completed");
  assert.equal(im("subscription").date, "2026-12-17", "latest stored snapshot date");
  assert.match(im("subscription").description, /2\.21×/);
  assert.equal(im("listing").status, "unavailable", "NSE feed has no listing date");
  assert.equal(ind.body.lifecycle.progress.currentStage.key, "subscription");
  assert.equal(ind.body.lifecycle.sources.every((s) => s.name), true);
});

test("IPO milestone calendar lists dated events by month and range without inventing dates", async () => {
  const month = await call(`/api/ipo-intel?view=calendar&month=${CUR_MONTH}`);
  assert.equal(month.res.status, 200);
  assert.equal(month.body.status, "connected");
  assert.equal(month.body.writes, 0);
  const atomOpen = month.body.events.find((e) => e.dealId === "in-ATOM" && e.type === "opening");
  assert.ok(atomOpen, "opening event present");
  assert.equal(atomOpen.date, TODAY);
  assert.equal(atomOpen.status, "completed");
  const atomClose = month.body.events.find((e) => e.dealId === "in-ATOM" && e.type === "closing");
  assert.ok(atomClose && atomClose.status === "scheduled", "future close is scheduled");
  const usListing = month.body.events.find((e) => e.dealId === "us-9001" && e.type === "listing");
  assert.ok(usListing, "US listing event present");
  assert.equal(usListing.status, "completed");
  assert.ok(!month.body.events.some((e) => ["allotment", "refund", "demat"].includes(e.type)), "unpublished event types are not invented");
  assert.equal(month.body.unavailableTypes.length, 3);
  for (const e of month.body.events) assert.ok(e.date.startsWith(CUR_MONTH));

  const range = await call(`/api/ipo-intel?view=calendar&from=${TODAY}&to=${TODAY}`);
  assert.equal(range.res.status, 200);
  assert.ok(range.body.events.length >= 2);
  assert.ok(range.body.events.every((e) => e.date === TODAY));
  const bad = await call("/api/ipo-intel?view=calendar");
  assert.equal(bad.res.status, 400);
  const missing = await call("/api/ipo-intel?view=lifecycle&id=us-does-not-exist");
  assert.equal(missing.body.status, "not-found");
});

test("performance chart data separates issue price, listing-day range, daily closes and benchmark", async () => {
  const perf = await call("/api/ipo-intel?view=performance&id=us-9001");
  assert.equal(perf.res.status, 200);
  const pf = perf.body.performance;
  assert.equal(pf.issuePriceStatus, "official-published-band-midpoint");
  assert.equal(pf.listingHigh, 23, "listing-day high from daily bar");
  assert.equal(pf.listingLow, 21, "listing-day low from daily bar");
  assert.equal(pf.listingGainAbs, 0, "22 to 22");
  assert.equal(pf.sinceListingAbs, 4, "22 to 26");
  assert.equal(pf.sinceListingPriceAbs, 4, "22 to 26 from listing close");
  assert.equal(pf.listingDayRange, 2);
  assert.ok(pf.series.every((b) => "t" in b && "c" in b && "h" in b && "l" in b));
  assert.ok(Array.isArray(pf.benchmark.series) && pf.benchmark.series.length >= 2, "benchmark series for chart comparison");
  assert.ok(pf.benchmark.returnPct != null);
  assert.ok(pf.priceKinds.issuePrice && pf.priceKinds.listingPrice && pf.priceKinds.marketPrices);

  const sub = await call("/api/ipo-intel?view=subscription&id=in-ATOM");
  assert.equal(sub.body.subscription.openDate, TODAY);
  assert.ok("day" in sub.body.subscription.history[0], "day index field present");
  assert.match(sub.body.subscription.chartNote, /not interpolated/i);
});

/* ---------- validation ---------- */

test("IPO Intelligence API rejects unknown views, missing ids and non-GET methods", async () => {
  const unknown = await call("/api/ipo-intel?view=nope");
  assert.equal(unknown.res.status, 400);
  const noId = await call("/api/ipo-intel?view=profile");
  assert.equal(noId.res.status, 400);
  const noOwnId = await call("/api/ipo-intel?view=ownership");
  assert.equal(noOwnId.res.status, 400);
  const noPerfId = await call("/api/ipo-intel?view=performance");
  assert.equal(noPerfId.res.status, 400);
  const noSubId = await call("/api/ipo-intel?view=subscription");
  assert.equal(noSubId.res.status, 400);
  const noLifeId = await call("/api/ipo-intel?view=lifecycle");
  assert.equal(noLifeId.res.status, 400);
  const post = await worker.fetch(new Request("https://akverse.example/api/ipo-intel?view=radar", { method: "POST" }), env);
  assert.equal(post.status, 405);
  const body = await post.json();
  assert.equal(body.status, "error");
});
