/**
 * Build the compact global bilateral capital-flow snapshot used by the
 * Global Capital Flow Universe map.
 *
 * Sources (official, keyless):
 *  - IMF Portfolio Investment Positions by Counterpart Economy (PIP, formerly CPIS)
 *    https://api.imf.org/external/sdmx/2.1/data/IMF.STA,PIP,5.0.0/...
 *  - IMF Direct Investment Positions by Counterpart Economy (DIP, formerly CDIS)
 *    https://api.imf.org/external/sdmx/2.1/data/IMF.STA,DIP,12.0.1/...
 *
 * The snapshot stores the largest reported bilateral positions for one year.
 * It is a reported aggregate position (stock), not a transaction flow.
 *
 * Usage: node scripts/build-capital-snapshot.mjs [year]
 */
import fs from "node:fs";
import path from "node:path";

const YEAR = Number(process.argv[2] || 2024);
const UA = "Mozilla/5.0 AKVERSE-Financial-Intelligence research";
const OUT = path.resolve("public/data/capital-bilateral.json");
const COUNTRIES = JSON.parse(fs.readFileSync(path.resolve("public/geo/tariff-countries.json"), "utf8")).countries;
const VALID = new Set(Object.keys(COUNTRIES));

const TOP_PAIRS = 320;
const DIP_REPORTERS = ["USA", "GBR", "CHN", "JPN", "DEU", "FRA", "NLD", "SGP", "HKG", "CAN", "AUS", "CHE", "IND", "BRA", "ARE", "KOR"];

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

async function imf(flow, key, start, end) {
  const url = `https://api.imf.org/external/sdmx/2.1/data/${flow}/${key}?startPeriod=${start}&endPeriod=${end}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/csv" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const rows = parseCsv(text);
      const head = rows[0] || [];
      const ix = (name) => head.indexOf(name);
      const out = [];
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const v = r[ix("OBS_VALUE")];
        if (v === undefined || v === "") continue;
        const value = Number(v);
        if (!Number.isFinite(value)) continue;
        out.push({
          country: r[ix("COUNTRY")],
          counterpart: r[ix("COUNTERPART_COUNTRY")],
          value,
          period: r[ix("TIME_PERIOD")],
        });
      }
      return out;
    } catch (err) {
      if (attempt === 2) throw err;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  return [];
}

function topPairs(rows, mapPair, limit = TOP_PAIRS) {
  const merged = new Map();
  for (const r of rows) {
    const pair = mapPair(r);
    if (!pair) continue;
    const { from, to } = pair;
    if (!VALID.has(from) || !VALID.has(to) || from === to) continue;
    if (!(r.value > 0)) continue;
    const key = `${from}>${to}`;
    merged.set(key, (merged.get(key) || 0) + r.value);
  }
  return [...merged.entries()]
    .map(([k, value]) => {
      const [from, to] = k.split(">");
      return { from, to, value: Math.round(value) };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

async function main() {
  console.log(`Building capital bilateral snapshot for ${YEAR}…`);
  const pipFlow = "IMF.STA,PIP,5.0.0";
  const dipFlow = "IMF.STA,DIP,12.0.1";

  const [total, equity, debt] = await Promise.all([
    imf(pipFlow, `.A.P_F3_P_USD.S1.S1..A`, YEAR, YEAR),
    imf(pipFlow, `.A.P_F51_P_USD.S1.S1..A`, YEAR, YEAR),
    imf(pipFlow, `.A.P_F3_L_P_USD.S1.S1..A`, YEAR, YEAR),
  ]);
  console.log(`PIP rows: total ${total.length}, equity ${equity.length}, debt ${debt.length}`);

  const directIn = [];
  const directOut = [];
  for (const rep of DIP_REPORTERS) {
    try {
      const [inw, outw] = await Promise.all([
        imf(dipFlow, `${rep}..INWD_D_NETLA_FL_ALL..A`, YEAR, YEAR),
        imf(dipFlow, `${rep}..OTWD_D_NETAL_FL_ALL..A`, YEAR, YEAR),
      ]);
      for (const r of inw) if (r.counterpart !== "G001") directIn.push({ reporter: rep, counterpart: r.counterpart, value: r.value });
      for (const r of outw) if (r.counterpart !== "G001") directOut.push({ reporter: rep, counterpart: r.counterpart, value: r.value });
      console.log(`DIP ${rep}: inward ${inw.length}, outward ${outw.length}`);
    } catch (err) {
      console.warn(`DIP ${rep} failed: ${err.message}`);
    }
  }

  const snapshot = {
    generatedAt: new Date().toISOString(),
    period: YEAR,
    basis: "Reported bilateral positions (stocks), not transaction flows.",
    sources: [
      {
        name: "IMF Portfolio Investment Positions by Counterpart Economy (PIP, formerly CPIS)",
        url: "https://data.imf.org/en/datasets/IMF.STA:PIP",
        use: "Bilateral portfolio investment positions (equity and debt securities) by holder and issuer economy.",
      },
      {
        name: "IMF Direct Investment Positions by Counterpart Economy (DIP, formerly CDIS)",
        url: "https://data.imf.org/en/datasets/IMF.STA:DIP",
        use: "Bilateral direct investment positions (inward and outward) by counterpart economy for major reporters.",
      },
    ],
    methodology:
      "Largest reported bilateral positions for the selected year. Portfolio rows: reporter holds securities issued by counterpart. Direct inward rows: counterpart invests in reporter. Direct outward rows: reporter invests in counterpart. Values are USD, rounded. Only economies with a reported positive value are included.",
    limitations: [
      "Positions are end-of-period stocks, not gross flows during the year.",
      "Coverage depends on which economies report to IMF PIP and DIP. Missing reporters are not estimated.",
      "Direct investment snapshot covers 16 major reporters only; select a country for its full reported bilateral detail.",
      "Portfolio debt uses long-term debt securities (P_F3_L_P_USD); short-term debt is not included in the snapshot.",
    ],
    portfolio: {
      total: topPairs(total, (r) => ({ from: r.country, to: r.counterpart })),
      equity: topPairs(equity, (r) => ({ from: r.country, to: r.counterpart })),
      debt: topPairs(debt, (r) => ({ from: r.country, to: r.counterpart })),
    },
    direct: {
      inward: topPairs(
        directIn.map((r) => ({ country: r.counterpart, counterpart: r.reporter, value: r.value })),
        (r) => ({ from: r.country, to: r.counterpart }),
        220,
      ),
      outward: topPairs(
        directOut.map((r) => ({ country: r.reporter, counterpart: r.counterpart, value: r.value })),
        (r) => ({ from: r.country, to: r.counterpart }),
        220,
      ),
    },
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(snapshot));
  console.log(
    `Wrote ${OUT}: portfolio total ${snapshot.portfolio.total.length}, equity ${snapshot.portfolio.equity.length}, debt ${snapshot.portfolio.debt.length}, direct inward ${snapshot.direct.inward.length}, outward ${snapshot.direct.outward.length}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
