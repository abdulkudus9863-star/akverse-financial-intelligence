import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../worker.js";
import { signHeaders } from "../sync/lib/auth.mjs";

/* ---------- D1 shim over in-memory SQLite with write counting ---------- */
const sqlite = new DatabaseSync(":memory:");
let writes = 0;
let writeSql = [];
let failNasdaq = false;
let variant = 0;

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
    const kind = (this.sql.trim().split(/\s+/)[0] || "").toUpperCase();
    if (["INSERT", "UPDATE", "DELETE", "REPLACE"].includes(kind)) {
      writes += Number(r.changes);
      writeSql.push(`${kind} ${this.sql.slice(0, 34).replace(/\s+/g, " ")}… +${r.changes}`);
    }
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
const resetWrites = () => {
  writes = 0;
  writeSql = [];
};

/* ---------- upstream feed fixtures ---------- */
function payload(month) {
  const [y, m] = month.split("-").map(Number);
  const dd = (d) => `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}/${y}`;
  const price = (i) => (10 + i + (variant ? 1 : 0)).toFixed(2);
  const priced = [];
  for (let i = 1; i <= 3; i++) {
    priced.push({ companyName: `Priced Co ${i}`, dealID: `P${i}`, proposedTickerSymbol: `PC${i}`, proposedExchange: "NASDAQ", proposedSharePrice: `$${price(i)}`, sharesOffered: "5000000", dollarValueOfSharesOffered: "50000000", pricedDate: dd(2 + i) });
  }
  priced.push({ companyName: "Dup Co", dealID: "DUP", proposedTickerSymbol: "DUP", proposedExchange: "NYSE", proposedSharePrice: "$12.00", sharesOffered: "4000000", dollarValueOfSharesOffered: "48000000", pricedDate: dd(5) });
  const filed = [];
  for (let i = 1; i <= 2; i++) {
    filed.push({ companyName: `Filed Co ${i}`, dealID: `F${i}`, proposedTickerSymbol: `FC${i}`, proposedExchange: "NYSE", proposedSharePrice: `$${(16 + i).toFixed(2)}`, sharesOffered: "3000000", dollarValueOfSharesOffered: "30000000", filedDate: dd(6 + i) });
  }
  filed.push({ companyName: "Dup Co", dealID: "DUP", proposedTickerSymbol: "DUP", proposedExchange: "NYSE", proposedSharePrice: "$12.00", sharesOffered: "4000000", dollarValueOfSharesOffered: "48000000", filedDate: dd(1) });
  if (variant) filed.push({ companyName: "New Co", dealID: "NEW1", proposedTickerSymbol: "NEW", proposedExchange: "NASDAQ", proposedSharePrice: "$9.00", sharesOffered: "2000000", dollarValueOfSharesOffered: "18000000", filedDate: dd(9) });
  const withdrawn = variant ? [] : [{ companyName: "Gone Co", dealID: "W1", proposedTickerSymbol: "GONE", proposedExchange: "NASDAQ", proposedSharePrice: "$8.00", sharesOffered: "1000000", dollarValueOfSharesOffered: "8000000", withdrawDate: dd(8) }];
  const upcoming = [{ companyName: "Next Co", dealID: "U1", proposedTickerSymbol: "NEXT", proposedExchange: "NASDAQ", proposedSharePrice: "$11.00", sharesOffered: "2500000", dollarValueOfSharesOffered: "27500000", expectedPriceDate: dd(20) }];
  return { upcoming: { rows: upcoming, lastUpdatedTime: "LAST UPDATED: 12/15/2026" }, priced: { rows: priced }, filed: { rows: filed }, withdrawn: { rows: withdrawn } };
}
const nseCurrent = () => [{ companyName: "Atomberg Technologies Limited", symbol: "ATOMBERG", issuePrice: "450-475", issueSize: "5000000", noOfTime: "2.5", issueType: "Book Built", issueStartDate: "09-Dec-2026", issueEndDate: "11-Dec-2026" }];
const nseUpcoming = () => [{ companyName: "Oravel Stays Limited", symbol: "PRISMOYO", issuePrice: "120-126", issueSize: "8000000", noOfTime: "-", issueType: "Book Built", issueStartDate: "11-Dec-2026", issueEndDate: "15-Dec-2026" }];
const rss = (items) => `<?xml version="1.0"?><rss><channel>${items.map((it) => `<item><title><![CDATA[${it.title}]]></title><link>${it.link}</link><pubDate>${it.pubDate}</pubDate><description><![CDATA[${it.desc || ""}]]></description></item>`).join("")}</channel></rss>`;
const secItems = [
  { title: "SEC announces IPO task force", link: "https://www.sec.gov/news/press-release/2026-1", pubDate: "Mon, 14 Dec 2026 12:00:00 GMT", desc: "IPO news" },
  { title: "SEC charges company in IPO fraud", link: "https://www.sec.gov/news/press-release/2026-2", pubDate: "Sun, 13 Dec 2026 12:00:00 GMT", desc: "IPO" },
];
const nasdaqItems = [
  { title: "Acme Corp prices IPO", link: "https://www.nasdaq.com/articles/acme-ipo", pubDate: "Mon, 14 Dec 2026 15:00:00 GMT", desc: "" },
  { title: "Beta Inc launches IPO roadshow", link: "https://www.nasdaq.com/articles/beta-ipo", pubDate: "Mon, 14 Dec 2026 10:00:00 GMT", desc: "" },
];
const jsonRes = (obj) => ({ ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => obj, text: async () => JSON.stringify(obj) });
const xmlRes = (text) => ({ ok: true, status: 200, headers: { get: () => "application/xml" }, text: async () => text, json: async () => ({}) });
const fetched = [];
globalThis.fetch = async (url) => {
  const u = String(url);
  fetched.push(u);
  if (u.startsWith("https://api.nasdaq.com/api/ipo/calendar?date=")) {
    if (failNasdaq) throw new Error("simulated Nasdaq outage");
    const month = u.slice(u.indexOf("date=") + 5);
    return jsonRes({ data: payload(month) });
  }
  if (u === "https://www.nseindia.com/market-data/all-upcoming-issues-ipo") return { ok: true, status: 200, headers: { getSetCookie: () => ["nse=abc; path=/"] }, text: async () => "<html></html>" };
  if (u.endsWith("/api/ipo-current-issue")) return jsonRes(nseCurrent());
  if (u.includes("/api/all-upcoming-issues")) return jsonRes(nseUpcoming());
  if (u.includes("news.google.com") || u.includes("bing.com/news")) return xmlRes(rss([]));
  if (u.includes("wsj") || u.includes("bbci") || u.includes("investing.com")) return xmlRes(rss([]));
  if (u.includes("sec.gov/news/pressreleases.rss")) return xmlRes(rss(secItems));
  if (u.includes("nasdaq.com/feed/rssoutbound")) return xmlRes(rss(nasdaqItems));
  throw new Error("unexpected fetch " + u);
};

const TOKEN = "test-sync-token-123";
const env = { DB, SYNC_TOKEN: TOKEN, SYNC_DAILY_WRITE_BUDGET: "5000", ASSETS: { fetch: async () => new Response("asset") } };
const BASE = "https://akverse-trading-1lvlu5.freebuff.site";

async function call(path, { headers = {}, envOverride = env } = {}) {
  const res = await worker.fetch(new Request(`${BASE}${path}`, { headers }), envOverride);
  const body = await res.json();
  return { res, body };
}
const signed = (pathAndQuery, token = TOKEN, ts = Date.now()) => signHeaders(token, { method: "GET", pathAndQuery, timestamp: ts });
const today = new Date().toISOString().slice(0, 10);

test("health endpoint is public, read-only and reports sync configuration", async () => {
  resetWrites();
  const { res, body } = await call("/api/health");
  assert.equal(res.status, 200);
  assert.equal(body.status, "ok");
  assert.equal(body.db, true);
  assert.equal(body.lowWrite, true);
  assert.equal(body.syncAuthConfigured, true);
  assert.equal(writes, 0, "health must not write");
  assert.ok(body.budget && body.budget.limit === 5000);
});

test("sync run requires credentials", async () => {
  const unauth = await call("/api/ipo?view=run&stage=calendar");
  assert.equal(unauth.res.status, 401);
  assert.equal(unauth.body.status, "unauthorized");
  const wrong = await call("/api/sync/run?stage=calendar", { headers: { "x-akverse-token": "wrong" } });
  assert.equal(wrong.res.status, 401);
  const expired = await call("/api/sync/run?stage=calendar", { headers: signed("/api/sync/run?stage=calendar", TOKEN, Date.now() - 10 * 60_000) });
  assert.equal(expired.res.status, 401, "expired signature must be rejected");
  const noSecret = { ...env, SYNC_TOKEN: "" };
  const locked = await call("/api/sync/run?stage=calendar", { headers: { "x-akverse-token": "anything" }, envOverride: noSecret });
  assert.equal(locked.res.status, 503, "missing SYNC_TOKEN locks the route");
});

test("dry run estimates writes and changes nothing", async () => {
  const path = "/api/sync/run?stage=calendar&dryRun=1";
  resetWrites();
  const { res, body } = await call(path, { headers: signed(path) });
  assert.equal(res.status, 200);
  assert.equal(body.dryRun, true);
  assert.equal(body.status, "connected");
  assert.ok(body.estimatedWrites > 0, `estimatedWrites=${body.estimatedWrites}`);
  assert.equal(body.writes, 0);
  assert.ok(Array.isArray(body.statements) && body.statements.length > 0);
  assert.equal(writes, 0, "dry run must not write to the database");
  const status = await call("/api/ipo?view=sync");
  assert.equal(status.body.counts.deals, 0, "no deals stored by a dry run");
  assert.equal(status.body.counts.logs, 0, "no logs stored by a dry run");
});

test("first calendar sync stores deals with the signed request", async () => {
  const path = "/api/ipo?view=run&stage=calendar";
  resetWrites();
  const { res, body } = await call(path, { headers: signed(path) });
  assert.equal(res.status, 200);
  assert.equal(body.status, "connected");
  assert.ok(body.writes > 0);
  assert.ok(body.budget.used <= body.budget.limit);
  const status = await call("/api/ipo?view=sync");
  assert.ok(status.body.counts.deals > 0);
  const months = status.body.months.map((m) => m.month);
  assert.ok(months.includes(body.at.slice(0, 7)), "current month stored");
  assert.ok(status.body.budget.used > 0, "budget row records used writes");
});

test("repeat sync with unchanged data makes no deal writes", async () => {
  const path = "/api/sync/run?stage=calendar";
  const before = (await call("/api/ipo?view=sync")).body.counts.deals;
  resetWrites();
  const { body } = await call(path, { headers: signed(path) });
  assert.equal(body.status, "connected");
  assert.deepEqual(body.summary, [], "nothing is due yet");
  assert.ok(writes <= 4, `only bookkeeping writes expected, got ${writes} [${writeSql.join(" ; ")}]`);
  const after = (await call("/api/ipo?view=sync")).body.counts.deals;
  assert.equal(after, before);
});

test("public calendar read is served from the database with zero writes", async () => {
  const status = (await call("/api/ipo?view=calendar&month=2026-12")).body;
  assert.equal(status.status, "connected");
  assert.equal(status.stored, true);
  fetched.length = 0;
  resetWrites();
  const read = (await call("/api/ipo?view=calendar&month=2026-12")).body;
  assert.equal(read.stored, true);
  assert.equal(fetched.length, 0, "stored month is served without an upstream call");
  assert.equal(writes, 0, "page read must not write");
});

test("public India and news reads never write; signed jobs do", async () => {
  resetWrites();
  const india = (await call("/api/ipo?view=india")).body;
  assert.equal(india.status, "connected");
  assert.ok(india.deals.length >= 2);
  assert.equal(writes, 0, "public India read must not write");
  const pathIn = "/api/sync/run?stage=india";
  resetWrites();
  const stored = (await call(pathIn, { headers: signed(pathIn) })).body;
  assert.equal(stored.status, "connected");
  assert.ok(writes > 0, "signed India job stores rows");
  resetWrites();
  const again = (await call(pathIn, { headers: signed(pathIn) })).body;
  assert.deepEqual(again.summary, [], "India job respects TTL");
  assert.ok(writes <= 6, `unchanged India job is cheap (got ${writes})`);

  resetWrites();
  const news = (await call("/api/ipo?view=news")).body;
  assert.equal(news.status, "connected");
  assert.ok(news.items.length >= 4);
  assert.equal(writes, 0, "public news read must not write");
  const pathNews = "/api/sync/run?stage=news";
  resetWrites();
  const newsStored = (await call(pathNews, { headers: signed(pathNews) })).body;
  assert.equal(newsStored.status, "connected");
  assert.ok(writes > 0, "signed news job stores rows");
});

test("a running sync holds a lease and blocks overlap", async () => {
  const now = new Date().toISOString();
  sqlite.prepare("INSERT OR REPLACE INTO ipo_sync_state (key, value, updated_at) VALUES (?, ?, ?)").run("lock:news", JSON.stringify({ stage: "news", at: now }), now);
  const path = "/api/sync/run?stage=news";
  resetWrites();
  const { body } = await call(path, { headers: signed(path) });
  assert.equal(body.status, "busy");
  assert.equal(writes, 0, "a blocked run writes nothing");
  sqlite.prepare("DELETE FROM ipo_sync_state WHERE key = ?").run("lock:news");
});

test("write budget stops a run before the limit", async () => {
  const used = (await call("/api/sync/status")).body.budget.used;
  const tight = { ...env, SYNC_DAILY_WRITE_BUDGET: String(used + 2) };
  const path = "/api/sync/run?stage=calendar";
  resetWrites();
  const exhausted = (await call(path, { headers: signed(path), envOverride: tight })).body;
  assert.equal(exhausted.status, "budget-exhausted");
  assert.equal(writes, 0, "no writes when the daily budget is used up");

  // Force a change that needs many writes, with a small budget left.
  variant = 1;
  sqlite.prepare("UPDATE ipo_sync_state SET value = ? WHERE key = ?").run(JSON.stringify({ status: "connected", fetchedAt: "2026-01-01T00:00:00.000Z" }), `month:${new Date().toISOString().slice(0, 7)}`);
  await call("/api/sync/status");
  sqlite.prepare("INSERT OR REPLACE INTO ipo_sync_state (key, value, updated_at) VALUES (?, ?, ?)").run(`budget:${today}`, JSON.stringify({ day: today, writes: 0 }), new Date().toISOString());
  const small = { ...env, SYNC_DAILY_WRITE_BUDGET: "8", SYNC_MAX_WRITES_PER_RUN: "300" };
  resetWrites();
  const stopped = (await call(path, { headers: signed(path), envOverride: small })).body;
  assert.equal(stopped.status, "connected");
  assert.ok(stopped.writes <= 8, `writes=${stopped.writes} must stay within limit 8`);
  assert.ok(stopped.budget.used <= 8, `budget used=${stopped.budget.used} must stay within limit 8`);
  assert.ok(stopped.summary.some((s) => /stopped by write budget/.test(s)), `summary=${stopped.summary.join(" | ")}`);
  variant = 0;
});

test("incremental sync writes only changed rows", async () => {
  // Restore a normal budget and make December due again.
  sqlite.prepare("INSERT OR REPLACE INTO ipo_sync_state (key, value, updated_at) VALUES (?, ?, ?)").run(`budget:${today}`, JSON.stringify({ day: today, writes: 0 }), new Date().toISOString());
  const month = new Date().toISOString().slice(0, 7);
  sqlite.prepare("UPDATE ipo_sync_state SET value = ? WHERE key = ?").run(JSON.stringify({ status: "connected", fetchedAt: "2026-01-01T00:00:00.000Z" }), `month:${month}`);
  const before = (await call("/api/ipo?view=calendar&month=" + month)).body.deals.length;
  variant = 1;
  resetWrites();
  const path = "/api/sync/run?stage=calendar";
  const body = (await call(path, { headers: signed(path) })).body;
  assert.ok(body.summary.some((s) => /changed/.test(s)), `summary=${body.summary.join(" | ")}`);
  const after = (await call("/api/ipo?view=calendar&month=" + month)).body;
  assert.ok(after.deals.some((d) => d.id === "us-NEW1"), "new deal added");
  assert.ok(!after.deals.some((d) => d.id === "us-W1"), "withdrawn deal removed");
  assert.ok(after.deals.some((d) => d.id === "us-P1" && d.priceLow === 12), "changed price applied");
  assert.ok(before >= 8);
  variant = 0;
});

test("sync status and health expose last success times", async () => {
  const status = (await call("/api/sync/status")).body;
  assert.equal(status.lowWrite, true);
  assert.ok(status.cron && status.cron.lastRun);
  assert.ok(status.lastSuccess.news && status.lastSuccess.news.fetchedAt);
  const health = (await call("/api/health")).body;
  assert.ok(health.lastSuccess.ipoCalendar, "calendar last success recorded");
  assert.ok(health.lastSuccess.ipoIndia, "india last success recorded");
  assert.ok(health.lastSuccess.ipoNews, "news last success recorded");
});

test("rate limiting answers 429 on the sync route", async () => {
  let got = 0;
  let blocked = false;
  for (let i = 0; i < 45; i++) {
    const res = await worker.fetch(new Request(`${BASE}/api/sync/run?stage=calendar`, { headers: { "cf-connecting-ip": "203.0.113.9" } }), env);
    got = res.status;
    if (res.status === 429) {
      blocked = true;
      break;
    }
  }
  assert.equal(blocked, true, `expected 429, last status ${got}`);
});
