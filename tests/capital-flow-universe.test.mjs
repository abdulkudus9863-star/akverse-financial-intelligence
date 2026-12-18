import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";

/* ------------------------------------------------------------------ */
/* static wiring                                                       */
/* ------------------------------------------------------------------ */

test("Global Capital Flow Universe is Section 10 before About 11 and keeps existing sections", () => {
  const content = readFileSync(new URL("../src/content.ts", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../src/ui.ts", import.meta.url), "utf8");
  const src = readFileSync(new URL("../src/capitalUniverse.ts", import.meta.url), "utf8");
  const workerSrc = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(content, /\{ id: "ipo-intelligence", label: "IPO Intelligence", index: "09"/);
  assert.match(content, /\{ id: "capital-flow-universe", label: "Capital Flow Universe", index: "10"/);
  assert.match(content, /\{ id: "about", label: "About", index: "11"/);
  assert.match(ui, /ipoIntelligenceSection\(\),\s*\n\s*capitalUniverseSection\(\),\s*\n\s*aboutSection\(\),/);
  assert.match(ui, /mountCapitalUniverse\(sectionsHost\)/);
  assert.match(ui, /data-route="\/capital-flow-universe"/);
  assert.match(src, /id="capital-flow-universe" data-idx="10" data-route="\/capital-flow-universe"/);
  assert.match(src, /Follow the Movement of <em>Global Capital\.<\/em>/);
  assert.match(src, /\/data\/capital-overview\.json/);
  assert.match(src, /\/data\/capital-bilateral\.json/);
  assert.match(src, /\/api\/capital\?view=country/);
  assert.match(src, /\/api\/capital\?view=bilateral/);
  assert.match(src, /\/api\/capital\?view=commodities/);
  assert.match(src, /view: "ai"/);
  assert.match(src, /\/api\/capital\?\$\{params\.toString\(\)\}/);
  assert.match(workerSrc, /url\.pathname === "\/api\/capital"/);
  assert.match(src, /LATEST REPORTED DATA/);
  assert.match(src, /not real-time transfers/);
  assert.match(src, /not investment advice/i);
});

test("capital snapshot is a compact reported bilateral dataset with sources and limits", () => {
  const snap = JSON.parse(readFileSync(new URL("../public/data/capital-bilateral.json", import.meta.url), "utf8"));
  assert.equal(snap.period, 2024);
  assert.ok(snap.portfolio.total.length > 100);
  assert.ok(snap.portfolio.equity.length > 100);
  assert.ok(snap.portfolio.debt.length > 100);
  assert.ok(snap.direct.inward.length > 50);
  assert.ok(snap.direct.outward.length > 50);
  assert.match(snap.basis, /positions \(stocks\), not transaction flows/);
  assert.ok(snap.sources.some((s) => /IMF Portfolio Investment Positions/.test(s.name)));
  assert.ok(snap.sources.some((s) => /IMF Direct Investment Positions/.test(s.name)));
  assert.ok(snap.limitations.length >= 3);
  for (const p of snap.portfolio.total.slice(0, 20)) {
    assert.match(p.from, /^[A-Z]{3}$/);
    assert.match(p.to, /^[A-Z]{3}$/);
    assert.notEqual(p.from, p.to);
    assert.ok(p.value > 0);
  }
});

/* ------------------------------------------------------------------ */
/* API mocks                                                           */
/* ------------------------------------------------------------------ */

const WDI_VALUES = {
  "BX.KLT.DINV.CD.WD": { IND: { 2022: 40e9, 2023: 45e9, 2024: 50e9 }, USA: { 2022: 300e9, 2023: 320e9, 2024: 350e9 }, SGP: { 2022: 90e9, 2023: 100e9, 2024: 110e9 } },
  "BM.KLT.DINV.CD.WD": { IND: { 2022: 15e9, 2023: 18e9, 2024: 20e9 }, USA: { 2022: 350e9, 2023: 370e9, 2024: 400e9 }, SGP: { 2022: 60e9, 2023: 65e9, 2024: 70e9 } },
  "BX.PEF.TOTL.CD.WD": { IND: { 2022: 10e9, 2023: 12e9, 2024: 14e9 }, USA: { 2022: 100e9, 2023: 110e9, 2024: 120e9 }, SGP: { 2022: 5e9, 2023: 6e9, 2024: 7e9 } },
  "BM.PEF.TOTL.CD.WD": { IND: { 2022: 2e9, 2023: 3e9, 2024: 4e9 }, USA: { 2022: 150e9, 2023: 160e9, 2024: 170e9 }, SGP: { 2022: 8e9, 2023: 9e9, 2024: 10e9 } },
  "FI.RES.TOTL.CD": { IND: { 2022: 560e9, 2023: 600e9, 2024: 640e9 }, USA: { 2022: 250e9, 2023: 250e9, 2024: 250e9 }, SGP: { 2022: 290e9, 2023: 300e9, 2024: 310e9 } },
  "FI.RES.XGLD.CD": { IND: { 2022: 520e9, 2023: 560e9, 2024: 600e9 } },
  "NY.GDP.MKTP.CD": { IND: { 2022: 3.4e12, 2023: 3.6e12, 2024: 3.9e12 }, USA: { 2022: 25e12, 2023: 27e12, 2024: 29e12 }, SGP: { 2022: 0.47e12, 2023: 0.5e12, 2024: 0.53e12 } },
};

function csv(rows) {
  const head = Object.keys(rows[0]);
  return [head.join(","), ...rows.map((r) => head.map((h) => r[h]).join(","))].join("\n");
}

function imfCsv(url) {
  const key = decodeURIComponent(url.split("/data/")[1].split("?")[0]);
  const rows = [];
  const add = (country, counterpart, value, period = 2024) =>
    rows.push({ COUNTRY: country, COUNTERPART_COUNTRY: counterpart, OBS_VALUE: String(value), TIME_PERIOD: String(period), INDICATOR: "X" });
  if (key.includes("IMF.STA,PIP")) {
    if (key.includes("/IND.A.P_F3_P_USD.S1.S1..A")) {
      add("IND", "USA", 100e9);
      add("IND", "SGP", 50e9);
      add("IND", "GBR", 20e9);
      add("IND", "USA", 90e9, 2023);
    } else if (key.includes("/.A.P_F3_P_USD.S1.S1.IND.A")) {
      add("USA", "IND", 200e9);
      add("SGP", "IND", 80e9);
      add("GBR", "IND", 30e9);
    } else if (key.includes("/IND.A.P_F51_P_USD.S1.S1..A")) {
      add("IND", "USA", 60e9);
      add("IND", "SGP", 30e9);
    } else if (key.includes("/IND.A.P_F3_L_P_USD.S1.S1..A")) {
      add("IND", "USA", 40e9);
      add("IND", "SGP", 20e9);
    } else if (key.includes("/.A.P_F51_P_USD.S1.S1.IND.A")) {
      add("USA", "IND", 120e9);
      add("SGP", "IND", 50e9);
    } else if (key.includes("/.A.P_F3_L_P_USD.S1.S1.IND.A")) {
      add("USA", "IND", 80e9);
      add("SGP", "IND", 30e9);
    } else if (key.includes("/IND.A.P_F3_P_USD.S1.S1.USA.A")) {
      add("IND", "USA", 100e9);
      add("IND", "USA", 90e9, 2023);
    } else if (key.includes("/USA.A.P_F3_P_USD.S1.S1.IND.A")) {
      add("USA", "IND", 200e9);
      add("USA", "IND", 180e9, 2023);
    } else if (key.includes("/IND.A.P_F51_P_USD.S1.S1.USA.A")) {
      add("IND", "USA", 60e9);
    } else if (key.includes("/IND.A.P_F3_L_P_USD.S1.S1.USA.A")) {
      add("IND", "USA", 40e9);
    } else if (key.includes("/USA.A.P_F51_P_USD.S1.S1.IND.A")) {
      add("USA", "IND", 120e9);
    } else if (key.includes("/USA.A.P_F3_L_P_USD.S1.S1.IND.A")) {
      add("USA", "IND", 80e9);
    }
  } else if (key.includes("IMF.STA,DIP")) {
    if (key.includes("/IND..INWD_D_NETLA_FL_ALL..A")) {
      add("IND", "USA", 40e9);
      add("IND", "SGP", 25e9);
    } else if (key.includes("/IND..OTWD_D_NETAL_FL_ALL..A")) {
      add("IND", "USA", 15e9);
      add("IND", "SGP", 10e9);
    } else if (key.includes("/IND..INWD_D_NETLA_FL_ALL.USA.A")) {
      add("IND", "USA", 40e9);
    } else if (key.includes("/IND..OTWD_D_NETAL_FL_ALL.USA.A")) {
      add("IND", "USA", 15e9);
    } else if (key.includes("/USA..INWD_D_NETLA_FL_ALL.IND.A")) {
      add("USA", "IND", 5e9);
    } else if (key.includes("/USA..OTWD_D_NETAL_FL_ALL.IND.A")) {
      add("USA", "IND", 200e9);
    }
  }
  return rows.length ? csv(rows) : "COUNTRY,COUNTERPART_COUNTRY,OBS_VALUE,TIME_PERIOD,INDICATOR\n";
}

globalThis.fetch = async (rawUrl) => {
  const url = String(rawUrl);
  if (url.startsWith("https://api.db.nomics.world")) {
    const dims = JSON.parse(decodeURIComponent(new URL(url).searchParams.get("dimensions") || "{}"));
    const docs = [];
    for (const code of dims.indicator || []) {
      for (const [iso, series] of Object.entries(WDI_VALUES[code] || {})) {
        docs.push({
          dimensions: { indicator: code, country: iso, frequency: "A" },
          period: Object.keys(series),
          value: Object.values(series).map(String),
          indexed_at: "2026-12-01",
        });
      }
    }
    return new Response(JSON.stringify({ series: { docs } }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (url.startsWith("https://api.imf.org")) {
    return new Response(imfCsv(url), { status: 200, headers: { "content-type": "text/csv" } });
  }
  if (url.startsWith("https://comtradeapi.un.org/files")) {
    return new Response(JSON.stringify([{ reporterCode: 699, reporterCodeIsoAlpha3: "IND", text: "India" }, { reporterCode: 842, reporterCodeIsoAlpha3: "USA", text: "USA" }]), { status: 200 });
  }
  if (url.startsWith("https://comtradeapi.un.org/public")) {
    return new Response(JSON.stringify({ data: [{ flowCode: "X", primaryValue: 5e9 }, { flowCode: "M", primaryValue: 8e9 }] }), { status: 200 });
  }
  return new Response("not found", { status: 404 });
};

const env = { ASSETS: { fetch: async () => new Response("asset") } };
async function get(path) {
  const res = await worker.fetch(new Request(`https://akverse.example${path}`), env);
  return { status: res.status, body: await res.json() };
}

/* ------------------------------------------------------------------ */
/* API behaviour                                                       */
/* ------------------------------------------------------------------ */

test("overview returns country-level reported indicators with sources and writes: 0", async () => {
  const { status, body } = await get("/api/capital?view=overview&year=2024");
  assert.equal(status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.writes, 0);
  assert.equal(body.year, 2024);
  assert.equal(body.countries.IND.fdiIn[2024], 50e9);
  assert.equal(body.countries.USA.eqIn[2024], 120e9);
  assert.ok(body.sources.some((s) => /World Bank/.test(s.name)));
  assert.ok(body.limitations.some((l) => /not real-time/.test(l)));
});

test("country view returns bilateral sources and destinations from IMF PIP and DIP", async () => {
  const { status, body } = await get("/api/capital?view=country&iso=IND&year=2024");
  assert.equal(status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.writes, 0);
  assert.equal(body.iso, "IND");
  assert.equal(body.direct.inward.partners[0].iso, "USA");
  assert.equal(body.direct.inward.partners[0].value, 40e9);
  assert.equal(body.portfolio.inward.total.partners[0].iso, "USA");
  assert.equal(body.portfolio.inward.total.partners[0].value, 200e9);
  assert.equal(body.portfolio.outward.total.partners[0].iso, "USA");
  assert.equal(body.portfolio.outward.equity.partners[0].value, 60e9);
  assert.equal(body.portfolio.outward.debt.partners[0].value, 40e9);
  assert.equal(body.latest.fdiIn.value, 50e9);
  assert.ok(body.methodology.some((m) => /positions \(stocks\)/.test(m)));
});

test("bilateral view returns both directions, net position and trend", async () => {
  const { status, body } = await get("/api/capital?view=bilateral&a=IND&b=USA&year=2024");
  assert.equal(status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.writes, 0);
  const pAB = body.flows.find((f) => f.key === "portfolio_a_to_b");
  const pBA = body.flows.find((f) => f.key === "portfolio_b_to_a");
  assert.equal(pAB.value, 100e9);
  assert.equal(pBA.value, 200e9);
  assert.equal(body.net.portfolio, -100e9);
  assert.match(body.net.note, /not a net capital flow/);
  assert.equal(body.series.portfolioAToB[2023], 90e9);
  assert.equal(body.breakdown.portfolioAToB.equity, 60e9);
  assert.equal(body.breakdown.portfolioAToB.debt, 40e9);
});

test("insights are computed from reported values with source, period and limits", async () => {
  const { status, body } = await get("/api/capital?view=insights&year=2024");
  assert.equal(status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.writes, 0);
  assert.ok(body.insights.length >= 3);
  for (const ins of body.insights) {
    assert.ok(ins.title);
    assert.ok(ins.whatChanged);
    assert.ok(ins.source);
    assert.ok(ins.confidence);
    assert.ok(ins.limitations);
    assert.ok(ins.period);
  }
  const top = body.insights.find((i) => i.id === "fdi-top-recipients");
  assert.equal(top.magnitude[0].iso, "USA");
});

test("commodities view labels physical trade and is not a financial flow", async () => {
  const { status, body } = await get("/api/capital?view=commodities&iso=IND&year=2024");
  assert.equal(status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.writes, 0);
  assert.equal(body.groups.length, 5);
  assert.equal(body.groups[0].exports, 5e9);
  assert.equal(body.groups[0].imports, 8e9);
  assert.match(body.note, /Physical commodity trade only/);
  assert.match(body.note, /not a financial investment flow/);
});

test("AI assistant is retrieval-based, cites data and states limits", async () => {
  const { status, body } = await get("/api/capital?view=ai&q=Compare%20India%20FDI%20inflows%20with%20Singapore&year=2024");
  assert.equal(status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.mode, "retrieval-based");
  assert.equal(body.writes, 0);
  assert.match(body.answer, /India/);
  assert.match(body.answer, /Singapore/);
  assert.ok(body.facts.length >= 2);
  assert.ok(body.sources.length >= 1);
  assert.ok(body.limitations.length >= 1);
  assert.match(body.interpretation, /does not infer causes/);
});

test("capital API rejects bad input and non-GET methods", async () => {
  const badIso = await get("/api/capital?view=country&iso=ZZZ");
  assert.equal(badIso.status, 400);
  const same = await get("/api/capital?view=bilateral&a=IND&b=IND");
  assert.equal(same.status, 400);
  const unknown = await get("/api/capital?view=nope");
  assert.equal(unknown.status, 400);
  const post = await worker.fetch(new Request("https://akverse.example/api/capital?view=overview", { method: "POST" }), env);
  assert.equal(post.status, 405);
});
