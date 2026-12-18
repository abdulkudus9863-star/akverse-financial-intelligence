import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";

/* ---------- mocked official providers (SEC EDGAR, GLEIF, Yahoo chart) ---------- */
const jsonRes = (obj, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => "application/json" },
  json: async () => obj,
  text: async () => JSON.stringify(obj),
});
const notFound = () => jsonRes({ errors: [{ status: "404", title: "Resource not found" }] }, 404);

const TICKERS = {
  fields: ["cik", "name", "ticker", "exchange"],
  data: [
    [320193, "Apple Inc.", "AAPL", "Nasdaq"],
    [789019, "MICROSOFT CORP", "MSFT", "Nasdaq"],
    [1045810, "NVIDIA CORP", "NVDA", "Nasdaq"],
    [1418121, "Apple Hospitality REIT, Inc.", "APLE", "NYSE"],
    [2000001, "NO GLEIF MATCH INC", "NGMI", "NYSE"],
  ],
};

const APPLE_SUB = {
  cik: "0000320193",
  name: "Apple Inc.",
  tickers: ["AAPL"],
  exchanges: ["Nasdaq"],
  sic: "3571",
  sicDescription: "Electronic Computers",
  entityType: "operating",
  category: "Large accelerated filer",
  fiscalYearEnd: "0925",
  stateOfIncorporationDescription: "CA",
  phones: "",
  website: "",
  investorWebsite: "",
  lei: null,
  description: "",
  formerNames: [{ name: "APPLE COMPUTER INC", from: "1994-01-26T05:00:00.000Z", to: "2007-01-04T05:00:00.000Z" }],
  addresses: { business: { street1: "ONE APPLE PARK WAY", city: "CUPERTINO", stateOrCountry: "CA", stateOrCountryDescription: "CA", zipCode: "95014" } },
  filings: {
    recent: {
      form: ["8-K", "10-K", "4", "10-Q"],
      filingDate: ["2026-11-09", "2026-11-03", "2026-11-05", "2026-07-31"],
      accessionNumber: ["0000320193-26-000099", "0000320193-26-000026", "0000320193-26-000088", "0000320193-26-000050"],
      primaryDocument: ["doc8k.htm", "aapl-20260926.htm", "form4.xml", "aapl-20260627.htm"],
      primaryDocDescription: ["8-K", "10-K", "FORM 4", "10-Q"],
    },
  },
};

const MSFT_SUB = {
  cik: "0000789019",
  name: "MICROSOFT CORP",
  tickers: ["MSFT"],
  exchanges: ["Nasdaq"],
  sic: "7372",
  sicDescription: "Services-Prepackaged Software",
  entityType: "operating",
  category: "Large accelerated filer",
  fiscalYearEnd: "0630",
  stateOfIncorporationDescription: "WA",
  phones: "425-882-8080",
  lei: "",
  addresses: { business: { street1: "ONE MICROSOFT WAY", city: "REDMOND", stateOrCountry: "WA", stateOrCountryDescription: "WA", zipCode: "98052" } },
  filings: { recent: { form: ["10-K"], filingDate: ["2026-07-30"], accessionNumber: ["0000789019-26-000010"], primaryDocument: ["msft-10k.htm"], primaryDocDescription: ["10-K"] } },
};

const NO_MATCH_SUB = {
  cik: "0002000001",
  name: "NO GLEIF MATCH INC",
  tickers: ["NGMI"],
  exchanges: ["NYSE"],
  sic: "7372",
  sicDescription: "Services-Prepackaged Software",
  entityType: "operating",
  category: "",
  fiscalYearEnd: "1231",
  stateOfIncorporationDescription: "DE",
  phones: "",
  lei: "",
  addresses: { business: { street1: "1 MAIN ST", city: "DOVER", stateOrCountry: "DE", stateOrCountryDescription: "DE", zipCode: "19901" } },
  filings: { recent: { form: [], filingDate: [], accessionNumber: [], primaryDocument: [], primaryDocDescription: [] } },
};

const annual = (val, extra = {}) => ({
  start: "2025-09-28",
  end: "2026-09-26",
  val,
  accn: "0000320193-26-000026",
  fy: 2026,
  fp: "FY",
  form: "10-K",
  filed: "2026-11-03",
  ...extra,
});
const instant = (val) => ({ end: "2026-09-26", val, accn: "0000320193-26-000026", fy: 2026, fp: "FY", form: "10-K", filed: "2026-11-03" });

const APPLE_FACTS = {
  cik: 320193,
  entityName: "Apple Inc.",
  facts: {
    dei: {
      EntityCommonStockSharesOutstanding: {
        units: {
          shares: [
            { end: "2025-10-17", val: 900, accn: "0000320193-25-000010", fy: 2025, fp: "FY", form: "10-K", filed: "2025-10-31" },
            { end: "2026-10-23", val: 1000, accn: "0000320193-26-000026", fy: 2026, fp: "FY", form: "10-K", filed: "2026-11-03" },
          ],
        },
      },
    },
    "us-gaap": {
      RevenueFromContractWithCustomerExcludingAssessedTax: {
        units: {
          USD: [
            annual(300000000000, { start: "2024-09-29", end: "2025-09-27", fy: 2025, filed: "2025-10-31" }),
            annual(400000000000),
            annual(120000000000, { start: "2026-06-28", end: "2026-09-26", fp: "Q4", form: "10-Q", filed: "2026-07-31" }),
          ],
        },
      },
      NetIncomeLoss: { units: { USD: [annual(100000000000)] } },
      EarningsPerShareDiluted: { units: { "USD/shares": [annual(8)] } },
      CommonStockDividendsPerShareDeclared: { units: { "USD/shares": [annual(1)] } },
      Assets: { units: { USD: [instant(350000000000)] } },
      Liabilities: { units: { USD: [instant(250000000000)] } },
      StockholdersEquity: { units: { USD: [instant(100000000000)] } },
      CashAndCashEquivalentsAtCarryingValue: { units: { USD: [instant(30000000000)] } },
    },
  },
};

const MSFT_FACTS = {
  cik: 789019,
  entityName: "MICROSOFT CORP",
  facts: {
    dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: "2026-07-30", val: 500, form: "10-K", fy: 2026, fp: "FY", filed: "2026-07-30" }] } } },
    "us-gaap": {
      Revenues: { units: { USD: [{ start: "2025-07-01", end: "2026-06-30", val: 200000000000, form: "10-K", fy: 2026, fp: "FY", filed: "2026-07-30" }] } },
      NetIncomeLoss: { units: { USD: [{ start: "2025-07-01", end: "2026-06-30", val: 80000000000, form: "10-K", fy: 2026, fp: "FY", filed: "2026-07-30" }] } },
      EarningsPerShareDiluted: { units: { "USD/shares": [{ start: "2025-07-01", end: "2026-06-30", val: 10, form: "10-K", fy: 2026, fp: "FY", filed: "2026-07-30" }] } },
      Assets: { units: { USD: [{ end: "2026-06-30", val: 500000000000, form: "10-K", fy: 2026, fp: "FY", filed: "2026-07-30" }] } },
    },
  },
};

const yahoo = (price, extra = {}) => ({ chart: { result: [{ meta: { regularMarketPrice: price, currency: "USD", fullExchangeName: "NasdaqGS", regularMarketTime: 1797000000, ...extra } }], error: null } });
const yahooSearch = (quotes) => ({ quotes });
const yahooFund = (symbol, currency, rows, asOfDate = "2025-12-31") => ({
  timeseries: {
    result: Object.entries(rows).map(([type, val]) => ({
      meta: { symbol: [symbol], type: [type] },
      [type]: [{ asOfDate, periodType: "12M", currencyCode: currency, reportedValue: { raw: val, fmt: String(val) } }],
    })),
  },
});

const APPLE_LEI = "APPLELEI00000000001";
const MSFT_LEI = "MSFTLEI000000000001";
const HOLDCO_LEI = "HOLDCOLEI0000000001";
const NESTLE_LEI = "NESTLELEI0000000001";
const NESTLE_CHILD_LEI = "NESTLECHILD000000001";

const leiRecord = (id, name, jurisdiction, extra = {}) => ({
  data: {
    id,
    type: "lei-records",
    attributes: {
      lei: id,
      entity: { legalName: { name }, transliteratedOtherNames: [], jurisdiction, status: "ACTIVE", ...extra },
      registration: { status: "ISSUED" },
    },
  },
});

globalThis.fetch = async (rawUrl) => {
  const u = String(rawUrl);
  const d = decodeURIComponent(u);
  if (u.includes("company_tickers_exchange.json")) return jsonRes(TICKERS);
  if (u.includes("submissions/CIK0000320193.json")) return jsonRes(APPLE_SUB);
  if (u.includes("submissions/CIK0000789019.json")) return jsonRes(MSFT_SUB);
  if (u.includes("submissions/CIK0002000001.json")) return jsonRes(NO_MATCH_SUB);
  if (u.includes("companyfacts/CIK0000320193.json")) return jsonRes(APPLE_FACTS);
  if (u.includes("companyfacts/CIK0000789019.json")) return jsonRes(MSFT_FACTS);
  if (u.includes("data.sec.gov/submissions/") || u.includes("data.sec.gov/api/xbrl/companyfacts/")) return notFound();
  if (u.includes("finance.yahoo.com/v8/finance/chart/AAPL")) return jsonRes(yahoo(40));
  if (u.includes("finance.yahoo.com/v8/finance/chart/MSFT")) return jsonRes(yahoo(50));
  if (u.includes("finance.yahoo.com/v8/finance/chart/NESN.SW")) {
    return jsonRes(yahoo(84.67, { currency: "CHF", fullExchangeName: "Swiss", exchangeName: "EBS", shortName: "NESTLE N", longName: "Nestlé S.A." }));
  }
  if (u.includes("finance.yahoo.com/v8/finance/chart/7203.T")) {
    return jsonRes(yahoo(3273, { currency: "JPY", fullExchangeName: "Tokyo", exchangeName: "JPX", shortName: "TOYOTA MOTOR CORP", longName: "Toyota Motor Corporation" }));
  }
  if (u.includes("finance.yahoo.com/v8/finance/chart/BAD")) return notFound();
  if (u.includes("finance.yahoo.com/ws/fundamentals-timeseries/")) {
    if (u.includes("/NESN.SW")) {
      return jsonRes(yahooFund("NESN.SW", "CHF", {
        annualOperatingRevenue: 90000000000,
        annualNetIncome: 9033000000,
        annualTotalAssets: 127151000000,
        annualTotalLiabilitiesNetMinorityInterest: 94093000000,
        annualStockholdersEquity: 32810000000,
        annualCashAndCashEquivalents: 4279000000,
        annualOrdinarySharesNumber: 2572220000,
        annualFreeCashFlow: 10993000000,
      }));
    }
    if (u.includes("/7203.T")) {
      return jsonRes(yahooFund("7203.T", "JPY", {
        annualOperatingRevenue: 50684952000000,
        annualNetIncome: 3848098000000,
        annualTotalAssets: 105522331000000,
        annualOrdinarySharesNumber: 13033384474,
      }, "2026-03-31"));
    }
    return jsonRes({ timeseries: { result: [] } });
  }
  if (u.includes("finance.yahoo.com/v1/finance/search")) {
    if (d.includes("q=Toyota")) {
      return jsonRes(yahooSearch([
        { symbol: "7203.T", shortname: "TOYOTA MOTOR CORP", longname: "Toyota Motor Corporation", exchange: "JPX", exchDisp: "Tokyo Stock Exchange", quoteType: "EQUITY", region: "JP" },
        { symbol: "TMH", shortname: "Toyota ETF", exchange: "PCX", exchDisp: "NYSEArca", quoteType: "ETF" },
      ]));
    }
    if (d.includes("q=Nestle")) {
      return jsonRes(yahooSearch([{ symbol: "NESN.SW", shortname: "NESTLE N", longname: "Nestlé S.A.", exchange: "EBS", exchDisp: "Swiss", quoteType: "EQUITY", region: "CH" }]));
    }
    if (d.includes("q=Samsung")) {
      return jsonRes(yahooSearch([{ symbol: "005930.KS", shortname: "SamsungElec", longname: "Samsung Electronics Co., Ltd.", exchange: "KSC", exchDisp: "Korea", quoteType: "EQUITY", region: "KR" }]));
    }
    return jsonRes(yahooSearch([]));
  }

  if (u.includes("api.gleif.org")) {
    if (u.includes("fuzzycompletions") && d.includes("q=Apple Inc.")) {
      return jsonRes({ data: [{ attributes: { value: "Apple Inc." }, relationships: { "lei-records": { data: { id: APPLE_LEI } } } }] });
    }
    if (u.includes("fuzzycompletions") && d.includes("q=MICROSOFT CORP")) {
      return jsonRes({ data: [{ attributes: { value: "MICROSOFT CORPORATION" }, relationships: { "lei-records": { data: { id: MSFT_LEI } } } }] });
    }
    if (d.includes("filter[entity.legalName]=Nestlé S.A.") || (u.includes("fuzzycompletions") && d.includes("Nestlé S.A."))) {
      const ent = leiRecord(NESTLE_LEI, "NESTLÉ S.A.", "CH", { legalForm: { id: "MVII" }, category: "GENERAL", registeredAs: "CHE-105.909.036", headquartersAddress: { addressLines: ["AVENUE NESTLE 55"], city: "VEVEY", region: "CH-VD", country: "CH", postalCode: "1800" } });
      if (u.includes("filter[entity.legalName]")) return jsonRes({ data: [ent.data] });
      return jsonRes({ data: [{ attributes: { value: "NESTLÉ S.A." }, relationships: { "lei-records": { data: { id: NESTLE_LEI } } } }] });
    }
    if (u.includes("fuzzycompletions") || d.includes("filter[entity.legalName]") || d.includes("filter[fulltext]")) return jsonRes({ data: [] });
    if (u.includes(`/lei-records/${NESTLE_LEI}/direct-parent-relationship`)) return notFound();
    if (u.includes(`/lei-records/${NESTLE_LEI}/ultimate-parent-relationship`)) return notFound();
    if (u.includes(`/lei-records/${NESTLE_LEI}/direct-children`)) {
      return jsonRes({ meta: { pagination: { total: 1 } }, data: [leiRecord(NESTLE_CHILD_LEI, "Nestle Canada Inc.", "CA-ON").data] });
    }
    if (u.includes(`/lei-records/${NESTLE_LEI}`)) {
      return jsonRes({
        data: {
          id: NESTLE_LEI,
          type: "lei-records",
          attributes: {
            lei: NESTLE_LEI,
            entity: {
              legalName: { name: "NESTLÉ S.A." },
              transliteratedOtherNames: [{ name: "NESTLE S.A." }],
              jurisdiction: "CH",
              status: "ACTIVE",
              legalForm: { id: "MVII" },
              category: "GENERAL",
              registeredAs: "CHE-105.909.036",
              registeredAt: { id: "RA000550" },
              legalAddress: { addressLines: ["AVENUE NESTLE 55"], city: "VEVEY", region: "CH-VD", country: "CH", postalCode: "1800" },
              headquartersAddress: { addressLines: ["AVENUE NESTLE 55"], city: "VEVEY", region: "CH-VD", country: "CH", postalCode: "1800" },
            },
            registration: { status: "ISSUED", initialRegistrationDate: "2012-06-22T00:00:00Z", lastUpdateDate: "2026-11-01T00:00:00Z", nextRenewalDate: "2027-11-01T00:00:00Z", managingLou: "5493001KJTIIGC8Y1R12" },
          },
        },
      });
    }
    if (u.includes(`/lei-records/${APPLE_LEI}/direct-parent-relationship`)) return notFound();
    if (u.includes(`/lei-records/${APPLE_LEI}/ultimate-parent-relationship`)) return notFound();
    if (u.includes(`/lei-records/${APPLE_LEI}/direct-children`)) {
      return jsonRes({
        meta: { pagination: { total: 1 } },
        data: [leiRecord("CHILDLEI000000000001", "APPLE OPERATIONS INDIA PRIVATE LIMITED", "IN").data],
      });
    }
    if (u.includes(`/lei-records/${MSFT_LEI}/direct-parent-relationship`)) {
      return jsonRes({ data: { attributes: { relationship: { startNode: { id: MSFT_LEI }, endNode: { id: HOLDCO_LEI }, type: "IS_DIRECTLY_CONSOLIDATED_BY", status: "ACTIVE", periods: [{ startDate: "2020-01-01T00:00:00Z", type: "RELATIONSHIP_PERIOD" }] } } } });
    }
    if (u.includes(`/lei-records/${MSFT_LEI}/ultimate-parent-relationship`)) {
      return jsonRes({ data: { attributes: { relationship: { startNode: { id: MSFT_LEI }, endNode: { id: HOLDCO_LEI }, type: "IS_ULTIMATELY_CONSOLIDATED_BY", status: "ACTIVE", periods: [{ startDate: "2020-01-01T00:00:00Z", type: "RELATIONSHIP_PERIOD" }] } } } });
    }
    if (u.includes(`/lei-records/${MSFT_LEI}/direct-children`)) return jsonRes({ meta: { pagination: { total: 0 } }, data: [] });
    if (u.includes(`/lei-records/${HOLDCO_LEI}`)) return jsonRes(leiRecord(HOLDCO_LEI, "MICROSOFT HOLDINGS LLC", "US-WA"));
    if (u.includes(`/lei-records/${MSFT_LEI}`)) return jsonRes(leiRecord(MSFT_LEI, "MICROSOFT CORPORATION", "US-WA"));
    if (u.includes(`/lei-records/${APPLE_LEI}`)) return jsonRes(leiRecord(APPLE_LEI, "Apple Inc.", "US-CA"));
    return notFound();
  }
  throw new Error("unexpected fetch " + u);
};

const env = { ASSETS: { fetch: async () => new Response("asset") } };
async function call(path) {
  const res = await worker.fetch(new Request(`https://akverse.example${path}`), env);
  return { res, body: await res.json() };
}

/* ---------- static workspace wiring ---------- */

test("Company Universe workspace is wired to the live company API with honest status labels", () => {
  const src = readFileSync(new URL("../src/companyUniverse.ts", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../src/ui.ts", import.meta.url), "utf8");
  const content = readFileSync(new URL("../src/content.ts", import.meta.url), "utf8");
  assert.match(ui, /tariffIntelligenceMarkup\(\),\s*\n\s*companyUniverseSection\(\),\s*\n\s*ipoIntelligenceSection\(\),\s*\n\s*capitalUniverseSection\(\),\s*\n\s*aboutSection\(\),/);
  assert.match(ui, /mountCompanyUniverse\(sectionsHost\)/);
  assert.match(ui, /mountIpoIntelligence\(sectionsHost\)/);
  for (const view of ["search", "profile", "ownership", "compare"]) {
    assert.match(src, new RegExp(`/api/company\\?view=${view}`));
  }
  assert.match(src, /LIVE DATA/);
  assert.match(src, /SEC EDGAR · GLEIF · YAHOO/);
  assert.match(src, /\/api\/company\?view=profile&symbol=/);
  assert.match(src, /GLOBAL LISTING/);
  assert.match(src, /SEC EDGAR \+ GLOBAL/);
  assert.match(src, /NO SEC FILINGS FOR NON-SEC COMPANY/);
  assert.match(src, /REAL COMPANY RECORDS FROM PUBLIC SOURCES/);
  assert.match(src, /not published by GLEIF/);
  assert.doesNotMatch(content, /workspace is not live yet/);
  assert.match(content, /\{ id: "company-universe", label: "Company Universe", index: "08"/);
  assert.match(content, /\{ id: "ipo-intelligence", label: "IPO Intelligence", index: "09"/);
  assert.match(content, /\{ id: "about", label: "About", index: "11"/);
});

/* ---------- search ---------- */

test("company search returns SEC registrants by name or ticker and filters by exchange", async () => {
  const { res, body } = await call("/api/company?view=search&q=Apple");
  assert.equal(res.status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.total, 2);
  assert.equal(body.items[0].name, "Apple Inc.");
  assert.equal(body.items[0].ticker, "AAPL");
  assert.equal(body.items[0].exchange, "Nasdaq");
  assert.equal(body.items[0].cik, "0000320193");
  assert.equal(body.writes, 0);
  assert.ok(body.items.some((i) => i.name === "Apple Hospitality REIT, Inc." && i.exchange === "NYSE"));

  const ticker = await call("/api/company?view=search&q=AAPL");
  assert.equal(ticker.body.items[0].ticker, "AAPL");

  const nyse = await call("/api/company?view=search&q=Apple&exchange=NYSE");
  assert.deepEqual(nyse.body.items.map((i) => i.ticker), ["APLE"]);
  const all = await call("/api/company?view=search&q=Apple&exchange=All%20exchanges");
  assert.equal(all.body.total, 2, "the All exchanges option must not filter out every row");

  const missing = await call("/api/company?view=search&q=");
  assert.equal(missing.res.status, 400);
});

test("global search returns non-US listings from Yahoo Finance alongside SEC registrants", async () => {
  const { res, body } = await call("/api/company?view=search&q=Toyota");
  assert.equal(res.status, 200);
  assert.equal(body.status, "connected");
  const listing = body.items.find((i) => i.kind === "global" && i.ticker === "7203.T");
  assert.ok(listing, "Toyota's Tokyo listing is returned");
  assert.equal(listing.symbol, "7203.T");
  assert.match(listing.exchange, /Tokyo/);
  assert.equal(listing.cik, "");
  assert.ok(!body.items.some((i) => i.ticker === "TMH"), "ETFs are not included");
  assert.match(body.note, /Global rows open a profile/);

  const filtered = await call("/api/company?view=search&q=Toyota&exchange=NYSE");
  assert.equal(filtered.body.total, 0, "the exchange filter applies to SEC listings only");
  assert.match(filtered.body.note, /All exchanges/);

  const nestle = await call("/api/company?view=search&q=Nestle");
  assert.equal(nestle.body.items[0].ticker, "NESN.SW");
  assert.equal(nestle.body.items[0].kind, "global");
});

/* ---------- profile ---------- */

test("global profile shows Yahoo annual financials, price and GLEIF registry data without inventing missing fields", async () => {
  const { res, body } = await call("/api/company?view=profile&symbol=NESN.SW");
  assert.equal(res.status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.kind, "global");
  assert.equal(body.company.name, "Nestlé S.A.");
  assert.equal(body.company.ticker, "NESN.SW");
  assert.equal(body.company.lei, NESTLE_LEI);
  assert.equal(body.overview.legalName, "NESTLÉ S.A.");
  assert.equal(body.overview.jurisdiction, "CH");
  assert.equal(body.overview.legalForm, "MVII");
  assert.equal(body.overview.entityCategory, "GENERAL");
  assert.equal(body.overview.registrationStatus, "ISSUED");
  assert.equal(body.overview.registeredAs, "CHE-105.909.036");
  assert.equal(body.overview.headquarters.city, "VEVEY");
  assert.equal(body.quote.price, 84.67);
  assert.equal(body.quote.currency, "CHF");
  assert.equal(body.financials.available, true);
  assert.equal(body.financials.source, "Yahoo Finance annual fundamentals");
  assert.equal(body.financials.currency, "CHF");
  assert.equal(body.financials.revenue.value, 90000000000);
  assert.equal(body.financials.revenue.fy, 2025);
  assert.equal(body.financials.netIncome.value, 9033000000);
  assert.equal(body.financials.totalAssets.value, 127151000000);
  assert.equal(body.financials.shares.value, 2572220000);
  assert.equal(body.financials.grossProfit, null);
  assert.equal(body.financials.epsDiluted, null, "missing fields stay null, never estimated");
  assert.equal(body.filings.length, 0);
  assert.ok(body.derived.marketCap, "price x reported shares");
  assert.ok(Math.abs(body.derived.marketCap.value - 84.67 * 2572220000) < 1e5);
  assert.equal(body.derived.marketCap.currency, "CHF");
  assert.equal(body.derived.peRatio, null, "no reported EPS means no P/E");
  assert.equal(body.derived.dividendYield, null);
  assert.ok(body.notes.some((n) => /Yahoo Finance fundamentals/.test(n)));
  assert.ok(body.notes.some((n) => /not reported/.test(n)));
  assert.ok(body.notes.some((n) => /not an SEC EDGAR company record/.test(n)));
  assert.ok(body.sources.some((s) => /GLEIF legal entity record/.test(s.name)));
  assert.ok(body.sources.some((s) => /annual fundamentals/.test(s.name) && s.available === true));
  assert.equal(body.writes, 0);

  const toyota = await call("/api/company?view=profile&symbol=7203.T");
  assert.equal(toyota.body.status, "connected");
  assert.equal(toyota.body.company.ticker, "7203.T");
  assert.equal(toyota.body.quote.price, 3273);
  assert.equal(toyota.body.quote.currency, "JPY");
  assert.equal(toyota.body.overview.legalName, "Toyota Motor Corporation");
  assert.equal(toyota.body.company.lei, "", "no LEI is shown when GLEIF has no name match");
  assert.equal(toyota.body.financials.available, true);
  assert.equal(toyota.body.financials.currency, "JPY");
  assert.equal(toyota.body.financials.revenue.value, 50684952000000);
  assert.equal(toyota.body.financials.netIncome.value, 3848098000000);
  assert.equal(toyota.body.financials.revenue.fy, 2026);

  const bad = await call("/api/company?view=profile&symbol=BAD");
  assert.equal(bad.res.status, 200);
  assert.equal(bad.body.status, "not-found");

  const noFacts = await call("/api/company?view=profile&symbol=AAPL");
  assert.equal(noFacts.body.financials.available, false, "no annual figures means an honest unavailable block");
  assert.match(noFacts.body.financials.error, /no annual financial figures/i);
});

test("company profile returns real SEC filing data, financials and derived market values", async () => {
  const { res, body } = await call("/api/company?view=profile&cik=320193");
  assert.equal(res.status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.company.name, "Apple Inc.");
  assert.equal(body.company.ticker, "AAPL");
  assert.deepEqual(body.overview.exchanges, ["Nasdaq"]);
  assert.equal(body.overview.headquarters.city, "CUPERTINO");
  assert.equal(body.overview.sicDescription, "Electronic Computers");
  assert.equal(body.financials.currency, "USD");
  assert.equal(body.financials.revenue.value, 400000000000, "latest annual figure, not the quarterly row");
  assert.equal(body.financials.revenue.fy, 2026);
  assert.equal(body.financials.netIncome.value, 100000000000);
  assert.equal(body.financials.epsDiluted.value, 8);
  assert.equal(body.financials.dividendsPerShare.value, 1);
  assert.equal(body.financials.totalAssets.value, 350000000000);
  assert.equal(body.financials.shares.value, 1000);
  assert.equal(body.quote.price, 40);
  assert.equal(body.derived.marketCap.value, 40000, "price x latest reported shares");
  assert.equal(body.derived.peRatio.value, 5, "price / annual diluted EPS");
  assert.ok(Math.abs(body.derived.dividendYield.value - 2.5) < 1e-9, "annual dividend / price, in percent");
  assert.equal(body.filings.length, 3, "only common filing forms are listed");
  assert.equal(body.filings[0].form, "8-K");
  assert.ok(body.filings[0].url.startsWith("https://www.sec.gov/Archives/edgar/data/320193/"));
  assert.ok(body.notes.some((n) => /not published in these SEC data files/.test(n)));
  assert.equal(body.writes, 0);

  const ignored = await call("/api/company?view=profile&cik=320193");
  assert.equal(ignored.body.overview.cik, "0000320193");
});

test("company profile reports a missing registrant without inventing data", async () => {
  const { res, body } = await call("/api/company?view=profile&cik=999999999");
  assert.equal(res.status, 200);
  assert.equal(body.status, "not-found");
  assert.match(body.message, /No SEC registrant/);
  assert.equal(body.company, undefined);
});

/* ---------- ownership ---------- */

test("ownership uses GLEIF control relationships and never estimates percentages", async () => {
  const apple = await call("/api/company?view=ownership&cik=320193");
  assert.equal(apple.res.status, 200);
  assert.equal(apple.body.status, "connected");
  assert.equal(apple.body.entity.legalName, "Apple Inc.");
  assert.equal(apple.body.entity.lei, APPLE_LEI);
  assert.equal(apple.body.entity.jurisdiction, "US-CA");
  assert.match(apple.body.matchedBy, /GLEIF name match/);
  assert.equal(apple.body.parents.length, 0);
  assert.equal(apple.body.childrenTotal, 1);
  assert.equal(apple.body.children[0].name, "APPLE OPERATIONS INDIA PRIVATE LIMITED");
  assert.equal(apple.body.children[0].jurisdiction, "IN");
  assert.equal(apple.body.percentagesPublished, false);
  assert.match(apple.body.note, /does not publish exact ownership percentages/);
  assert.equal(apple.body.writes, 0);

  const msft = await call("/api/company?view=ownership&cik=789019");
  assert.equal(msft.body.status, "connected");
  assert.equal(msft.body.entity.lei, MSFT_LEI);
  assert.equal(msft.body.parents.length, 2, "ultimate and direct parent records are returned separately");
  assert.ok(msft.body.parents.every((p) => p.name === "MICROSOFT HOLDINGS LLC" && p.lei === HOLDCO_LEI));
  assert.equal(msft.body.parents[0].relation, "Ultimate parent");
  assert.equal(msft.body.parents[0].since, "2020-01-01");
  assert.equal(msft.body.childrenTotal, 0);

  const none = await call("/api/company?view=ownership&cik=2000001");
  assert.equal(none.body.status, "not-found");
  assert.equal(none.body.entity, null);
  assert.deepEqual(none.body.children, []);
  assert.match(none.body.message, /No GLEIF entity/);
});

test("global ownership matches GLEIF by listing name and reports not-found when unmatched", async () => {
  const nestle = await call("/api/company?view=ownership&symbol=NESN.SW");
  assert.equal(nestle.res.status, 200);
  assert.equal(nestle.body.status, "connected");
  assert.equal(nestle.body.kind, "global");
  assert.equal(nestle.body.entity.lei, NESTLE_LEI);
  assert.equal(nestle.body.company.name, "NESTLÉ S.A.");
  assert.match(nestle.body.matchedBy, /GLEIF name match/);
  assert.equal(nestle.body.parents.length, 0);
  assert.equal(nestle.body.childrenTotal, 1);
  assert.equal(nestle.body.children[0].name, "Nestle Canada Inc.");
  assert.equal(nestle.body.percentagesPublished, false);
  assert.equal(nestle.body.writes, 0);

  const toyota = await call("/api/company?view=ownership&symbol=7203.T");
  assert.equal(toyota.body.status, "not-found");
  assert.equal(toyota.body.entity, null);
  assert.match(toyota.body.message, /No GLEIF entity/);

  const badSymbol = await call("/api/company?view=profile&symbol=bad%20symbol");
  assert.equal(badSymbol.res.status, 400);
  const badLei = await call("/api/company?view=profile&lei=abc");
  assert.equal(badLei.res.status, 400);
});

/* ---------- compare ---------- */

test("comparison returns live columns for up to three CIKs and validates input", async () => {
  const { res, body } = await call("/api/company?view=compare&ciks=320193,789019");
  assert.equal(res.status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.columns.length, 2);
  const [apple, msft] = body.columns;
  assert.equal(apple.ticker, "AAPL");
  assert.equal(apple.financials.revenue.value, 400000000000);
  assert.equal(apple.derived.marketCap.value, 40000);
  assert.equal(msft.ticker, "MSFT");
  assert.equal(msft.financials.revenue.value, 200000000000);
  assert.equal(msft.derived.marketCap.value, 25000);
  assert.equal(msft.derived.dividendYield, null, "no dividend facts means no yield");
  assert.equal(body.writes, 0);

  const tooMany = await call("/api/company?view=compare&ciks=1,2,3,4");
  assert.equal(tooMany.res.status, 400);
  const duplicate = await call("/api/company?view=compare&ciks=320193,320193");
  assert.equal(duplicate.res.status, 400);
  const empty = await call("/api/company?view=compare&ciks=");
  assert.equal(empty.res.status, 400);
  const badCik = await call("/api/company?view=compare&ciks=abc");
  assert.equal(badCik.res.status, 400);
});

/* ---------- route validation ---------- */

test("company API validates routes, CIKs and methods without writing", async () => {
  const unknown = await call("/api/company?view=nope");
  assert.equal(unknown.res.status, 400);
  const badCik = await call("/api/company?view=profile&cik=abc");
  assert.equal(badCik.res.status, 400);
  const noCik = await call("/api/company?view=ownership");
  assert.equal(noCik.res.status, 400);
  const post = await worker.fetch(new Request("https://akverse.example/api/company?view=search&q=apple", { method: "POST" }), env);
  assert.equal(post.status, 405);
  const body = await post.json();
  assert.equal(body.status, "error");
});
