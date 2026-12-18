/**
 * Build public/data/capital-overview.json from the read-only /api/capital overview view.
 * The snapshot keeps the latest reported World Bank WDI values (2010+), sources and limits.
 * Usage: node scripts/build-capital-overview.mjs
 */
import fs from "node:fs";
import path from "node:path";
import worker from "../worker.js";

const env = { ASSETS: { fetch: async () => new Response("asset") } };
const res = await worker.fetch(new Request("https://akverse.example/api/capital?view=overview"), env);
const data = await res.json();
if (!res.ok || data.status !== "connected") {
  console.error("Overview build failed:", data && data.message);
  process.exit(1);
}
const out = path.resolve("public/data/capital-overview.json");
fs.writeFileSync(out, JSON.stringify(data));
console.log(`Wrote ${out}: year ${data.year}, latest ${data.latestYear}, ${Object.keys(data.countries || {}).length} economies`);
