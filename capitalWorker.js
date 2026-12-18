/**
 * AKVERSE GLOBAL CAPITAL FLOW UNIVERSE — read-only API (see docs/CAPITAL_FLOW_UNIVERSE.md).
 *
 * Sources (official, keyless):
 *  - World Bank World Development Indicators via DBnomics (country-level FDI, portfolio equity, reserves, GDP)
 *  - IMF Portfolio Investment Positions by Counterpart Economy (PIP, formerly CPIS) — bilateral portfolio positions
 *  - IMF Direct Investment Positions by Counterpart Economy (DIP, formerly CDIS) — bilateral direct investment positions
 *  - UN Comtrade public preview — physical commodity trade (not financial flows)
 *
 * Every view is read-only (`writes: 0`). No D1 table is created or written.
 * Missing observations are reported as unavailable, never estimated or interpolated.
 */
import { VALID_ISO3, REGION_BY_ISO, NAME_BY_ISO } from "./capitalMeta.js";

const WDI = {
  fdiIn: { code: "BX.KLT.DINV.CD.WD", name: "Foreign direct investment, net inflows (BoP, current US$)", unit: "USD", category: "fdi" },
  fdiOut: { code: "BM.KLT.DINV.CD.WD", name: "Foreign direct investment, net outflows (BoP, current US$)", unit: "USD", category: "fdi" },
  eqIn: { code: "BX.PEF.TOTL.CD.WD", name: "Portfolio equity, net inflows (BoP, current US$)", unit: "USD", category: "equity" },
  eqOut: { code: "BM.PEF.TOTL.CD.WD", name: "Portfolio equity, net outflows (BoP, current US$)", unit: "USD", category: "equity" },
  reserves: { code: "FI.RES.TOTL.CD", name: "Total reserves (includes gold, current US$)", unit: "USD", category: "reserves" },
  reservesXGold: { code: "FI.RES.XGLD.CD", name: "Total reserves minus gold (current US$)", unit: "USD", category: "reserves" },
  gdp: { code: "NY.GDP.MKTP.CD", name: "GDP (current US$)", unit: "USD", category: "context" },
};
const WDI_KEYS = Object.keys(WDI);
const WDI_BY_CODE = Object.fromEntries(WDI_KEYS.map((k) => [WDI[k].code, k]));

const PIP_FLOW = "IMF.STA,PIP,5.0.0";
const DIP_FLOW = "IMF.STA,DIP,12.0.1";
const IMF_BASE = "https://api.imf.org/external/sdmx/2.1/data/";
const DB_NOMICS = "https://api.db.nomics.world/v22/series/WB/WDI";
const COMTRADE = "https://comtradeapi.un.org/public/v1/preview/C/A/HS";

const PIP_TOTAL = "P_F3_P_USD";
const PIP_EQUITY = "P_F51_P_USD";
const PIP_DEBT = "P_F3_L_P_USD";
const DIP_INWARD = "INWD_D_NETLA_FL_ALL";
const DIP_OUTWARD = "OTWD_D_NETAL_FL_ALL";

const SOURCES = [
  {
    name: "World Bank World Development Indicators (via DBnomics)",
    url: "https://data.worldbank.org/indicator",
    use: "Country-level FDI inflows and outflows, portfolio equity inflows and outflows, total reserves and GDP. Annual, USD.",
  },
  {
    name: "IMF Portfolio Investment Positions by Counterpart Economy (PIP, formerly CPIS)",
    url: "https://data.imf.org/en/datasets/IMF.STA:PIP",
    use: "Bilateral portfolio investment positions (equity and long-term debt securities) by holder and issuer economy. Annual, USD.",
  },
  {
    name: "IMF Direct Investment Positions by Counterpart Economy (DIP, formerly CDIS)",
    url: "https://data.imf.org/en/datasets/IMF.STA:DIP",
    use: "Bilateral direct investment positions (inward and outward) by counterpart economy. Annual, USD.",
  },
  {
    name: "UN Comtrade public preview",
    url: "https://comtradeplus.un.org/",
    use: "Physical commodity trade by reporter for selected HS codes. Not a financial flow.",
  },
  {
    name: "Natural Earth 1:50m + World Bank country metadata",
    url: "https://www.naturalearthdata.com/",
    use: "Country boundaries, regions and coordinates.",
  },
];

const METHODOLOGY = [
  "Country-level FDI and portfolio equity values are annual balance-of-payments flows reported by each economy to the World Bank (WDI). Positive values are net inflows or net outflows as labelled; a negative value means the reported net flow reversed direction.",
  "Bilateral portfolio and direct investment values are end-of-period positions (stocks) reported to the IMF, not transaction flows. A position from A to B means residents of A hold securities or direct investment in B.",
  "Inward portfolio holdings for a country are derived from the mirror aggregate: the sum of securities that reporting economies say they hold from that issuer. This is a reported aggregate estimate, not a single country's own liability statement.",
  "Reserve changes are changes in official reserve assets. They are not equivalent to cross-border capital transfers.",
  "Commodity figures are physical goods trade values from UN Comtrade. They are separate from financial commodity investment or commodity fund flows, which are not connected.",
  "No missing value is interpolated, estimated or filled from another year. Rankings use only economies with a reported value for the same year and indicator.",
];

const LIMITATIONS = [
  "Reporting is annual and published with a lag. These are latest reported statistics, not real-time data.",
  "IMF PIP and DIP coverage depends on voluntary reporting. Some economies do not report, and some report only to a regional aggregate.",
  "Bilateral positions are stocks. They cannot be read as the amount of capital that moved during the year.",
  "World Bank WDI does not publish a separate cross-border portfolio debt flow series in this build. Bond data here is the reported bilateral debt securities position from IMF PIP.",
  "Global equity fund flows by country (fund-manager estimates) are not connected. Equity figures are reported balance-of-payments flows and reported portfolio positions.",
  "Commodity financial investment and commodity fund flows are not connected. Only physical commodity trade is shown.",
  "India FPI: daily NSDL/CDSL FPI flow feeds were not reachable from the server in this build. India portfolio data uses IMF PIP positions and World Bank portfolio equity flows, labelled accordingly.",
];

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function csvObjects(text) {
  const rows = parseCsv(text);
  const head = rows[0] || [];
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 2) continue;
    const o = {};
    for (let j = 0; j < head.length; j++) o[head[j]] = r[j];
    out.push(o);
  }
  return out;
}

function num(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function iso3(v) {
  const s = String(v || "").trim().toUpperCase();
  return VALID_ISO3.has(s) ? s : "";
}

function yearParam(v, fallback) {
  const y = Number(v);
  if (Number.isInteger(y) && y >= 2000 && y <= 2026) return y;
  return fallback;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function sumValues(obj) {
  let s = 0;
  let any = false;
  for (const v of Object.values(obj || {})) {
    if (typeof v === "number" && Number.isFinite(v)) {
      s += v;
      any = true;
    }
  }
  return any ? s : null;
}

function latestAtOrBefore(series, maxYear) {
  if (!series) return null;
  let best = null;
  for (const [y, v] of Object.entries(series)) {
    const yy = Number(y);
    if (yy > maxYear || typeof v !== "number" || !Number.isFinite(v)) continue;
    if (!best || yy > best.year) best = { year: yy, value: v };
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* World Bank WDI via DBnomics                                         */
/* ------------------------------------------------------------------ */

async function wdiFetch(deps, codes, countries) {
  const dims = { indicator: codes };
  if (countries && countries.length) dims.country = countries;
  const out = {};
  let providerUpdated = "";
  let offset = 0;
  for (let page = 0; page < 5; page++) {
    const url = `${DB_NOMICS}?dimensions=${encodeURIComponent(JSON.stringify(dims))}&observations=1&limit=1000&offset=${offset}`;
    const text = await deps.fetchText(url, 45000, { accept: "application/json" });
    const payload = JSON.parse(text);
    const docs = payload && payload.series && Array.isArray(payload.series.docs) ? payload.series.docs : [];
    if (!docs.length) break;
    for (const d of docs) {
      const dim = d.dimensions || {};
      const key = WDI_BY_CODE[dim.indicator];
      const iso = iso3(dim.country);
      if (!key || !iso) continue;
      if (d.indexed_at && d.indexed_at > providerUpdated) providerUpdated = d.indexed_at;
      const periods = d.period || [];
      const values = d.value || [];
      if (!out[key]) out[key] = {};
      if (!out[key][iso]) out[key][iso] = {};
      for (let i = 0; i < periods.length; i++) {
        const y = Number(periods[i]);
        if (!Number.isInteger(y) || y < 2000 || y > 2026) continue;
        const v = num(values[i]);
        if (v === null) continue;
        out[key][iso][y] = v;
      }
    }
    if (docs.length < 1000) break;
    offset += 1000;
  }
  return { data: out, providerUpdated };
}

/** All-country overview. Each indicator is fetched in parallel so one slow series does not block the rest. */
async function wdiOverview(deps) {
  return deps.cachedJson("capital:wdi:overview:v2", 12 * 3600_000, false, async () => {
    const settled = await Promise.allSettled(WDI_KEYS.map((key) => wdiFetch(deps, [WDI[key].code])));
    const countries = {};
    let latestYear = 0;
    let providerUpdated = "";
    const failed = [];
    const yearsSet = new Set();
    settled.forEach((res, i) => {
      const key = WDI_KEYS[i];
      if (res.status !== "fulfilled") {
        failed.push(key);
        return;
      }
      if (res.value.providerUpdated && res.value.providerUpdated > providerUpdated) providerUpdated = res.value.providerUpdated;
      const byIso = res.value.data[key] || {};
      for (const [iso, series] of Object.entries(byIso)) {
        if (!countries[iso]) countries[iso] = {};
        const trimmed = {};
        for (const [y, v] of Object.entries(series)) {
          const yy = Number(y);
          if (yy < 2010) continue;
          trimmed[yy] = v;
          yearsSet.add(yy);
          if (key === "fdiIn" && yy > latestYear) latestYear = yy;
        }
        if (Object.keys(trimmed).length) countries[iso][key] = trimmed;
      }
    });
    if (!Object.keys(countries).length) throw new Error("World Bank WDI data unavailable from DBnomics");
    if (!latestYear) latestYear = Math.max(...[...yearsSet], 2024);
    // Default year: the year with the widest reported FDI coverage (not simply the newest year).
    const coverage = {};
    for (const iso of Object.keys(countries)) {
      const s = countries[iso].fdiIn || {};
      for (const y of Object.keys(s)) coverage[y] = (coverage[y] || 0) + 1;
    }
    let defaultYear = latestYear;
    let bestCount = 0;
    for (const [y, count] of Object.entries(coverage)) {
      const yy = Number(y);
      if (yy >= 2010 && count > bestCount) bestCount = count;
    }
    // Latest year that keeps at least 80% of the widest reported coverage.
    for (const [y, count] of Object.entries(coverage)) {
      const yy = Number(y);
      if (yy >= 2010 && count >= bestCount * 0.8 && yy > defaultYear) defaultYear = yy;
    }
    return {
      status: failed.length === WDI_KEYS.length ? "unavailable" : "connected",
      fetchedAt: new Date().toISOString(),
      providerUpdated,
      latestYear,
      defaultYear,
      years: [...yearsSet].filter((y) => y >= 2010 && y <= latestYear).sort((a, b) => a - b),
      indicators: WDI,
      countries,
      partial: failed.length ? true : undefined,
      failedIndicators: failed.length ? failed : undefined,
    };
  });
}

/** Single-country WDI series (small and fast). */
async function wdiCountry(deps, iso) {
  return deps.cachedJson(`capital:wdi:country:${iso}:v1`, 12 * 3600_000, false, async () => {
    const codes = WDI_KEYS.map((k) => WDI[k].code);
    const { data } = await wdiFetch(deps, codes, [iso]);
    const series = {};
    for (const key of WDI_KEYS) {
      const s = data[key] && data[key][iso];
      if (s) series[key] = s;
    }
    return { series };
  });
}

/* ------------------------------------------------------------------ */
/* IMF SDMX CSV                                                        */
/* ------------------------------------------------------------------ */

async function imfRows(deps, flow, key, start, end) {
  const url = `${IMF_BASE}${flow}/${key}?startPeriod=${start}&endPeriod=${end}`;
  const text = await deps.fetchText(url, 30000, { accept: "text/csv" });
  if (!text || text.trim().startsWith("<")) throw new Error("IMF returned a non-CSV response");
  return csvObjects(text);
}

function pipPartners(rows, reporterIso, mode, maxYear) {
  // mode "outward": reporter holds counterpart securities (COUNTRY=reporter, COUNTERPART=partner)
  // mode "inward": counterpart holds reporter securities (COUNTRY=partner, COUNTERPART=reporter)
  const byYear = new Map();
  for (const r of rows) {
    const c = iso3(r.COUNTRY);
    const cp = iso3(r.COUNTERPART_COUNTRY);
    const v = num(r.OBS_VALUE);
    const y = Number(r.TIME_PERIOD);
    if (!c || !cp || c === cp || v === null || !(v > 0) || !Number.isInteger(y)) continue;
    const partner = mode === "outward" ? (c === reporterIso ? cp : "") : (cp === reporterIso ? c : "");
    if (!partner) continue;
    if (!byYear.has(y)) byYear.set(y, new Map());
    const m = byYear.get(y);
    m.set(partner, (m.get(partner) || 0) + v);
  }
  let period = 0;
  for (const y of byYear.keys()) if (y <= maxYear && y > period) period = y;
  if (!period) return { status: "unavailable", period: null, total: null, partners: [] };
  const list = [...byYear.get(period).entries()]
    .map(([iso, value]) => ({ iso, name: NAME_BY_ISO[iso] || iso, value: Math.round(value) }))
    .sort((a, b) => b.value - a.value);
  return {
    status: "connected",
    period,
    total: list.reduce((s, p) => s + p.value, 0),
    partners: list.slice(0, 15),
    partnerCount: list.length,
  };
}

function dipPartners(rows, reporterIso, mode, maxYear) {
  // mode "inward": counterpart invests in reporter (COUNTRY=reporter, COUNTERPART=investor)
  // mode "outward": reporter invests in counterpart (COUNTRY=reporter, COUNTERPART=destination)
  const byYear = new Map();
  for (const r of rows) {
    const c = iso3(r.COUNTRY);
    const cp = iso3(r.COUNTERPART_COUNTRY);
    const v = num(r.OBS_VALUE);
    const y = Number(r.TIME_PERIOD);
    if (c !== reporterIso || !cp || c === cp || v === null || !(v > 0) || !Number.isInteger(y)) continue;
    if (!byYear.has(y)) byYear.set(y, new Map());
    const m = byYear.get(y);
    m.set(cp, (m.get(cp) || 0) + v);
  }
  let period = 0;
  for (const y of byYear.keys()) if (y <= maxYear && y > period) period = y;
  if (!period) return { status: "unavailable", period: null, total: null, partners: [] };
  const list = [...byYear.get(period).entries()]
    .map(([iso, value]) => ({ iso, name: NAME_BY_ISO[iso] || iso, value: Math.round(value) }))
    .sort((a, b) => b.value - a.value);
  return {
    status: "connected",
    period,
    total: list.reduce((s, p) => s + p.value, 0),
    partners: list.slice(0, 15),
    partnerCount: list.length,
  };
}

function pipPairSeries(rows, reporterIso, counterpartIso) {
  const out = {};
  for (const r of rows) {
    if (iso3(r.COUNTRY) !== reporterIso || iso3(r.COUNTERPART_COUNTRY) !== counterpartIso) continue;
    const v = num(r.OBS_VALUE);
    const y = Number(r.TIME_PERIOD);
    if (v === null || !Number.isInteger(y)) continue;
    out[y] = Math.round(v);
  }
  return out;
}

function dipPairSeries(rows, reporterIso, counterpartIso) {
  const out = {};
  for (const r of rows) {
    if (iso3(r.COUNTRY) !== reporterIso || iso3(r.COUNTERPART_COUNTRY) !== counterpartIso) continue;
    const v = num(r.OBS_VALUE);
    const y = Number(r.TIME_PERIOD);
    if (v === null || !Number.isInteger(y)) continue;
    out[y] = Math.round(v);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* views                                                               */
/* ------------------------------------------------------------------ */

async function overviewView(deps, yearRaw, force) {
  const wdi = await wdiOverview(deps);
  const year = yearParam(yearRaw, wdi.defaultYear || wdi.latestYear);
  return {
    status: "connected",
    fetchedAt: new Date().toISOString(),
    providerUpdated: wdi.providerUpdated,
    year,
    latestYear: wdi.latestYear,
    defaultYear: wdi.defaultYear || year,
    years: wdi.years,
    indicators: wdi.indicators,
    countries: wdi.countries,
    sources: SOURCES,
    methodology: METHODOLOGY,
    limitations: LIMITATIONS,
    writes: 0,
  };
}

async function countryView(deps, isoRaw, yearRaw, force) {
  const iso = iso3(isoRaw);
  if (!iso) return { status: "error", message: "iso must be a supported 3-letter country code" };
  const wdi = await wdiCountry(deps, iso);
  const series = wdi.series || {};
  let latestYear = 0;
  for (const key of WDI_KEYS) {
    const s = series[key];
    if (!s) continue;
    for (const y of Object.keys(s)) if (Number(y) > latestYear) latestYear = Number(y);
  }
  const year = yearParam(yearRaw, latestYear || 2024);
  // Fetch only the selected year for bilateral positions: keeps the response small and avoids Worker memory limits.
  const start = year;
  const latest = {};
  for (const key of WDI_KEYS) latest[key] = latestAtOrBefore(series[key], year);

  const tasks = {
    pipOutTotal: () => imfRows(deps, PIP_FLOW, `${iso}.A.${PIP_TOTAL}.S1.S1..A`, start, year),
    pipOutEquity: () => imfRows(deps, PIP_FLOW, `${iso}.A.${PIP_EQUITY}.S1.S1..A`, year, year),
    pipOutDebt: () => imfRows(deps, PIP_FLOW, `${iso}.A.${PIP_DEBT}.S1.S1..A`, year, year),
    pipInTotal: () => imfRows(deps, PIP_FLOW, `.A.${PIP_TOTAL}.S1.S1.${iso}.A`, year, year),
    pipInEquity: () => imfRows(deps, PIP_FLOW, `.A.${PIP_EQUITY}.S1.S1.${iso}.A`, year, year),
    pipInDebt: () => imfRows(deps, PIP_FLOW, `.A.${PIP_DEBT}.S1.S1.${iso}.A`, year, year),
    dipIn: () => imfRows(deps, DIP_FLOW, `${iso}..${DIP_INWARD}..A`, start, year),
    dipOut: () => imfRows(deps, DIP_FLOW, `${iso}..${DIP_OUTWARD}..A`, start, year),
  };
  const keys = Object.keys(tasks);
  const settled = await Promise.allSettled(keys.map((k) => tasks[k]()));
  const res = {};
  const errors = {};
  keys.forEach((k, i) => {
    if (settled[i].status === "fulfilled") res[k] = settled[i].value;
    else errors[k] = String((settled[i].reason && settled[i].reason.message) || settled[i].reason);
  });

  const portfolioOutward = {
    total: res.pipOutTotal ? pipPartners(res.pipOutTotal, iso, "outward", year) : { status: "unavailable", period: null, total: null, partners: [] },
    equity: res.pipOutEquity ? pipPartners(res.pipOutEquity, iso, "outward", year) : { status: "unavailable", period: null, total: null, partners: [] },
    debt: res.pipOutDebt ? pipPartners(res.pipOutDebt, iso, "outward", year) : { status: "unavailable", period: null, total: null, partners: [] },
  };
  const portfolioInward = {
    total: res.pipInTotal ? pipPartners(res.pipInTotal, iso, "inward", year) : { status: "unavailable", period: null, total: null, partners: [] },
    equity: res.pipInEquity ? pipPartners(res.pipInEquity, iso, "inward", year) : { status: "unavailable", period: null, total: null, partners: [] },
    debt: res.pipInDebt ? pipPartners(res.pipInDebt, iso, "inward", year) : { status: "unavailable", period: null, total: null, partners: [] },
  };
  const directInward = res.dipIn ? dipPartners(res.dipIn, iso, "inward", year) : { status: "unavailable", period: null, total: null, partners: [] };
  const directOutward = res.dipOut ? dipPartners(res.dipOut, iso, "outward", year) : { status: "unavailable", period: null, total: null, partners: [] };

  return {
    status: "connected",
    fetchedAt: new Date().toISOString(),
    iso,
    name: NAME_BY_ISO[iso] || iso,
    region: REGION_BY_ISO[iso] || "",
    year,
    latestYear: latestYear || year,
    series,
    latest,
    portfolio: { outward: portfolioOutward, inward: portfolioInward },
    direct: { inward: directInward, outward: directOutward },
    errors: Object.keys(errors).length ? errors : undefined,
    sources: SOURCES,
    methodology: METHODOLOGY,
    limitations: LIMITATIONS,
    writes: 0,
  };
}

async function bilateralView(deps, aRaw, bRaw, yearRaw, force) {
  const a = iso3(aRaw);
  const b = iso3(bRaw);
  if (!a || !b) return { status: "error", message: "a and b must be supported 3-letter country codes" };
  if (a === b) return { status: "error", message: "Choose two different countries" };
  const year = yearParam(yearRaw, 2024);
  const start = Math.max(2013, year - 5);

  const tasks = {
    pipAB: () => imfRows(deps, PIP_FLOW, `${a}.A.${PIP_TOTAL}.S1.S1.${b}.A`, start, year),
    pipBA: () => imfRows(deps, PIP_FLOW, `${b}.A.${PIP_TOTAL}.S1.S1.${a}.A`, start, year),
    pipABEq: () => imfRows(deps, PIP_FLOW, `${a}.A.${PIP_EQUITY}.S1.S1.${b}.A`, year, year),
    pipABDebt: () => imfRows(deps, PIP_FLOW, `${a}.A.${PIP_DEBT}.S1.S1.${b}.A`, year, year),
    pipBAEq: () => imfRows(deps, PIP_FLOW, `${b}.A.${PIP_EQUITY}.S1.S1.${a}.A`, year, year),
    pipBADebt: () => imfRows(deps, PIP_FLOW, `${b}.A.${PIP_DEBT}.S1.S1.${a}.A`, year, year),
    dipAIn: () => imfRows(deps, DIP_FLOW, `${a}..${DIP_INWARD}.${b}.A`, start, year),
    dipAOut: () => imfRows(deps, DIP_FLOW, `${a}..${DIP_OUTWARD}.${b}.A`, start, year),
    dipBIn: () => imfRows(deps, DIP_FLOW, `${b}..${DIP_INWARD}.${a}.A`, start, year),
    dipBOut: () => imfRows(deps, DIP_FLOW, `${b}..${DIP_OUTWARD}.${a}.A`, start, year),
  };
  const keys = Object.keys(tasks);
  const settled = await Promise.allSettled(keys.map((k) => tasks[k]()));
  const res = {};
  const errors = {};
  keys.forEach((k, i) => {
    if (settled[i].status === "fulfilled") res[k] = settled[i].value;
    else errors[k] = String((settled[i].reason && settled[i].reason.message) || settled[i].reason);
  });

  const series = {
    portfolioAToB: res.pipAB ? pipPairSeries(res.pipAB, a, b) : {},
    portfolioBToA: res.pipBA ? pipPairSeries(res.pipBA, b, a) : {},
    directAInFromB: res.dipAIn ? dipPairSeries(res.dipAIn, a, b) : {},
    directAOutToB: res.dipAOut ? dipPairSeries(res.dipAOut, a, b) : {},
    directBInFromA: res.dipBIn ? dipPairSeries(res.dipBIn, b, a) : {},
    directBOutToA: res.dipBOut ? dipPairSeries(res.dipBOut, b, a) : {},
  };
  const latestOf = (s) => latestAtOrBefore(s, year);
  const latest = {
    portfolioAToB: latestOf(series.portfolioAToB),
    portfolioBToA: latestOf(series.portfolioBToA),
    directAInFromB: latestOf(series.directAInFromB),
    directAOutToB: latestOf(series.directAOutToB),
    directBInFromA: latestOf(series.directBInFromA),
    directBOutToA: latestOf(series.directBOutToA),
  };
  const one = (rows, reporter, counterpart) => {
    if (!rows) return null;
    const s = pipPairSeries(rows, reporter, counterpart);
    const l = latestAtOrBefore(s, year);
    return l ? l.value : null;
  };
  const equityAToB = one(res.pipABEq, a, b);
  const debtAToB = one(res.pipABDebt, a, b);
  const equityBToA = one(res.pipBAEq, b, a);
  const debtBToA = one(res.pipBADebt, b, a);

  const flows = [
    {
      key: "portfolio_a_to_b",
      label: `${NAME_BY_ISO[a] || a} holdings of ${NAME_BY_ISO[b] || b} portfolio securities`,
      from: a,
      to: b,
      assetClass: "Portfolio investment (equity + debt securities)",
      value: latest.portfolioAToB ? latest.portfolioAToB.value : null,
      period: latest.portfolioAToB ? latest.portfolioAToB.year : null,
      basis: "Reported position (stock), not a transaction flow",
      source: "IMF PIP",
    },
    {
      key: "portfolio_b_to_a",
      label: `${NAME_BY_ISO[b] || b} holdings of ${NAME_BY_ISO[a] || a} portfolio securities`,
      from: b,
      to: a,
      assetClass: "Portfolio investment (equity + debt securities)",
      value: latest.portfolioBToA ? latest.portfolioBToA.value : null,
      period: latest.portfolioBToA ? latest.portfolioBToA.year : null,
      basis: "Reported position (stock), not a transaction flow",
      source: "IMF PIP",
    },
    {
      key: "direct_a_from_b",
      label: `${NAME_BY_ISO[b] || b} direct investment in ${NAME_BY_ISO[a] || a}`,
      from: b,
      to: a,
      assetClass: "Direct investment",
      value: latest.directAInFromB ? latest.directAInFromB.value : null,
      period: latest.directAInFromB ? latest.directAInFromB.year : null,
      basis: "Reported position (stock), not a transaction flow",
      source: "IMF DIP",
    },
    {
      key: "direct_a_to_b",
      label: `${NAME_BY_ISO[a] || a} direct investment in ${NAME_BY_ISO[b] || b}`,
      from: a,
      to: b,
      assetClass: "Direct investment",
      value: latest.directAOutToB ? latest.directAOutToB.value : null,
      period: latest.directAOutToB ? latest.directAOutToB.year : null,
      basis: "Reported position (stock), not a transaction flow",
      source: "IMF DIP",
    },
  ];

  const netPortfolio = latest.portfolioAToB && latest.portfolioBToA ? latest.portfolioAToB.value - latest.portfolioBToA.value : null;
  const netDirect = latest.directAOutToB && latest.directBOutToA ? latest.directAOutToB.value - latest.directBOutToA.value : null;

  return {
    status: "connected",
    fetchedAt: new Date().toISOString(),
    year,
    a: { iso: a, name: NAME_BY_ISO[a] || a, region: REGION_BY_ISO[a] || "" },
    b: { iso: b, name: NAME_BY_ISO[b] || b, region: REGION_BY_ISO[b] || "" },
    flows,
    breakdown: {
      portfolioAToB: { equity: equityAToB, debt: debtAToB },
      portfolioBToA: { equity: equityBToA, debt: debtBToA },
    },
    series,
    latest,
    net: {
      portfolio: netPortfolio,
      direct: netDirect,
      note: "Net position is the difference between two reported positions. It is not a net capital flow.",
    },
    errors: Object.keys(errors).length ? errors : undefined,
    sources: SOURCES,
    methodology: METHODOLOGY,
    limitations: LIMITATIONS,
    writes: 0,
  };
}

const COMMODITY_GROUPS = [
  { id: "gold", label: "Gold", hs: "7108", note: "Gold, unwrought or semi-manufactured (HS 7108)." },
  { id: "oil", label: "Crude oil", hs: "2709", note: "Petroleum oils, crude (HS 2709)." },
  { id: "gas", label: "Natural gas", hs: "2711", note: "Petroleum gases and other gaseous hydrocarbons, incl. LNG (HS 2711)." },
  { id: "metals", label: "Industrial metals", hs: "72", note: "Iron and steel (HS chapter 72). A representative industrial metals chapter." },
  { id: "agri", label: "Agricultural commodities", hs: "10", note: "Cereals (HS chapter 10). A representative agricultural chapter." },
];

async function comtradeReporter(deps, iso) {
  return deps.cachedJson("capital:comtrade:reporters:v1", 12 * 3600_000, false, async () => {
    const text = await deps.fetchText("https://comtradeapi.un.org/files/v1/app/reference/Reporters.json", 20000, { accept: "application/json" });
    const list = JSON.parse(text);
    const map = {};
    for (const r of Array.isArray(list) ? list : []) {
      if (!r || r.isGroup || !r.reporterCodeIsoAlpha3 || r.entryExpiredDate) continue;
      const code = iso3(r.reporterCodeIsoAlpha3);
      if (code) map[code] = { code: Number(r.reporterCode), name: r.text || r.reporterDesc || code };
    }
    return map;
  });
}

async function commoditiesView(deps, isoRaw, yearRaw, force) {
  const iso = iso3(isoRaw);
  if (!iso) return { status: "error", message: "iso must be a supported 3-letter country code" };
  const year = yearParam(yearRaw, 2023);
  const reporters = await comtradeReporter(deps, iso);
  const reporter = reporters[iso];
  if (!reporter) {
    return {
      status: "connected",
      fetchedAt: new Date().toISOString(),
      iso,
      name: NAME_BY_ISO[iso] || iso,
      year,
      reporter: null,
      groups: COMMODITY_GROUPS.map((g) => ({ ...g, status: "unavailable", message: "No UN Comtrade reporter code for this economy." })),
      note: "Physical commodity trade only. Financial commodity investment and commodity fund flows are not connected.",
      sources: SOURCES,
      writes: 0,
    };
  }
  const groups = [];
  for (const g of COMMODITY_GROUPS) {
    try {
      const url = `${COMTRADE}?reporterCode=${reporter.code}&period=${year}&partnerCode=0&flowCode=X,M&cmdCode=${g.hs}`;
      const text = await deps.fetchText(url, 20000, { accept: "application/json" });
      const payload = JSON.parse(text);
      const rows = Array.isArray(payload && payload.data) ? payload.data : [];
      let exports = null;
      let imports = null;
      for (const r of rows) {
        const v = num(r.primaryValue);
        if (v === null) continue;
        if (r.flowCode === "X") exports = v;
        if (r.flowCode === "M") imports = v;
      }
      groups.push({
        ...g,
        status: exports === null && imports === null ? "unavailable" : "connected",
        exports,
        imports,
        balance: exports !== null && imports !== null ? exports - imports : null,
        period: year,
        currency: "USD",
        source: "UN Comtrade public preview",
        sourceUrl: `https://comtradeplus.un.org/TradeFlow?Frequency=A&Flows=X,M&CommodityCodes=${g.hs}&Partners=0&Reporters=${reporter.code}&Periods=${year}&AggregateOn=World`,
      });
    } catch (err) {
      groups.push({ ...g, status: "unavailable", message: String((err && err.message) || err) });
    }
    await new Promise((r) => setTimeout(r, 1100));
  }
  return {
    status: "connected",
    fetchedAt: new Date().toISOString(),
    iso,
    name: NAME_BY_ISO[iso] || iso,
    year,
    reporter,
    groups,
    note: "Physical commodity trade only (UN Comtrade). It is not a financial investment flow. Commodity fund flows are not connected.",
    sources: SOURCES,
    limitations: LIMITATIONS,
    writes: 0,
  };
}

async function insightsView(deps, yearRaw, force) {
  const wdi = await wdiOverview(deps);
  const year = yearParam(yearRaw, wdi.defaultYear || wdi.latestYear);
  const prev = year - 1;
  const val = (iso, key, y) => {
    const s = wdi.countries[iso] && wdi.countries[iso][key];
    return s && typeof s[y] === "number" ? s[y] : null;
  };
  const all = Object.keys(wdi.countries);
  const insights = [];

  // 1. Largest FDI inflow recipients
  const fdiIn = all
    .map((iso) => ({ iso, value: val(iso, "fdiIn", year) }))
    .filter((x) => x.value !== null)
    .sort((a, b) => b.value - a.value);
  if (fdiIn.length) {
    const top = fdiIn.slice(0, 5);
    insights.push({
      id: "fdi-top-recipients",
      kind: "ranking",
      title: "Largest reported FDI inflow recipients",
      whatChanged: `${NAME_BY_ISO[top[0].iso] || top[0].iso} reported the largest FDI net inflow in ${year}.`,
      magnitude: top.map((x) => ({ iso: x.iso, name: NAME_BY_ISO[x.iso] || x.iso, value: x.value })),
      period: year,
      comparisonPeriod: null,
      countries: top.map((x) => x.iso),
      region: null,
      assetClass: "Foreign direct investment",
      source: "World Bank WDI (BX.KLT.DINV.CD.WD) via DBnomics",
      confidence: "Reported annual statistics. Descriptive ranking only.",
      limitations: "Only economies with a reported value for the same year are ranked. Reporting lags differ by economy.",
    });
  }

  // 2. Largest YoY FDI inflow increase / decrease
  const changes = all
    .map((iso) => {
      const cur = val(iso, "fdiIn", year);
      const old = val(iso, "fdiIn", prev);
      if (cur === null || old === null || Math.abs(old) < 1e8) return null;
      return { iso, cur, old, diff: cur - old, pct: old !== 0 ? ((cur - old) / Math.abs(old)) * 100 : null };
    })
    .filter(Boolean)
    .sort((a, b) => b.diff - a.diff);
  if (changes.length) {
    const up = changes.slice(0, 3);
    const down = changes.slice(-3).reverse();
    insights.push({
      id: "fdi-yoy-up",
      kind: "change",
      title: "Largest reported increase in FDI net inflows",
      whatChanged: `${NAME_BY_ISO[up[0].iso] || up[0].iso} reported the largest year-on-year increase in FDI net inflows between ${prev} and ${year}.`,
      magnitude: up.map((x) => ({ iso: x.iso, name: NAME_BY_ISO[x.iso] || x.iso, change: x.diff, pct: x.pct === null ? null : round2(x.pct), from: x.old, to: x.cur })),
      period: year,
      comparisonPeriod: prev,
      countries: up.map((x) => x.iso),
      region: null,
      assetClass: "Foreign direct investment",
      source: "World Bank WDI (BX.KLT.DINV.CD.WD) via DBnomics",
      confidence: "Reported annual statistics. The change is arithmetic; no cause is inferred.",
      limitations: "Requires a reported value in both years and a prior-year absolute value of at least USD 100 million. Base effects can make percentage changes large.",
    });
    insights.push({
      id: "fdi-yoy-down",
      kind: "change",
      title: "Largest reported decrease in FDI net inflows",
      whatChanged: `${NAME_BY_ISO[down[0].iso] || down[0].iso} reported the largest year-on-year decrease in FDI net inflows between ${prev} and ${year}.`,
      magnitude: down.map((x) => ({ iso: x.iso, name: NAME_BY_ISO[x.iso] || x.iso, change: x.diff, pct: x.pct === null ? null : round2(x.pct), from: x.old, to: x.cur })),
      period: year,
      comparisonPeriod: prev,
      countries: down.map((x) => x.iso),
      region: null,
      assetClass: "Foreign direct investment",
      source: "World Bank WDI (BX.KLT.DINV.CD.WD) via DBnomics",
      confidence: "Reported annual statistics. The change is arithmetic; no cause is inferred.",
      limitations: "Requires a reported value in both years and a prior-year absolute value of at least USD 100 million.",
    });
  }

  // 3. Portfolio equity net flows
  const eqNet = all
    .map((iso) => {
      const i = val(iso, "eqIn", year);
      const o = val(iso, "eqOut", year);
      if (i === null || o === null) return null;
      return { iso, net: i - o, inflow: i, outflow: o };
    })
    .filter(Boolean)
    .sort((a, b) => b.net - a.net);
  if (eqNet.length) {
    const top = eqNet.slice(0, 3);
    const bottom = eqNet.slice(-3).reverse();
    insights.push({
      id: "portfolio-equity-net",
      kind: "change",
      title: "Portfolio equity: largest reported net inflows and net outflows",
      whatChanged: `In ${year}, ${NAME_BY_ISO[top[0].iso] || top[0].iso} reported the largest positive net portfolio equity flow; ${NAME_BY_ISO[bottom[0].iso] || bottom[0].iso} reported the largest negative net flow.`,
      magnitude: {
        positive: top.map((x) => ({ iso: x.iso, name: NAME_BY_ISO[x.iso] || x.iso, net: x.net, inflow: x.inflow, outflow: x.outflow })),
        negative: bottom.map((x) => ({ iso: x.iso, name: NAME_BY_ISO[x.iso] || x.iso, net: x.net, inflow: x.inflow, outflow: x.outflow })),
      },
      period: year,
      comparisonPeriod: null,
      countries: [...top.map((x) => x.iso), ...bottom.map((x) => x.iso)],
      region: null,
      assetClass: "Portfolio equity",
      source: "World Bank WDI (BX.PEF.TOTL.CD.WD, BM.PEF.TOTL.CD.WD) via DBnomics",
      confidence: "Reported annual statistics. Net is inflows minus outflows where both are reported.",
      limitations: "Only economies reporting both inflows and outflows for the same year are included.",
    });
  }

  // 4. Regional FDI inflow totals
  const regionTotals = {};
  for (const iso of all) {
    const v = val(iso, "fdiIn", year);
    if (v === null) continue;
    const r = REGION_BY_ISO[iso] || "Other";
    if (!regionTotals[r]) regionTotals[r] = { region: r, value: 0, countries: 0 };
    regionTotals[r].value += v;
    regionTotals[r].countries += 1;
  }
  const regions = Object.values(regionTotals).sort((a, b) => b.value - a.value);
  if (regions.length) {
    insights.push({
      id: "regional-fdi",
      kind: "region",
      title: "Regional distribution of reported FDI net inflows",
      whatChanged: `${regions[0].region} accounts for the largest sum of reported FDI net inflows in ${year}.`,
      magnitude: regions.map((r) => ({ region: r.region, value: Math.round(r.value), countries: r.countries })),
      period: year,
      comparisonPeriod: null,
      countries: [],
      region: regions[0].region,
      assetClass: "Foreign direct investment",
      source: "World Bank WDI (BX.KLT.DINV.CD.WD) via DBnomics",
      confidence: "Sum of reported country values grouped by World Bank region. Descriptive only.",
      limitations: "Regional sums depend on which economies reported. They are not a world total and exclude unreported economies.",
    });
  }

  // 5. Reserves change
  const reserveChanges = all
    .map((iso) => {
      const cur = val(iso, "reserves", year);
      const old = val(iso, "reserves", prev);
      if (cur === null || old === null) return null;
      return { iso, cur, old, diff: cur - old };
    })
    .filter(Boolean)
    .sort((a, b) => b.diff - a.diff);
  if (reserveChanges.length) {
    const top = reserveChanges.slice(0, 3);
    insights.push({
      id: "reserves-change",
      kind: "change",
      title: "Largest reported increase in total reserves",
      whatChanged: `${NAME_BY_ISO[top[0].iso] || top[0].iso} reported the largest increase in total reserves between ${prev} and ${year}.`,
      magnitude: top.map((x) => ({ iso: x.iso, name: NAME_BY_ISO[x.iso] || x.iso, change: x.diff, from: x.old, to: x.cur })),
      period: year,
      comparisonPeriod: prev,
      countries: top.map((x) => x.iso),
      region: null,
      assetClass: "Foreign exchange reserves",
      source: "World Bank WDI (FI.RES.TOTL.CD) via DBnomics",
      confidence: "Reported annual statistics. Reserve changes are not capital transfers.",
      limitations: "Valuation changes (exchange rates and gold prices) affect reserve stocks. A reserve change is not equivalent to a cross-border capital flow.",
    });
  }

  return {
    status: "connected",
    fetchedAt: new Date().toISOString(),
    year,
    comparisonPeriod: prev,
    insights,
    sources: SOURCES,
    methodology: METHODOLOGY,
    limitations: LIMITATIONS,
    writes: 0,
  };
}

/* ------------------------------------------------------------------ */
/* AI research assistant (retrieval-based, no generative model)        */
/* ------------------------------------------------------------------ */

function findCountriesInQuestion(q) {
  const text = String(q || "").toLowerCase();
  const found = [];
  for (const [iso, name] of Object.entries(NAME_BY_ISO)) {
    const n = String(name || "").toLowerCase();
    if (n.length < 4) continue;
    if (text.includes(n) && !found.includes(iso)) found.push(iso);
  }
  // common short names
  const aliases = { USA: ["united states", "us ", "u.s.", "america"], GBR: ["britain", "uk "], IND: ["india"], CHN: ["china"], JPN: ["japan"], DEU: ["germany"], SGP: ["singapore"], ARE: ["uae", "emirates"], KOR: ["south korea"], SAU: ["saudi"] };
  for (const [iso, list] of Object.entries(aliases)) {
    if (found.includes(iso)) continue;
    if (list.some((a) => text.includes(a))) found.push(iso);
  }
  return found;
}

function fmtUsd(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "unavailable";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)} trillion`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)} billion`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)} million`;
  return `${sign}$${abs.toFixed(0)}`;
}

async function aiView(deps, qRaw, isoRaw, yearRaw, force) {
  const q = String(qRaw || "").trim();
  if (!q) return { status: "error", message: "q is required" };
  const wdi = await wdiOverview(deps);
  const year = yearParam(yearRaw, wdi.defaultYear || wdi.latestYear);
  const prev = year - 1;
  const text = q.toLowerCase();
  const mentioned = findCountriesInQuestion(q);
  const focusIso = iso3(isoRaw) || mentioned[0] || "";
  const val = (iso, key, y) => {
    const s = wdi.countries[iso] && wdi.countries[iso][key];
    return s && typeof s[y] === "number" ? s[y] : null;
  };
  const latest = (iso, key) => latestAtOrBefore(wdi.countries[iso] && wdi.countries[iso][key], year);
  const facts = [];
  const calculations = [];
  const missing = [];
  const sources = [
    "World Bank WDI via DBnomics (BX.KLT.DINV.CD.WD, BM.KLT.DINV.CD.WD, BX.PEF.TOTL.CD.WD, BM.PEF.TOTL.CD.WD, FI.RES.TOTL.CD, NY.GDP.MKTP.CD)",
  ];
  let answer = "";

  const isCompare = /compare|versus|\bvs\b|difference between/.test(text) && mentioned.length >= 2;
  const isFdi = /fdi|foreign direct|direct investment/.test(text);
  const isFpi = /fpi|portfolio|foreign portfolio/.test(text);
  const isReserve = /reserve/.test(text);
  const isEquity = /equity/.test(text);
  const isBond = /bond|debt/.test(text);
  const isCommodity = /commodit|gold|oil|gas|metal/.test(text);
  const isExplain = /explain|difference|what is|meaning/.test(text) && isFdi && isFpi;
  const isRegion = /region|continent/.test(text);
  const isHistory = /history|historical|change|trend|over time/.test(text);
  const isTop = /which countries|most fdi|largest|top|received the most|attract/.test(text);
  const isGlobalQuestion = /where is .*capital|global capital|capital moving|global flows|around the world/.test(text);

  if (isExplain) {
    answer =
      "FDI (foreign direct investment) is a lasting investment where an investor in one economy obtains control or a significant degree of influence over an enterprise in another economy. FPI (foreign portfolio investment) is investment in securities such as shares and bonds that does not give control. In this module, FDI country values are annual balance-of-payments net flows from the World Bank. Bilateral FDI is a reported position from the IMF DIP dataset. Portfolio data comes from the World Bank (equity flows) and IMF PIP (bilateral positions).";
    facts.push("FDI and FPI are different statistical categories. FDI implies control or significant influence; FPI does not.");
    facts.push("Bilateral values in this module are positions (stocks), not transaction flows.");
    sources.push("IMF DIP (Direct Investment Positions by Counterpart Economy)", "IMF PIP (Portfolio Investment Positions by Counterpart Economy)");
  } else if (isCompare && mentioned.length >= 2) {
    const [a, b] = mentioned;
    const rows = [];
    for (const iso of [a, b]) {
      const fdiIn = latest(iso, "fdiIn");
      const fdiOut = latest(iso, "fdiOut");
      const eqIn = latest(iso, "eqIn");
      const res = latest(iso, "reserves");
      rows.push({ iso, name: NAME_BY_ISO[iso] || iso, fdiIn, fdiOut, eqIn, res });
      facts.push(`${NAME_BY_ISO[iso] || iso}: FDI net inflows ${fdiIn ? fmtUsd(fdiIn.value) + " (" + fdiIn.year + ")" : "unavailable"}; FDI net outflows ${fdiOut ? fmtUsd(fdiOut.value) + " (" + fdiOut.year + ")" : "unavailable"}; portfolio equity net inflows ${eqIn ? fmtUsd(eqIn.value) + " (" + eqIn.year + ")" : "unavailable"}; total reserves ${res ? fmtUsd(res.value) + " (" + res.year + ")" : "unavailable"}.`);
    }
    const aIn = rows[0].fdiIn;
    const bIn = rows[1].fdiIn;
    if (aIn && bIn) {
      const diff = aIn.value - bIn.value;
      calculations.push(`FDI net inflow difference (${aIn.year} for ${rows[0].name}, ${bIn.year} for ${rows[1].name}): ${fmtUsd(diff)}.`);
      answer = `Comparing reported FDI net inflows: ${rows[0].name} ${fmtUsd(aIn.value)} (${aIn.year}) and ${rows[1].name} ${fmtUsd(bIn.value)} (${bIn.year}). The difference is ${fmtUsd(diff)}. ${aIn.year !== bIn.year ? "The two latest reported years differ, so compare with care." : ""}`;
    } else {
      answer = `A comparable FDI net inflow value is not available for both ${rows[0].name} and ${rows[1].name} up to ${year}. Missing values are not estimated.`;
      missing.push("FDI net inflows for one or both countries in a common year");
    }
    if (rows[0].fdiIn && rows[1].fdiIn && rows[0].fdiIn.year !== rows[1].fdiIn.year) {
      missing.push("Same reporting year for both countries");
    }
  } else if (isTop && (isFdi || !isFpi)) {
    const list = Object.keys(wdi.countries)
      .map((iso) => ({ iso, v: val(iso, "fdiIn", year) }))
      .filter((x) => x.v !== null)
      .sort((a, b) => b.v - a.v)
      .slice(0, 8);
    if (list.length) {
      answer = `In ${year}, the largest reported FDI net inflow recipients were: ${list.map((x, i) => `${i + 1}. ${NAME_BY_ISO[x.iso] || x.iso} (${fmtUsd(x.v)})`).join("; ")}. These are reported annual balance-of-payments statistics, not real-time data.`;
      for (const x of list) facts.push(`${NAME_BY_ISO[x.iso] || x.iso}: FDI net inflows ${fmtUsd(x.v)} in ${year}.`);
    } else {
      answer = `No reported FDI net inflow values are available for ${year}.`;
      missing.push(`FDI net inflows for ${year}`);
    }
  } else if (isFpi || isEquity) {
    const list = Object.keys(wdi.countries)
      .map((iso) => ({ iso, i: val(iso, "eqIn", year), o: val(iso, "eqOut", year) }))
      .filter((x) => x.i !== null || x.o !== null)
      .map((x) => ({ ...x, net: x.i !== null && x.o !== null ? x.i - x.o : null }))
      .sort((a, b) => (b.net === null ? -Infinity : b.net) - (a.net === null ? -Infinity : a.net));
    const top = list.filter((x) => x.net !== null).slice(0, 5);
    if (top.length) {
      answer = `Reported portfolio equity net flows in ${year} (net inflows minus net outflows, where both are reported): ${top.map((x) => `${NAME_BY_ISO[x.iso] || x.iso} ${fmtUsd(x.net)}`).join("; ")}. These are balance-of-payments flows, not fund-manager flow estimates.`;
      for (const x of top) facts.push(`${NAME_BY_ISO[x.iso] || x.iso}: portfolio equity net inflows ${fmtUsd(x.i)}, net outflows ${fmtUsd(x.o)}, net ${fmtUsd(x.net)} (${year}).`);
      calculations.push("Net portfolio equity flow = portfolio equity net inflows minus portfolio equity net outflows.");
    } else {
      answer = `Reported portfolio equity flow data is not available for ${year}.`;
      missing.push(`Portfolio equity flows for ${year}`);
    }
    if (isBond) {
      missing.push("Cross-border portfolio debt flow series from World Bank WDI (not published in this build). Bond positions are available from IMF PIP in the country panel.");
    }
  } else if (isReserve) {
    const list = Object.keys(wdi.countries)
      .map((iso) => ({ iso, v: latest(iso, "reserves") }))
      .filter((x) => x.v)
      .sort((a, b) => b.v.value - a.v.value)
      .slice(0, 8);
    if (list.length) {
      answer = `Largest reported total reserves (includes gold): ${list.map((x) => `${NAME_BY_ISO[x.iso] || x.iso} ${fmtUsd(x.v.value)} (${x.v.year})`).join("; ")}. Reserve changes are not equivalent to cross-border capital transfers.`;
      for (const x of list) facts.push(`${NAME_BY_ISO[x.iso] || x.iso}: total reserves ${fmtUsd(x.v.value)} (${x.v.year}).`);
    } else {
      answer = "Reported reserve data is not available.";
      missing.push("Total reserves");
    }
  } else if (isCommodity) {
    answer = "Commodity data in this module is physical goods trade from UN Comtrade (gold, crude oil, natural gas, industrial metals and agricultural commodities) for a selected country. It is not a financial investment flow. Commodity fund flows are not connected. Select a country and open the Commodities category to see its reported physical trade.";
    missing.push("Financial commodity investment and commodity fund flows");
  } else if (isRegion) {
    const regionTotals = {};
    for (const iso of Object.keys(wdi.countries)) {
      const v = val(iso, "fdiIn", year);
      if (v === null) continue;
      const r = REGION_BY_ISO[iso] || "Other";
      regionTotals[r] = (regionTotals[r] || 0) + v;
    }
    const regions = Object.entries(regionTotals).sort((a, b) => b[1] - a[1]);
    if (regions.length) {
      answer = `Reported FDI net inflows by World Bank region in ${year}: ${regions.map(([r, v]) => `${r} ${fmtUsd(v)}`).join("; ")}. These are sums of reported country values; economies that did not report are excluded.`;
      for (const [r, v] of regions) facts.push(`${r}: ${fmtUsd(v)} in reported FDI net inflows (${year}).`);
    } else {
      answer = `No regional FDI values are available for ${year}.`;
      missing.push(`FDI net inflows for ${year}`);
    }
  } else if (isHistory) {
    const years = wdi.years.filter((y) => y >= year - 5 && y <= year);
    const rows = [];
    for (const y of years) {
      let total = 0;
      let count = 0;
      for (const iso of Object.keys(wdi.countries)) {
        const v = val(iso, "fdiIn", y);
        if (v !== null) {
          total += v;
          count++;
        }
      }
      if (count) rows.push({ y, total, count });
    }
    if (rows.length) {
      answer = `Sum of reported FDI net inflows across economies with a reported value: ${rows.map((r) => `${r.y} ${fmtUsd(r.total)} (${r.count} economies)`).join("; ")}. The number of reporting economies changes by year, so year-to-year changes partly reflect coverage. Missing values are not interpolated.`;
      for (const r of rows) facts.push(`${r.y}: ${fmtUsd(r.total)} across ${r.count} reporting economies.`);
      calculations.push("Sum of reported country FDI net inflows for each year. Not a world total because unreported economies are excluded.");
    } else {
      answer = "No historical FDI values are available in the loaded window.";
      missing.push("Historical FDI series");
    }
  } else if (focusIso && !isGlobalQuestion) {
    const name = NAME_BY_ISO[focusIso] || focusIso;
    const fdiIn = latest(focusIso, "fdiIn");
    const fdiOut = latest(focusIso, "fdiOut");
    const eqIn = latest(focusIso, "eqIn");
    const res = latest(focusIso, "reserves");
    answer = `${name}: FDI net inflows ${fdiIn ? fmtUsd(fdiIn.value) + " (" + fdiIn.year + ")" : "unavailable"}; FDI net outflows ${fdiOut ? fmtUsd(fdiOut.value) + " (" + fdiOut.year + ")" : "unavailable"}; portfolio equity net inflows ${eqIn ? fmtUsd(eqIn.value) + " (" + eqIn.year + ")" : "unavailable"}; total reserves ${res ? fmtUsd(res.value) + " (" + res.year + ")" : "unavailable"}. Open the country panel for bilateral partners from IMF PIP and DIP.`;
    if (fdiIn) facts.push(`${name}: FDI net inflows ${fmtUsd(fdiIn.value)} (${fdiIn.year}).`);
    if (fdiOut) facts.push(`${name}: FDI net outflows ${fmtUsd(fdiOut.value)} (${fdiOut.year}).`);
    if (eqIn) facts.push(`${name}: portfolio equity net inflows ${fmtUsd(eqIn.value)} (${eqIn.year}).`);
    if (res) facts.push(`${name}: total reserves ${fmtUsd(res.value)} (${res.year}).`);
    if (!fdiIn && !fdiOut && !eqIn && !res) missing.push(`Reported indicators for ${name}`);
  } else {
    const top = Object.keys(wdi.countries)
      .map((iso) => ({ iso, v: val(iso, "fdiIn", year) }))
      .filter((x) => x.v !== null)
      .sort((a, b) => b.v - a.v)
      .slice(0, 5);
    answer = `Global capital movement in this module is shown through reported annual FDI and portfolio flows and reported bilateral positions. In ${year}, the largest reported FDI net inflow recipients were ${top.map((x) => `${NAME_BY_ISO[x.iso] || x.iso} (${fmtUsd(x.v)})`).join(", ")}. Select a country on the map to see its reported partners from IMF PIP and DIP. These are latest reported statistics, not real-time transfers.`;
    for (const x of top) facts.push(`${NAME_BY_ISO[x.iso] || x.iso}: FDI net inflows ${fmtUsd(x.v)} (${year}).`);
  }

  return {
    status: "connected",
    mode: "retrieval-based",
    question: q,
    answer,
    facts,
    calculations,
    missing,
    sources,
    limitations: LIMITATIONS,
    period: year,
    comparisonPeriod: prev,
    interpretation: "The answer reports retrieved values and simple arithmetic. It does not infer causes for capital movements.",
    writes: 0,
  };
}

/* ------------------------------------------------------------------ */
/* router                                                              */
/* ------------------------------------------------------------------ */

export function createCapitalIntel(deps) {
  async function request(url, env) {
    const view = (url.searchParams.get("view") || "overview").toLowerCase();
    const force = url.searchParams.get("refresh") === "1";
    try {
      if (view === "overview") return await overviewView(deps, url.searchParams.get("year"), force);
      if (view === "country") return await countryView(deps, url.searchParams.get("iso"), url.searchParams.get("year"), force);
      if (view === "bilateral") return await bilateralView(deps, url.searchParams.get("a"), url.searchParams.get("b"), url.searchParams.get("year"), force);
      if (view === "commodities") return await commoditiesView(deps, url.searchParams.get("iso"), url.searchParams.get("year"), force);
      if (view === "insights") return await insightsView(deps, url.searchParams.get("year"), force);
      if (view === "ai") return await aiView(deps, url.searchParams.get("q"), url.searchParams.get("iso"), url.searchParams.get("year"), force);
      return { status: "error", message: "Unknown capital view" };
    } catch (err) {
      return {
        status: "unavailable",
        message: String((err && err.message) || err),
        fetchedAt: new Date().toISOString(),
        writes: 0,
      };
    }
  }
  return { request };
}
