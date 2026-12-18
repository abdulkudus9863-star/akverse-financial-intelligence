import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import worker from "../worker.js";

/* Load pure TypeScript helpers (no CSS import, no DOM). */
const srcUrl = new URL("../src/tariffData.ts", import.meta.url);
const source = readFileSync(srcUrl, "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const data = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);

test("Tariff Intelligence is independent Section 7 after AKVERSE GLOBAL Section 6", () => {
  const content = readFileSync(new URL("../src/content.ts", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../src/ui.ts", import.meta.url), "utf8");
  const tariff = readFileSync(new URL("../src/tariff.ts", import.meta.url), "utf8");
  assert.match(content, /\{ id: "global", label: "Global", index: "06"/);
  assert.match(content, /\{ id: "tariff-intelligence", label: "Tariff Intelligence", index: "07"/);
  assert.match(content, /\{ id: "company-universe", label: "Company Universe", index: "08"/);
  assert.match(content, /\{ id: "ipo-intelligence", label: "IPO Intelligence", index: "09"/);
  assert.match(content, /\{ id: "about", label: "About", index: "11"/);
  assert.match(ui, /tariffIntelligenceMarkup\(\),\s*\n\s*companyUniverseSection\(\),\s*\n\s*ipoIntelligenceSection\(\),\s*\n\s*capitalUniverseSection\(\),\s*\n\s*aboutSection\(\),/);
  assert.match(ui, /mountIpoIntelligence\(sectionsHost\)/);
  assert.match(tariff, /<section class="section tariff-section" id="tariff-intelligence" data-idx="7" data-route="\/tariff-intelligence"/);
  assert.match(tariff, /Explore the connections <em>behind global trade\.<\/em>/);
});

test("modes A–F are in the required order", () => {
  assert.deepEqual(
    data.TARIFF_MODES.map((m) => `${m.code}:${m.id}`),
    ["A:network", "B:exports", "C:imports", "D:tariff", "E:bilateral", "F:agreements"],
  );
});

test("tariff indicator selection keeps metrics separate and marks unavailable metrics", () => {
  assert.equal(data.TARIFF_INDICATORS.length, 4);
  assert.equal(data.TARIFF_INDICATORS[0].id, "mfn_simple_average");
  assert.equal(data.TARIFF_INDICATORS[0].available, true);
  assert.equal(data.TARIFF_INDICATORS[1].available, false);
  assert.equal(data.TARIFF_INDICATORS[2].available, false);
  assert.equal(data.TARIFF_INDICATORS[3].available, false);
  for (const indicator of data.TARIFF_INDICATORS) {
    assert.ok(indicator.source.length > 5);
    assert.ok(indicator.unit);
  }
});

test("route width follows real trade value only", () => {
  assert.ok(data.routeWidth(1e9, 100e9) < data.routeWidth(50e9, 100e9));
  assert.ok(data.routeWidth(100e9, 100e9) <= 5.2);
  assert.equal(data.routeWidth(null, 100e9), 0.8);
  assert.equal(data.routeWidth(0, 100e9), 0.8);
});

test("partner filters apply region, partner and minimum trade value", () => {
  const partners = [
    { iso3: "USA", name: "USA", value: 50e9 },
    { iso3: "CHN", name: "China", value: 20e9 },
    { iso3: "NPL", name: "Nepal", value: 1e9 },
  ];
  const regionByIso = { USA: "North America", CHN: "East Asia & Pacific", NPL: "South Asia" };
  assert.equal(data.filterPartners(partners, { minValue: 10e9 }).length, 2);
  assert.equal(data.filterPartners(partners, { partner: "CHN" }).length, 1);
  assert.equal(data.filterPartners(partners, { region: "South Asia", regionByIso }).length, 1);
  assert.equal(data.filterPartners(partners, { region: "Europe & Central Asia", regionByIso }).length, 0);
});

test("tariff colour scale has a separate no-observation colour", () => {
  assert.notEqual(data.tariffColor(null), data.tariffColor(0));
  assert.notEqual(data.tariffColor(1), data.tariffColor(20));
  assert.equal(data.tariffLegendBins().length, 7);
  assert.equal(data.tariffLegendBins()[6].label, "No observation");
});

test("product search supports names, categories, keywords and HS codes", () => {
  assert.equal(data.productByQuery("smartphones").hs, "851713");
  assert.equal(data.productByQuery("rice").hs, "100630");
  assert.equal(data.productByQuery("crude oil").hs, "270900");
  assert.equal(data.productByQuery("steel").hs, "720851");
  assert.ok(data.productByQuery("automobiles"));
  assert.ok(data.productByQuery("textiles"));
  assert.ok(data.productByQuery("electronics"));
  assert.ok(data.productByQuery("pharmaceuticals"));
  assert.equal(data.searchProducts("851713")[0].name, "Smartphones");
  assert.equal(data.productByHs("300490").category, "Pharmaceuticals");
});

test("agreement reference data is traceable and filters by country and pair", () => {
  const india = data.agreementsFor("IND");
  assert.ok(india.some((a) => a.id === "india-uae"));
  assert.ok(!india.some((a) => a.id === "rcep"), "India is not an RCEP participant");
  const pair = data.sharedAgreements("USA", "MEX");
  assert.ok(pair.some((a) => a.id === "usmca"));
  for (const a of data.TRADE_AGREEMENTS) {
    assert.match(a.effective, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(a.sourceUrl, /^https:\/\//);
    assert.ok(a.participants.length >= 2);
  }
});

test("tariff impact lab uses simple ad valorem duty and labels landed cost", () => {
  const r = data.dutyScenario(100000, 5, 10, 1000);
  assert.ok(r);
  assert.equal(r.existingDuty, 5000);
  assert.equal(r.hypotheticalDuty, 10000);
  assert.equal(r.dutyDifference, 5000);
  assert.equal(r.dutyChangePct, 100);
  assert.equal(r.deliveredCostExisting, 106000);
  assert.equal(r.deliveredCostHypothetical, 111000);
  assert.equal(r.deliveredCostDifference, 5000);
  const noOther = data.dutyScenario(100000, 5, 10);
  assert.equal(noOther.deliveredCostExisting, null);
  assert.equal(data.dutyScenario(100000, 0, 5).dutyChangePct, null);
  assert.equal(data.dutyScenario(-1, 5, 10), null);
});

/* ---------- Worker API tests with mocked official providers ---------- */
const jsonRes = (obj) => ({ ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => obj, text: async () => JSON.stringify(obj) });

globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://api.worldbank.org/v2/country?format=json")) {
    return jsonRes([{ page: 1 }, [
      { id: "IND", iso2Code: "IN", name: "India", region: { value: "South Asia" }, incomeLevel: { value: "Lower middle income" } },
      { id: "USA", iso2Code: "US", name: "United States", region: { value: "North America" }, incomeLevel: { value: "High income" } },
    ]]);
  }
  if (u.includes("comtradeapi.un.org/files/v1/app/reference/Reporters.json")) {
    return jsonRes({
      results: [
        { reporterCode: 699, reporterCodeIsoAlpha3: "IND", text: "India", isGroup: false, entryEffectiveDate: "1975-01-01" },
        { reporterCode: 842, reporterCodeIsoAlpha3: "USA", text: "USA", isGroup: false, entryEffectiveDate: "1981-01-01" },
      ],
    });
  }
  if (u.startsWith("https://api.db.nomics.world/v22/series/WB/WDI")) {
    if (decodeURIComponent(u).includes("limit=300")) {
      return jsonRes({
        series: {
          docs: [
            { dimensions: { country: "IND" }, period: ["2020", "2021", "2022"], value: [11.2, 11.5, "NA"], indexed_at: "2024-06-29T07:30:16.870Z" },
            { dimensions: { country: "USA" }, period: ["2020", "2021", "2022"], value: [2.2, 2.4, "NA"], indexed_at: "2024-06-29T07:30:16.870Z" },
          ],
        },
      });
    }
    return jsonRes({
      series: {
        docs: [
          { dimensions: { country: "IND", indicator: "TM.TAX.MRCH.WM.AR.ZS" }, period: ["2020", "2021"], value: [11.2, 11.5] },
          { dimensions: { country: "IND", indicator: "NE.EXP.GNFS.CD" }, period: ["2021"], value: [600e9] },
          { dimensions: { country: "IND", indicator: "NE.IMP.GNFS.CD" }, period: ["2021"], value: [700e9] },
        ],
      },
    });
  }
  if (u.startsWith("https://comtradeapi.un.org/public/v1/preview/C/A/HS?")) {
    const q = new URL(u).searchParams;
    const reporter = q.get("reporterCode");
    const partner = q.get("partnerCode");
    const flow = q.get("flowCode") || "X";
    const cmd = q.get("cmdCode");
    if (cmd && cmd !== "TOTAL") {
      return jsonRes({ count: 1, data: [{ flowCode: "M", reporterCode: 842, partnerCode: 699, cmdCode: cmd, classificationCode: "H6", primaryValue: 123456789, cifvalue: 123456789, fobvalue: null }] });
    }
    if (partner) {
      const p = Number(partner);
      const rows = [];
      if (flow.includes("X")) rows.push({ flowCode: "X", reporterCode: Number(reporter), partnerCode: p, primaryValue: reporter === "699" ? 80e9 : 40e9, fobvalue: reporter === "699" ? 80e9 : 40e9 });
      if (flow.includes("M")) rows.push({ flowCode: "M", reporterCode: Number(reporter), partnerCode: p, primaryValue: reporter === "699" ? 50e9 : 20e9, cifvalue: reporter === "699" ? 50e9 : 20e9 });
      return jsonRes({ count: rows.length, data: rows });
    }
    if (reporter === "699") {
      return jsonRes({
        count: 5,
        data: [
          { flowCode: "X", reporterCode: 699, partnerCode: 0, primaryValue: 400e9 },
          { flowCode: "X", reporterCode: 699, partnerCode: 842, primaryValue: 80e9 },
          { flowCode: "X", reporterCode: 699, partnerCode: 156, primaryValue: 20e9 },
          { flowCode: "M", reporterCode: 699, partnerCode: 0, primaryValue: 600e9 },
          { flowCode: "M", reporterCode: 699, partnerCode: 156, primaryValue: 100e9 },
        ],
      });
    }
    return jsonRes({ count: 3, data: [{ flowCode: "M", reporterCode: 842, partnerCode: 0, primaryValue: 300e9 }] });
  }
  if (u.startsWith("https://www.federalregister.gov/api/v1/documents.json")) {
    return jsonRes({
      results: [
        { title: "Notice of postponement of preliminary determination in the countervailing duty investigation", publication_date: "2026-12-15", html_url: "https://www.federalregister.gov/d/2026-25528", agencies: [{ name: "Commerce Department" }], type: "Notice" },
        { title: "Additional tariff on steel imports", publication_date: "2026-12-10", html_url: "https://www.federalregister.gov/d/2026-1", agencies: [{ name: "Trade Representative" }], type: "Proclamation" },
      ],
    });
  }
  throw new Error("unexpected fetch " + u);
};

const env = { ASSETS: { fetch: async () => new Response("asset") } };
async function call(path) {
  const res = await worker.fetch(new Request(`https://akverse.example${path}`), env);
  return { res, body: await res.json() };
}

test("tariff overview returns real tariff observations by year and zero writes", async () => {
  const { res, body } = await call("/api/tariff?view=overview&year=2021");
  assert.equal(res.status, 200);
  assert.equal(body.status, "connected");
  assert.equal(body.year, 2021);
  assert.equal(body.tariffs.IND, 11.5);
  assert.equal(body.tariffs.USA, 2.4);
  assert.equal(body.latestTariffs.IND.year, 2021);
  assert.equal(body.writes, 0);
  assert.ok(body.sources.some((s) => /World Bank/.test(s.name)));
  const other = await call("/api/tariff?view=overview&year=2015");
  assert.deepEqual(other.body.tariffs, {}, "a year without observations is not back-filled");
});

test("country profile returns reporter trade, top partners, tariff year and limitations", async () => {
  const { res, body } = await call("/api/tariff?view=country&iso=IND&year=2021");
  assert.equal(res.status, 200);
  assert.equal(body.trade.exports.value, 400e9);
  assert.equal(body.trade.imports.value, 600e9);
  assert.equal(body.trade.balance, -200e9);
  assert.equal(body.trade.exports.partners[0].iso3, "USA");
  assert.equal(body.trade.exports.partners[0].value, 80e9);
  assert.equal(body.trade.reportedBy, "India");
  assert.equal(body.tariff.value, 11.5);
  assert.equal(body.tariff.observedYear, 2021);
  assert.ok(body.limitations.some((l) => /not a product-specific legal rate/.test(l)));
  assert.ok(body.limitations.some((l) => /Mirror statistics/.test(l)));
});

test("bilateral analysis separates each reporter's figures and never averages them", async () => {
  const { res, body } = await call("/api/tariff?view=bilateral&a=IND&b=USA&year=2021");
  assert.equal(res.status, 200);
  assert.equal(body.flows.length, 4);
  const byKey = Object.fromEntries(body.flows.map((f) => [f.key, f.value]));
  assert.equal(byKey.a_exports_b, 80e9);
  assert.equal(byKey.a_imports_b, 50e9);
  assert.equal(byKey.b_exports_a, 40e9);
  assert.equal(byKey.b_imports_a, 20e9);
  assert.ok(body.reconciliation.includes("not averaged"));
  assert.ok(body.limitations.some((l) => /CIF\/FOB/.test(l)));
  assert.ok(Array.isArray(body.tariffProfiles));
  assert.ok(body.agreements.every((a) => a.participants.includes("IND") && a.participants.includes("USA")));
});

test("product explorer returns product trade and honest unavailable tariff lines", async () => {
  const { res, body } = await call("/api/tariff?view=product&importer=USA&origin=IND&hs=851713&year=2021");
  assert.equal(res.status, 200);
  assert.equal(body.trade.status, "connected");
  assert.equal(body.trade.value, 123456789);
  assert.equal(body.trade.hs, "851713");
  assert.equal(body.tariff.productSpecific.status, "unavailable");
  assert.equal(body.tariff.preferential.status, "unavailable");
  assert.equal(body.tariff.additionalDuties.status, "unavailable");
  assert.match(body.tariff.dutyFormat, /Ad valorem/);
  const bad = await call("/api/tariff?view=product&importer=USA&origin=IND&hs=abc&year=2021");
  assert.equal(bad.res.status, 400);
});

test("policy monitor exposes official published notices without claiming they are in force", async () => {
  const { res, body } = await call("/api/tariff?view=policy");
  assert.equal(res.status, 200);
  assert.equal(body.items.length, 2);
  assert.ok(body.items.every((p) => p.status === "Published notice — verify whether in force"));
  assert.ok(body.items.some((p) => p.measureType === "Procedural notice"));
  assert.ok(body.items.some((p) => p.measureType === "Tariff increase notice"));
  assert.ok(body.note.includes("not proof"));
  assert.equal(body.writes, 0);
});

test("tariff API validates routes and methods without writing", async () => {
  const unknown = await call("/api/tariff?view=nope");
  assert.equal(unknown.res.status, 400);
  const country = await call("/api/tariff?view=country&iso=INDIA&year=2021");
  assert.equal(country.res.status, 400);
  const same = await call("/api/tariff?view=bilateral&a=IND&b=IND&year=2021");
  assert.equal(same.res.status, 400);
  const post = await worker.fetch(new Request("https://akverse.example/api/tariff?view=overview", { method: "POST" }), env);
  assert.equal(post.status, 405);
});
