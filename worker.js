/**
 * AKVERSE TRADING — site Worker.
 *
 * Serves the built assets, and exposes three same-origin, read-only API routes
 * that proxy public sources which do not send browser CORS headers:
 *
 *   GET /api/news      RSS feeds (BBC, WSJ, Cointelegraph, OilPrice, central banks)
 *   GET /api/market    Yahoo Finance chart meta for whitelisted symbols
 *   GET /api/history   Yahoo Finance daily closes for whitelisted symbols
 *   GET /api/calendar  This week + next week economic calendar (ForexFactory feed)
 *   GET /api/wb        World Bank historical indicators (1960 → latest)
 *   GET /api/ipo       Global IPO Tracker (calendar, India issues, overview, prices, SEC filings, news)
 *
 * No secret is used. Every payload carries its source and fetch time, and a
 * failed upstream call is reported as unavailable instead of being invented.
 */

import { createIpoIntel } from "./ipoWorker.js";
import { createCapitalIntel } from "./capitalWorker.js";


const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";

const FEEDS = [
  {
    id: "bbc-business",
    name: "BBC Business",
    publisher: "BBC News",
    url: "https://feeds.bbci.co.uk/news/business/rss.xml",
    category: "markets",
    region: "Global",
  },
  {
    id: "wsj-markets",
    name: "WSJ Markets",
    publisher: "The Wall Street Journal",
    url: "https://feeds.a.dj.com/rss/RSSMarketsMain.xml",
    category: "markets",
    region: "Global",
  },
  {
    id: "cointelegraph",
    name: "Cointelegraph",
    publisher: "Cointelegraph",
    url: "https://cointelegraph.com/rss",
    category: "crypto",
    region: "Global",
  },
  {
    id: "oilprice",
    name: "OilPrice.com",
    publisher: "OilPrice.com",
    url: "https://oilprice.com/rss/main",
    category: "commodities",
    region: "Global",
  },
  {
    id: "investing-forex",
    name: "Investing.com Forex",
    publisher: "Investing.com",
    url: "https://www.investing.com/rss/news_25.rss",
    category: "forex",
    region: "Global",
  },
  {
    id: "fed",
    name: "Federal Reserve",
    publisher: "Federal Reserve",
    url: "https://www.federalreserve.gov/feeds/press_all.xml",
    category: "central-banks",
    region: "United States",
  },
  {
    id: "ecb",
    name: "European Central Bank",
    publisher: "European Central Bank",
    url: "https://www.ecb.europa.eu/rss/press.html",
    category: "central-banks",
    region: "Euro area",
  },
  {
    id: "boe",
    name: "Bank of England",
    publisher: "Bank of England",
    url: "https://www.bankofengland.co.uk/rss/news",
    category: "central-banks",
    region: "United Kingdom",
  },
  {
    id: "rbi",
    name: "Reserve Bank of India",
    publisher: "Reserve Bank of India",
    url: "https://www.rbi.org.in/pressreleases_rss.xml",
    category: "central-banks",
    region: "India",
  },
];

const REGION_HINTS = [
  ["united states", ["united states", "u.s.", "us ", "fed ", "federal reserve", "wall street", "nasdaq", "dow ", "s&p"]],
  ["India", ["india", "rbi", "rupee", "nifty", "sensex", "mumbai"]],
  ["United Kingdom", ["uk ", "u.k.", "britain", "british", "london", "bank of england", "ftse", "pound sterling"]],
  ["Japan", ["japan", "boj", "bank of japan", "yen", "nikkei", "tokyo"]],
  ["China", ["china", "chinese", "pboc", "yuan", "renminbi", "shanghai", "hong kong"]],
  ["Euro area", ["euro area", "eurozone", "ecb", "germany", "france", "italy", "spain", "dax", "euro "]],
  ["Australia", ["australia", "rba", "asx", "sydney", "aussie dollar"]],
  ["Canada", ["canada", "bank of canada", "loonie", "toronto", "tsx"]],
  ["Switzerland", ["switzerland", "swiss", "snb", "franc", "zurich"]],
  ["Singapore", ["singapore", "mas ", "straits times"]],
  ["South Korea", ["korea", "kospi", "won "]],
  ["United Arab Emirates", ["uae", "dubai", "abu dhabi", "emirati"]],
];

const ALLOWED_SYMBOLS = new Set([
  "GC=F",
  "SI=F",
  "CL=F",
  "BZ=F",
  "NG=F",
  "HG=F",
  "PL=F",
  "ES=F",
  "NQ=F",
  "YM=F",
  "^GSPC",
  "^IXIC",
  "^DJI",
  "^FTSE",
  "^GDAXI",
  "^N225",
  "^HSI",
  "^NSEI",
  "^BSESN",
  "^KS11",
  "^AXJO",
  "^GSPTSE",
  "EURUSD=X",
  "GBPUSD=X",
  "JPY=X",
  "INR=X",
  "BTC-USD",
  "ETH-USD",
]);

const memoryCache = new Map();
const rateBuckets = new Map();

/** Small per-isolate fixed-window limiter. Enough to stop runaway loops and basic abuse. */
function rateLimit(request, url, limit, windowMs) {
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "local";
  const now = Date.now();
  const key = `${ip}|${url.pathname}|${Math.floor(now / windowMs)}`;
  const n = (rateBuckets.get(key) || 0) + 1;
  rateBuckets.set(key, n);
  if (rateBuckets.size > 4000) {
    for (const k of rateBuckets.keys()) {
      if (rateBuckets.size <= 2000) break;
      rateBuckets.delete(k);
    }
  }
  return n <= limit;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=120",
      "x-akverse-source": "public-data-proxy",
    },
  });
}

async function cachedJson(key, ttlMs, force, producer) {
  const now = Date.now();
  if (!force) {
    const hit = memoryCache.get(key);
    if (hit && now - hit.at < ttlMs) return hit.value;
  }
  let cache = null;
  try {
    cache = typeof caches !== "undefined" ? caches.default : null;
  } catch {
    cache = null;
  }
  const cacheKey = new Request(`https://akverse.local/cache/${key}`, { method: "GET" });
  if (!force && cache) {
    try {
      const found = await cache.match(cacheKey);
      if (found) {
        const value = await found.json();
        memoryCache.set(key, { at: now, value });
        return value;
      }
    } catch {
      /* cache is optional */
    }
  }
  const value = await producer();
  memoryCache.set(key, { at: Date.now(), value });
  if (cache) {
    try {
      await cache.put(
        cacheKey,
        new Response(JSON.stringify(value), {
          headers: { "content-type": "application/json", "cache-control": `public, max-age=${Math.round(ttlMs / 1000)}` },
        }),
      );
    } catch {
      /* cache is optional */
    }
  }
  return value;
}

async function fetchText(url, ms = 9000, extra = null) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "user-agent": UA,
        accept: "application/rss+xml, application/xml, application/json, text/csv, */*",
        ...(extra || {}),
      },
      redirect: "follow",
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, ms = 9000, extra = null) {
  return JSON.parse(await fetchText(url, ms, extra));
}

/* ------------------------------------------------------------------ */
/* RSS / Atom parsing                                                  */
/* ------------------------------------------------------------------ */

function decodeEntities(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function stripHtml(s) {
  return decodeEntities(s).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function tagValue(xml, names) {
  for (const name of names) {
    const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
    if (m && m[1].trim()) return decodeEntities(m[1]).trim();
  }
  return "";
}

function linkValue(xml) {
  const direct = xml.match(/<link(?:\s[^>]*)?>([\s\S]*?)<\/link>/i);
  if (direct && direct[1].trim() && !direct[1].includes("<")) return decodeEntities(direct[1]).trim();
  const atom = xml.match(/<link[^>]+href=["']([^"']+)["']/i);
  if (atom) return decodeEntities(atom[1]).trim();
  const guid = tagValue(xml, ["guid", "id"]);
  return /^https?:\/\//.test(guid) ? guid : "";
}

function parseFeed(xml) {
  const blocks = xml.match(/<(item|entry)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi) || [];
  const out = [];
  for (const block of blocks) {
    const title = stripHtml(tagValue(block, ["title"]));
    const link = linkValue(block);
    if (!title || !link || !/^https?:\/\//.test(link)) continue;
    const rawDate = tagValue(block, ["pubDate", "published", "updated", "dc:date"]);
    const time = rawDate ? Date.parse(rawDate) : NaN;
    out.push({
      title: title.slice(0, 220),
      link,
      published: Number.isFinite(time) ? new Date(time).toISOString() : "",
    });
  }
  return out;
}

function inferRegion(title, fallback) {
  const hay = ` ${title.toLowerCase()} `;
  for (const [region, hints] of REGION_HINTS) {
    if (hints.some((h) => hay.includes(h))) return region;
  }
  return fallback;
}

async function loadNews(force) {
  return cachedJson("news-v1", 8 * 60_000, force, async () => {
    const results = await Promise.allSettled(
      FEEDS.map(async (feed) => ({ feed, items: parseFeed(await fetchText(feed.url)) })),
    );
    const items = [];
    const sources = [];
    const seen = new Set();
    results.forEach((r, i) => {
      const feed = FEEDS[i];
      if (r.status !== "fulfilled") {
        sources.push({ id: feed.id, name: feed.name, publisher: feed.publisher, url: feed.url, count: 0, status: "unavailable" });
        return;
      }
      let count = 0;
      for (const item of r.value.items.slice(0, 40)) {
        if (seen.has(item.link)) continue;
        seen.add(item.link);
        count += 1;
        items.push({
          id: `${feed.id}:${items.length}`,
          title: item.title,
          link: item.link,
          publisher: feed.publisher,
          published: item.published,
          category: feed.category,
          region: inferRegion(item.title, feed.region),
          source: feed.name,
        });
      }
      sources.push({ id: feed.id, name: feed.name, publisher: feed.publisher, url: feed.url, count, status: "connected" });
    });
    items.sort((a, b) => Date.parse(b.published || "0") - Date.parse(a.published || "0"));
    return {
      status: sources.some((s) => s.status === "connected") ? "connected" : "unavailable",
      fetchedAt: new Date().toISOString(),
      sources,
      items: items.slice(0, 160),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Market data                                                         */
/* ------------------------------------------------------------------ */

function yahooSymbol(symbol) {
  return encodeURIComponent(symbol);
}

function toNumber(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function parseChart(payload, symbol) {
  const result = payload && payload.chart && payload.chart.result && payload.chart.result[0];
  if (!result) throw new Error("no chart result");
  const meta = result.meta || {};
  const price = toNumber(meta.regularMarketPrice);
  if (price === null) throw new Error("no price");
  const prev = toNumber(meta.chartPreviousClose) ?? toNumber(meta.previousClose);
  const series = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
  const closes = (series.close || []).filter((n) => typeof n === "number" && Number.isFinite(n));
  const highs = (series.high || []).filter((n) => typeof n === "number" && Number.isFinite(n));
  const lows = (series.low || []).filter((n) => typeof n === "number" && Number.isFinite(n));
  const change = prev !== null ? price - prev : toNumber(meta.regularMarketChange) ?? null;
  const changePct =
    change !== null && prev ? (change / prev) * 100 : toNumber(meta.regularMarketChangePercent) ?? null;
  return {
    symbol,
    price,
    previous: prev,
    change,
    changePct,
    dayHigh: toNumber(meta.regularMarketDayHigh) ?? (highs.length ? highs[highs.length - 1] : null),
    dayLow: toNumber(meta.regularMarketDayLow) ?? (lows.length ? lows[lows.length - 1] : null),
    currency: meta.currency || "",
    exchange: meta.fullExchangeName || meta.exchangeName || "",
    instrumentType: meta.instrumentType || "",
    timeZone: meta.exchangeTimezoneName || "",
    updated: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : "",
    lastClose: closes.length ? closes[closes.length - 1] : null,
  };
}

async function loadMarket(symbols) {
  const rows = await Promise.allSettled(
    symbols.map(async (symbol) => {
      const payload = await fetchJson(
        `https://query1.finance.yahoo.com/v8/finance/chart/${yahooSymbol(symbol)}?range=5d&interval=1d`,
      );
      return parseChart(payload, symbol);
    }),
  );
  const quotes = [];
  rows.forEach((r, i) => {
    if (r.status === "fulfilled") quotes.push(r.value);
    else quotes.push({ symbol: symbols[i], price: null, status: "unavailable" });
  });
  return {
    status: quotes.some((q) => q.price !== null) ? "connected" : "unavailable",
    fetchedAt: new Date().toISOString(),
    source: "Yahoo Finance chart API",
    quotes,
  };
}

async function loadHistory(symbol, range, interval) {
  const payload = await fetchJson(
    `https://query1.finance.yahoo.com/v8/finance/chart/${yahooSymbol(symbol)}?range=${encodeURIComponent(
      range,
    )}&interval=${encodeURIComponent(interval)}`,
  );
  const result = payload && payload.chart && payload.chart.result && payload.chart.result[0];
  if (!result) throw new Error("no chart result");
  const stamps = result.timestamp || [];
  const closes = (result.indicators && result.indicators.quote && result.indicators.quote[0] && result.indicators.quote[0].close) || [];
  const points = [];
  for (let i = 0; i < stamps.length; i++) {
    const close = toNumber(closes[i]);
    if (close === null) continue;
    points.push({ t: new Date(stamps[i] * 1000).toISOString(), close });
  }
  return {
    status: points.length > 1 ? "connected" : "unavailable",
    fetchedAt: new Date().toISOString(),
    source: "Yahoo Finance chart API",
    symbol,
    range,
    interval,
    currency: (result.meta && result.meta.currency) || "",
    exchange: (result.meta && result.meta.fullExchangeName) || "",
    points,
  };
}

/* ------------------------------------------------------------------ */
/* Economic calendar                                                   */
/* ------------------------------------------------------------------ */

async function tvCalendar() {
  const now = Date.now();
  const from = new Date(now - 2 * 86_400_000).toISOString();
  const to = new Date(now + 9 * 86_400_000).toISOString();
  const countries =
    "US,GB,EU,DE,FR,IT,ES,JP,CN,IN,CA,AU,CH,SG,KR,AE,HK,NZ,BR,MX,ZA,SA,TR,ID,MY,TH,PH,VN";
  const url = `https://economic-calendar.tradingview.com/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(
    to,
  )}&countries=${countries}`;
  const data = await fetchJson(url, 12000, {
    origin: "https://www.tradingview.com",
    referer: "https://www.tradingview.com/",
  });
  if (!data || !Array.isArray(data.result)) throw new Error("Unexpected calendar payload");
  const events = [];
  for (const raw of data.result) {
    if (!raw || !raw.title || !raw.date) continue;
    const importance = Number(raw.importance);
    const impact = importance >= 1 ? "High" : importance === 0 ? "Medium" : "Low";
    const value = (v) => (v === null || v === undefined || v === "" ? "" : String(v));
    events.push({
      title: String(raw.title).slice(0, 180),
      currency: String(raw.currency || raw.country || "").toUpperCase(),
      country: String(raw.country || "").toUpperCase(),
      date: new Date(raw.date).toISOString(),
      impact,
      previous: value(raw.previous),
      forecast: value(raw.forecast),
      actual: value(raw.actual),
      unit: value(raw.unit),
      source: String(raw.source || "TradingView"),
      sourceUrl: String(raw.source_url || ""),
    });
  }
  if (!events.length) throw new Error("Empty calendar");
  events.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return events;
}

async function ffCalendar() {
  const direct = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
  const urls = [direct, `https://r.jina.ai/${direct}`];
  const readFeed = async (url) => {
    const text = await fetchText(url, 10000);
    try {
      return JSON.parse(text);
    } catch {
      const start = text.indexOf("[");
      const end = text.lastIndexOf("]");
      if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1));
      throw new Error("Not a JSON calendar");
    }
  };
  const results = await Promise.allSettled(urls.map((u) => readFeed(u)));
  const events = [];
  const seen = new Set();
  results.forEach((r) => {
    if (r.status !== "fulfilled" || !Array.isArray(r.value)) return;
    for (const raw of r.value) {
      if (!raw || !raw.title || !raw.date) continue;
      const key = `${raw.title}|${raw.date}|${raw.country || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const impact = String(raw.impact || "").toLowerCase();
      events.push({
        title: String(raw.title).slice(0, 180),
        currency: String(raw.country || "").toUpperCase(),
        country: "",
        date: new Date(raw.date).toISOString(),
        impact: impact === "high" ? "High" : impact === "medium" ? "Medium" : "Low",
        previous: raw.previous == null ? "" : String(raw.previous),
        forecast: raw.forecast == null ? "" : String(raw.forecast),
        actual: raw.actual == null ? "" : String(raw.actual),
        unit: "",
        source: "ForexFactory",
        sourceUrl: "https://www.forexfactory.com/calendar",
      });
    }
  });
  if (!events.length) throw new Error("No fallback calendar events");
  events.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return events;
}

/* ------------------------------------------------------------------ */
/* Historical economy — World Bank Open Data                           */
/* ------------------------------------------------------------------ */

// Only these World Bank indicators are proxied. Units and notes live in the app.
const WB_INDICATORS = new Set([
  "NY.GDP.MKTP.CD",
  "NY.GDP.MKTP.KD",
  "NY.GDP.MKTP.KD.ZG",
  "NY.GDP.PCAP.CD",
  "NY.GDP.PCAP.KD.ZG",
  "FP.CPI.TOTL.ZG",
  "NY.GDP.DEFL.KD.ZG",
  "SL.UEM.TOTL.ZS",
  "SL.TLF.CACT.ZS",
  "SL.EMP.TOTL.SP.ZS",
  "GC.REV.XGRT.GD.ZS",
  "GC.XPN.TOTL.GD.ZS",
  "GC.DOD.TOTL.GD.ZS",
  "FR.INR.LEND",
  "FR.INR.DPST",
  "FR.INR.RINR",
  "NE.EXP.GNFS.CD",
  "NE.IMP.GNFS.CD",
  "NE.TRD.GNFS.ZS",
  "SP.POP.TOTL",
  "SP.POP.GROW",
  "SP.URB.TOTL.IN.ZS",
  "SP.URB.TOTL",
  "SP.DYN.LE00.IN",
  "NY.GDP.PCAP.PP.CD",
  "SI.POV.DDAY",
  "SE.SEC.ENRR",
  "HD.HCI.OVRL",
]);

async function wbMeta() {
  return cachedJson("wb-meta-v1", 24 * 3600_000, false, async () => {
    const payload = await fetchJson("https://api.worldbank.org/v2/country?format=json&per_page=400");
    const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
    const countries = rows
      .filter((r) => r && typeof r.id === "string" && r.id.length === 3 && r.region && r.region.value !== "Aggregates")
      .map((r) => ({
        iso3: r.id,
        iso2: r.iso2Code || "",
        name: r.name,
        region: (r.region && r.region.value ? r.region.value : "").trim(),
        income: (r.incomeLevel && r.incomeLevel.value) || "",
        capital: r.capitalCity || "",
        lat: Number.isFinite(Number(r.latitude)) && r.latitude !== "" ? Number(r.latitude) : null,
        lon: Number.isFinite(Number(r.longitude)) && r.longitude !== "" ? Number(r.longitude) : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      status: countries.length ? "connected" : "unavailable",
      fetchedAt: new Date().toISOString(),
      source: "World Bank Open Data · country metadata",
      countries,
    };
  });
}

function wbRows(payload) {
  const meta = Array.isArray(payload) && payload[0] && !Array.isArray(payload[0]) ? payload[0] : null;
  const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
  return { meta, rows };
}

async function wbFetch(url) {
  let last = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await fetchJson(url, 12000);
    } catch (err) {
      last = err;
      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
  throw last || new Error("World Bank request failed");
}

async function wbSeries(iso3, indicator) {
  return cachedJson(`wb-series:${iso3}:${indicator}`, 6 * 3600_000, false, async () => {
    const payload = await wbFetch(
      `https://api.worldbank.org/v2/country/${iso3}/indicator/${indicator}?format=json&per_page=100&date=1960:2026`,
    );
    const { meta, rows } = wbRows(payload);
    const points = rows
      .filter((r) => r && r.value !== null && r.value !== undefined && Number.isFinite(Number(r.value)))
      .map((r) => ({
        year: Number(r.date),
        value: Number(r.value),
        ...(r.obs_status ? { obs: String(r.obs_status) } : {}),
      }))
      .sort((a, b) => a.year - b.year);
    return {
      status: "connected",
      indicator,
      name: (rows[0] && rows[0].indicator && rows[0].indicator.value) || indicator,
      points,
      available: points.length > 0,
      lastUpdated: (meta && meta.lastupdated) || "",
      fetchedAt: new Date().toISOString(),
      source: "World Bank Open Data · World Development Indicators",
    };
  });
}

function normalizeWbPoints(rows, id) {
  return rows
    .filter((r) => r && Number.isFinite(Number(r.date)) && r.value !== null && r.value !== undefined && Number.isFinite(Number(r.value)))
    .map((r) => ({ year: Number(r.date), value: Number(r.value), ...(r.obs_status ? { obs: String(r.obs_status) } : {}) }))
    .sort((a, b) => a.year - b.year);
}

/** One World Bank call for all indicators of one country (source 2 = WDI). */
async function wbMulti(iso3) {
  const ids = [...WB_INDICATORS];
  const url = `https://api.worldbank.org/v2/country/${iso3}/indicator/${ids.join(";")}?source=2&format=json&per_page=5000&date=1960:2026`;
  const payload = await fetchJson(url, 9000);
  const meta = Array.isArray(payload) && payload[0] && !Array.isArray(payload[0]) ? payload[0] : null;
  const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
  if (!rows.length) throw new Error("empty multi-indicator payload");
  const grouped = {};
  const names = {};
  for (const row of rows) {
    const id = row && row.indicator && row.indicator.id;
    if (!id || !WB_INDICATORS.has(id)) continue;
    if (!grouped[id]) {
      grouped[id] = [];
      names[id] = row.indicator.value || id;
    }
    grouped[id].push(row);
  }
  const series = {};
  let answered = 0;
  for (const id of ids) {
    if (!grouped[id]) continue;
    const points = normalizeWbPoints(grouped[id], id);
    series[id] = {
      status: "connected",
      indicator: id,
      name: names[id] || id,
      points,
      available: points.length > 0,
      lastUpdated: (meta && meta.lastupdated) || "",
      fetchedAt: new Date().toISOString(),
      source: "World Bank Open Data · World Development Indicators",
    };
    answered += 1;
  }
  if (!answered) throw new Error("no supported indicators in payload");
  return {
    status: "connected",
    country: iso3,
    source: "World Bank Open Data · World Development Indicators",
    fetchedAt: new Date().toISOString(),
    lastUpdated: (meta && meta.lastupdated) || "",
    failed: ids.length - answered,
    series,
  };
}

/** Fallback mirror: DBnomics copies WDI and accepts many indicators at once. */
async function wbFromDbnomics(iso3) {
  const ids = [...WB_INDICATORS];
  const dimensions = encodeURIComponent(JSON.stringify({ country: [iso3], indicator: ids }));
  const payload = await fetchJson(
    `https://api.db.nomics.world/v22/series/WB/WDI?dimensions=${dimensions}&observations=1`,
    20000,
  );
  const docs = payload && payload.series && Array.isArray(payload.series.docs) ? payload.series.docs : [];
  if (!docs.length) throw new Error("empty mirror payload");
  const series = {};
  let lastUpdated = "";
  for (const doc of docs) {
    const id = doc && doc.dimensions && doc.dimensions.indicator;
    if (!id || !WB_INDICATORS.has(id)) continue;
    const periods = doc.period || [];
    const values = doc.value || [];
    const rows = [];
    for (let i = 0; i < periods.length; i++) {
      if (values[i] === null || values[i] === undefined || !Number.isFinite(Number(values[i]))) continue;
      rows.push({ date: periods[i], value: Number(values[i]) });
    }
    const points = normalizeWbPoints(rows, id);
    series[id] = {
      status: "connected",
      indicator: id,
      name: id,
      points,
      available: points.length > 0,
      lastUpdated: (doc.indexed_at || "").slice(0, 10),
      fetchedAt: new Date().toISOString(),
      source: "DBnomics mirror of World Bank WDI",
    };
    if (doc.indexed_at && doc.indexed_at > lastUpdated) lastUpdated = doc.indexed_at.slice(0, 10);
  }
  if (!Object.keys(series).length) throw new Error("no mirror series");
  return {
    status: "connected",
    country: iso3,
    source: "DBnomics mirror of World Bank World Development Indicators",
    fetchedAt: new Date().toISOString(),
    lastUpdated,
    failed: 0,
    series,
  };
}

const TOPUP_INDICATORS = [
  "NY.GDP.MKTP.CD",
  "NY.GDP.MKTP.KD.ZG",
  "FP.CPI.TOTL.ZG",
  "SL.UEM.TOTL.ZS",
  "SP.POP.TOTL",
  "SP.DYN.LE00.IN",
];

/** Add the newest years for six headline indicators. Each call fails fast. */
async function wbTopUp(iso3, bundle) {
  let merged = 0;
  for (const id of TOPUP_INDICATORS) {
    try {
      const payload = await fetchJson(
        `https://api.worldbank.org/v2/country/${iso3}/indicator/${id}?format=json&per_page=100&date=1960:2026`,
        7000,
      );
      const { meta, rows } = wbRows(payload);
      const fresh = normalizeWbPoints(rows, id);
      if (!fresh.length) continue;
      const existing = bundle.series[id];
      const byYear = new Map((existing ? existing.points : []).map((p) => [p.year, p]));
      for (const p of fresh) byYear.set(p.year, p);
      bundle.series[id] = {
        status: "connected",
        indicator: id,
        name: (rows[0] && rows[0].indicator && rows[0].indicator.value) || (existing && existing.name) || id,
        points: [...byYear.values()].sort((a, b) => a.year - b.year),
        available: true,
        lastUpdated: (meta && meta.lastupdated) || (existing && existing.lastUpdated) || "",
        fetchedAt: new Date().toISOString(),
        source: "World Bank Open Data · World Development Indicators",
      };
      if (meta && meta.lastupdated > bundle.lastUpdated) bundle.lastUpdated = meta.lastupdated;
      merged += 1;
    } catch {
      /* a failed top-up leaves the mirror value in place */
    }
  }
  if (merged) {
    bundle.source = "World Bank WDI (DBnomics mirror) with World Bank top-up";
    bundle.note = `${merged} headline series topped up from the World Bank API.`;
  }
  return bundle;
}

async function wbBundle(iso3) {
  return cachedJson(`wb-bundle:${iso3}`, 6 * 3600_000, false, async () => {
    // The mirror answers reliably and covers 1960 onward. Six headline
    // indicators are then topped up from the current API when it answers.
    try {
      const mirror = await wbFromDbnomics(iso3);
      return await wbTopUp(iso3, mirror);
    } catch {
      try {
        return await wbMulti(iso3);
      } catch {
        /* fall through to individual series */
      }
    }
    const ids = [...WB_INDICATORS];
    const series = {};
    let lastUpdated = "";
    let answered = 0;
    let failed = 0;
    const queue = ids.slice();
    const worker = async () => {
      while (queue.length) {
        const id = queue.shift();
        if (!id) return;
        try {
          const row = await wbSeries(iso3, id);
          series[id] = row;
          answered += 1;
          if (row.lastUpdated && row.lastUpdated > lastUpdated) lastUpdated = row.lastUpdated;
        } catch {
          failed += 1;
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
    };
    await Promise.all([1, 2].map(() => worker()));
    return {
      status: answered ? "connected" : "unavailable",
      country: iso3,
      source: "World Bank Open Data · World Development Indicators",
      fetchedAt: new Date().toISOString(),
      lastUpdated,
      failed,
      series,
    };
  });
}

async function wbMap(indicator, year) {
  return cachedJson(`wb-map:${indicator}:${year}`, 24 * 3600_000, false, async () => {
    const payload = await fetchJson(
      `https://api.worldbank.org/v2/country/all/indicator/${indicator}?format=json&per_page=20000&date=${year}`,
    );
    const { meta, rows } = wbRows(payload);
    const values = {};
    const observed = {};
    for (const r of rows) {
      if (!r || !r.countryiso3code || r.value === null || r.value === undefined) continue;
      if (!Number.isFinite(Number(r.value))) continue;
      values[r.countryiso3code] = Number(r.value);
      observed[r.countryiso3code] = Number(r.date);
    }
    return {
      status: Object.keys(values).length ? "connected" : "unavailable",
      indicator,
      year,
      values,
      observed,
      lastUpdated: (meta && meta.lastupdated) || "",
      fetchedAt: new Date().toISOString(),
      source: "World Bank Open Data · World Development Indicators",
    };
  });
}

async function loadCalendar(force) {
  // Short cache: the intelligence desk refreshes every 60 seconds so actual figures appear soon after release.
  return cachedJson("calendar-v4", 2 * 60_000, force, async () => {
    let events = [];
    let source = "TradingView economic calendar";
    let sourceUrl = "https://www.tradingview.com/economic-calendar/";
    let errors = [];
    try {
      events = await tvCalendar();
    } catch (err) {
      errors.push(String((err && err.message) || err));
      try {
        events = await ffCalendar();
        source = "ForexFactory weekly calendar feed (faireconomy.media)";
        sourceUrl = "https://www.forexfactory.com/calendar";
      } catch (err2) {
        errors.push(String((err2 && err2.message) || err2));
      }
    }
    return {
      status: events.length ? "connected" : "unavailable",
      fetchedAt: new Date().toISOString(),
      source,
      sourceUrl,
      errors,
      events: events.slice(0, 600),
    };
  });
}

/* ------------------------------------------------------------------ */
/* GLOBAL IPO TRACKER                                                  */
/* ------------------------------------------------------------------ */

const SEC_UA = "AKVERSE GLOBAL research contact@akverse.example";
const IPO_SOURCE = "Nasdaq IPO calendar (EDGAR Online data)";
const IPO_SOURCE_URL = "https://www.nasdaq.com/market-activity/ipos";
const NSE_SOURCE = "NSE India — current and forthcoming IPO issues";
const NSE_SOURCE_URL = "https://www.nseindia.com/market-data/all-upcoming-issues-ipo";

function parseHumanNumber(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).replace(/[^0-9.\-]/g, "");
  if (!s || s === "-" || s === ".") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function usDateToIso(value) {
  const m = String(value || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return "";
  return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

function normalizeExchange(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^nasdaq/i.test(s)) return "NASDAQ";
  if (/^nyse american/i.test(s)) return "NYSE American";
  if (/^nyse/i.test(s)) return "NYSE";
  if (/cboe/i.test(s)) return "Cboe";
  return s;
}

function ipoDealFromNasdaq(row, bucket) {
  if (!row || !row.companyName) return null;
  const exchange = normalizeExchange(row.proposedExchange);
  const price = parseHumanNumber(row.proposedSharePrice);
  const bandNums = String(row.proposedSharePrice || "").match(/\d+(?:\.\d+)?/g) || [];
  const priceLow = price !== null ? price : bandNums.length ? Number(bandNums[0]) : null;
  const priceHigh = price !== null ? price : bandNums.length ? Number(bandNums[bandNums.length - 1]) : null;
  const shares = parseHumanNumber(row.sharesOffered);
  const offerValue = parseHumanNumber(row.dollarValueOfSharesOffered);
  const filedDate = usDateToIso(row.filedDate);
  const pricedDate = usDateToIso(row.pricedDate);
  const withdrawDate = usDateToIso(row.withdrawDate);
  const expectedDate = usDateToIso(row.expectedPriceDate);
  let status = "filed";
  let phase = "FILED";
  if (bucket === "priced") {
    status = "listed";
    phase = "LISTED";
  } else if (bucket === "upcoming") {
    status = "upcoming";
    phase = "EXPECTED PRICE";
  } else if (bucket === "withdrawn") {
    status = "withdrawn";
    phase = "WITHDRAWN";
  }
  return {
    id: `us-${row.dealID || `${row.proposedTickerSymbol || "deal"}-${pricedDate || filedDate || withdrawDate || expectedDate}`}`,
    name: String(row.companyName).trim(),
    ticker: row.proposedTickerSymbol ? String(row.proposedTickerSymbol).trim().toUpperCase() : "",
    exchange,
    country: "United States",
    countryIso: "USA",
    countryIso2: "US",
    market: "United States · Nasdaq calendar",
    currency: "USD",
    status,
    phase,
    priceLow,
    priceHigh,
    priceText: priceLow !== null ? (priceHigh !== null && priceHigh !== priceLow ? `$${priceLow.toFixed(2)} – $${priceHigh.toFixed(2)}` : `$${priceLow.toFixed(2)}`) : "Not yet set",
    shares,
    offerValue,
    offerValueEstimated: false,
    filedDate,
    pricedDate,
    withdrawDate,
    expectedDate,
    confirmed: bucket === "priced" || bucket === "withdrawn" || bucket === "filed",
    source: IPO_SOURCE,
    sourceUrl: IPO_SOURCE_URL,
  };
}

async function fetchNasdaqMonth(month) {
  const payload = await fetchJson(
    `https://api.nasdaq.com/api/ipo/calendar?date=${month}`,
    12000,
    { accept: "application/json, text/plain, */*", origin: "https://www.nasdaq.com", referer: "https://www.nasdaq.com/" },
  );
  const data = (payload && payload.data) || {};
  const deals = [];
  const rowsOf = (bucket) => {
    const holder = data[bucket];
    if (!holder) return [];
    if (Array.isArray(holder.rows)) return holder.rows;
    if (holder.upcomingTable && Array.isArray(holder.upcomingTable.rows)) return holder.upcomingTable.rows;
    return [];
  };
  for (const bucket of ["upcoming", "priced", "filed", "withdrawn"]) {
    for (const row of rowsOf(bucket)) {
      const deal = ipoDealFromNasdaq(row, bucket);
      if (deal) deals.push(deal);
    }
  }
  const providerUpdated = (data.upcoming && data.upcoming.lastUpdatedTime) || "";
  return { deals, providerUpdated };
}

/* ---------------- IPO database (Cloudflare D1) ---------------- */

const IPO_MONTH_TTL = 15 * 60_000;
const IPO_INDIA_TTL = 5 * 60_000;
const IPO_NEWS_TTL = 5 * 60_000;
const IPO_RETRY_BACKOFF = 2 * 60_000;

function currentUtcMonth() {
  const n = new Date();
  return `${n.getUTCFullYear()}-${String(n.getUTCMonth() + 1).padStart(2, "0")}`;
}

let ipoSchemaReady = false;
const IPO_REQUIRED_OBJECTS = [
  "ipo_deals",
  "ipo_calendar_events",
  "ipo_news",
  "ipo_sync_logs",
  "ipo_sync_state",
  "idx_ipo_deals_month",
  "idx_ipo_events_month",
  "idx_ipo_logs_started",
];
const IPO_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ipo_deals (
    uid TEXT PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL, ticker TEXT, exchange TEXT, country TEXT,
    country_iso TEXT, country_iso2 TEXT, market TEXT, currency TEXT, status TEXT, phase TEXT,
    price_low REAL, price_high REAL, price_text TEXT, shares REAL, offer_value REAL, offer_value_estimated INTEGER DEFAULT 0,
    issue_type TEXT, subscription REAL, open_date TEXT, close_date TEXT, filed_date TEXT, priced_date TEXT,
    withdraw_date TEXT, expected_date TEXT, confirmed INTEGER DEFAULT 0, source TEXT, source_url TEXT,
    month TEXT NOT NULL, fetched_at TEXT, updated_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ipo_deals_month ON ipo_deals(month)`,
  `CREATE TABLE IF NOT EXISTS ipo_calendar_events (
    id TEXT PRIMARY KEY, deal_id TEXT NOT NULL, event_date TEXT NOT NULL, label TEXT, status TEXT, kind TEXT,
    month TEXT NOT NULL, updated_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ipo_events_month ON ipo_calendar_events(month)`,
  `CREATE TABLE IF NOT EXISTS ipo_news (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, link TEXT, publisher TEXT, publisher_url TEXT, published_at TEXT,
    summary TEXT, category TEXT, official INTEGER DEFAULT 0, source_type TEXT, country TEXT, country_iso TEXT,
    country_iso2 TEXT, first_seen TEXT, updated_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS ipo_sync_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, job TEXT NOT NULL, target TEXT, status TEXT, message TEXT,
    items INTEGER DEFAULT 0, duration_ms INTEGER, started_at TEXT, finished_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ipo_logs_started ON ipo_sync_logs(started_at)`,
  `CREATE TABLE IF NOT EXISTS ipo_sync_state (
    key TEXT PRIMARY KEY, value TEXT, updated_at TEXT
  )`,
];

/** True when every table and index already exists. Read-only, so a warm path costs no writes. */
async function ipoSchemaPresent(db) {
  try {
    const res = await db
      .prepare("SELECT name FROM sqlite_master WHERE type IN ('table','index') AND name IN (" + IPO_REQUIRED_OBJECTS.map(() => "?").join(",") + ")")
      .bind(...IPO_REQUIRED_OBJECTS)
      .all();
    return (res.results || []).length >= IPO_REQUIRED_OBJECTS.length;
  } catch {
    return false;
  }
}

/** Returns the D1 binding, or null when this copy of the site has no database (for example the local dev server). */
async function ipoDb(env) {
  const db = env && env.DB ? env.DB : null;
  if (!db) return null;
  if (!ipoSchemaReady) {
    try {
      // Only run schema statements when something is missing. Running DDL on every
      // cold start was a hidden source of repeated database writes.
      if (await ipoSchemaPresent(db)) {
        ipoSchemaReady = true;
        return db;
      }
      await db.batch(IPO_SCHEMA.map((sql) => db.prepare(sql)));
      // Remove unused legacy indexes once, only when they still exist.
      const legacy = await db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name IN ('idx_ipo_deals_country','idx_ipo_deals_status','idx_ipo_news_published')")
        .all();
      for (const row of legacy.results || []) {
        try {
          await db.prepare(`DROP INDEX IF EXISTS ${row.name}`).run();
        } catch {
          /* legacy index cleanup is optional */
        }
      }
      ipoSchemaReady = true;
    } catch {
      return null;
    }
  }
  return db;
}

async function dbGetState(db, key) {
  try {
    const row = await db.prepare("SELECT value, updated_at FROM ipo_sync_state WHERE key = ?").bind(key).first();
    if (!row) return null;
    let value = {};
    try {
      value = JSON.parse(row.value || "{}");
    } catch {
      value = {};
    }
    return { ...value, updatedAt: row.updated_at || "" };
  } catch {
    return null;
  }
}

async function dbSetState(db, key, value) {
  try {
    const next = JSON.stringify(value);
    const cur = await db.prepare("SELECT value FROM ipo_sync_state WHERE key = ?").bind(key).first();
    if (cur && cur.value === next) return;
    await db
      .prepare("INSERT INTO ipo_sync_state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
      .bind(key, next, new Date().toISOString())
      .run();
  } catch (err) {
    if (err && err.code === "WRITE_BUDGET") throw err;
    /* state is best-effort */
  }
}

async function dbLog(db, job, target, status, message, items, startedAt, durationMs) {
  try {
    await db
      .prepare("INSERT INTO ipo_sync_logs (job, target, status, message, items, duration_ms, started_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(
        job,
        target || "",
        status,
        String(message || "").slice(0, 300),
        items || 0,
        Math.round(durationMs || 0),
        startedAt || new Date().toISOString(),
        new Date().toISOString(),
      )
      .run();
  } catch (err) {
    if (err && err.code === "WRITE_BUDGET") throw err;
    /* logs are best-effort */
  }
}

const DEAL_COLUMNS = "uid, id, name, ticker, exchange, country, country_iso, country_iso2, market, currency, status, phase, price_low, price_high, price_text, shares, offer_value, offer_value_estimated, issue_type, subscription, open_date, close_date, filed_date, priced_date, withdraw_date, expected_date, confirmed, source, source_url, month, fetched_at, updated_at";
const DEAL_UPSERT_SQL = `INSERT INTO ipo_deals (${DEAL_COLUMNS}) VALUES (${DEAL_COLUMNS.split(", ")
  .map(() => "?")
  .join(", ")}) ON CONFLICT(uid) DO UPDATE SET ${DEAL_COLUMNS.split(", ")
  .filter((c) => c !== "uid")
  .map((c) => `${c} = excluded.${c}`)
  .join(", ")}`;
const DEAL_UPDATE_SET = DEAL_COLUMNS.split(", ")
  .filter((c) => c !== "uid")
  .map((c) => `${c} = excluded.${c}`)
  .join(", ");

function dealUpsertValues(month, d, fetchedAt, now) {
  const num = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
  // A deal can sit in two buckets of the same month (for example filed and priced),
  // so the row key includes the bucket. India rows live in the same month table and are filtered on read.
  return [
    `${month}|${d.status || ""}|${d.id}`,
    d.id,
    d.name || d.id,
    d.ticker || "",
    d.exchange || "",
    d.country || "",
    d.countryIso || "",
    d.countryIso2 || "",
    d.market || "",
    d.currency || "",
    d.status || "",
    d.phase || "",
    num(d.priceLow),
    num(d.priceHigh),
    d.priceText || "",
    num(d.shares),
    num(d.offerValue),
    d.offerValueEstimated ? 1 : 0,
    d.issueType || "",
    num(d.subscription),
    d.openDate || "",
    d.closeDate || "",
    d.filedDate || "",
    d.pricedDate || "",
    d.withdrawDate || "",
    d.expectedDate || "",
    d.confirmed ? 1 : 0,
    d.source || "",
    d.sourceUrl || "",
    month,
    fetchedAt,
    now,
  ];
}

function dealCalendarEvents(d) {
  const out = [];
  const add = (kind, date, label) => {
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) out.push({ kind, date, label: label || kind.toUpperCase(), status: d.status || "" });
  };
  if (d.pricedDate) add("priced", d.pricedDate, "PRICED");
  if (d.filedDate) add("filed", d.filedDate, "FILED");
  if (d.withdrawDate) add("withdrawn", d.withdrawDate, "WITHDRAWN");
  if (d.expectedDate && d.expectedDate !== d.closeDate) add(d.status === "upcoming" ? "expected" : "closing", d.expectedDate, d.status === "upcoming" ? "EXPECTED PRICE" : "CLOSING PRICE");
  if (d.openDate) add("opens", d.openDate, "SUBSCRIPTION OPENS");
  if (d.closeDate) add("closes", d.closeDate, "SUBSCRIPTION CLOSES");
  return out;
}

function sameDealValues(a, b) {
  // The last two values are bookkeeping timestamps and do not count as a change.
  for (let i = 0; i < a.length - 2; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

const EVENT_UPSERT_SQL = "INSERT INTO ipo_calendar_events (id, deal_id, event_date, label, status, kind, month, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET deal_id = excluded.deal_id, event_date = excluded.event_date, label = excluded.label, status = excluded.status, kind = excluded.kind, month = excluded.month, updated_at = excluded.updated_at";

/**
 * Writes only the deals and calendar events that are new, changed or gone.
 * A refresh with the same data writes no deal or event rows, which keeps the
 * free daily row-write allowance safe.
 */
function dedupeDeals(deals) {
  const byKey = new Map();
  for (const d of deals || []) byKey.set(`${d.status || ""}|${d.id}`, d);
  return [...byKey.values()];
}

async function dbSyncDeals(db, opts) {
  const isIndia = opts.scope === "india";
  const deals = dedupeDeals(opts.deals);
  const now = new Date().toISOString();
  const fetchedAt = opts.fetchedAt || now;
  const existing = new Map();
  try {
    const res = isIndia
      ? await db.prepare("SELECT * FROM ipo_deals WHERE month = ? AND country_iso = 'IND'").bind(opts.month).all()
      : await db.prepare("SELECT * FROM ipo_deals WHERE month = ? AND country_iso <> 'IND'").bind(opts.month).all();
    for (const r of res.results || []) existing.set(r.uid, r);
  } catch {
    existing.clear();
  }
  const stmts = [];
  let changed = 0;
  const keep = new Set();
  const dealStmt = db.prepare(DEAL_UPSERT_SQL);
  for (const d of deals) {
    const values = dealUpsertValues(opts.month, d, fetchedAt, now);
    const uid = values[0];
    keep.add(uid);
    const prev = existing.get(uid);
    if (prev) {
      const prevValues = dealUpsertValues(opts.month, rowToDeal(prev), prev.fetched_at || fetchedAt, prev.updated_at || now);
      if (sameDealValues(prevValues, values)) continue;
    }
    stmts.push(dealStmt.bind(...values));
    changed += 1;
  }
  for (const uid of existing.keys()) {
    if (!keep.has(uid)) {
      stmts.push(db.prepare("DELETE FROM ipo_deals WHERE uid = ?").bind(uid));
      changed += 1;
    }
  }
  // Calendar events for the same deals.
  const existingEvents = new Map();
  try {
    const res = isIndia
      ? await db.prepare("SELECT id, deal_id, event_date, label, status, kind, month FROM ipo_calendar_events WHERE deal_id LIKE 'in-%'").all()
      : await db.prepare("SELECT id, deal_id, event_date, label, status, kind, month FROM ipo_calendar_events WHERE month = ? AND deal_id NOT LIKE 'in-%'").bind(opts.month).all();
    for (const r of res.results || []) existingEvents.set(r.id, r);
  } catch {
    existingEvents.clear();
  }
  const eventKeep = new Set();
  const eventStmt = db.prepare(EVENT_UPSERT_SQL);
  for (const d of deals) {
    for (const ev of dealCalendarEvents(d)) {
      const id = `${d.id}|${ev.kind}|${ev.date}`;
      const evMonth = ev.date.slice(0, 7);
      eventKeep.add(id);
      const prev = existingEvents.get(id);
      if (prev && prev.deal_id === d.id && prev.event_date === ev.date && prev.label === ev.label && prev.status === ev.status && prev.kind === ev.kind && prev.month === evMonth) continue;
      stmts.push(eventStmt.bind(id, d.id, ev.date, ev.label, ev.status, ev.kind, evMonth, now));
      changed += 1;
    }
  }
  for (const id of existingEvents.keys()) {
    if (!eventKeep.has(id)) {
      stmts.push(db.prepare("DELETE FROM ipo_calendar_events WHERE id = ?").bind(id));
      changed += 1;
    }
  }
  if (stmts.length) await db.batch(stmts);
  return changed;
}

function rowToDeal(r) {
  const num = (v) => (v === null || v === undefined ? null : Number(v));
  return {
    id: r.id,
    name: r.name || r.id,
    ticker: r.ticker || "",
    exchange: r.exchange || "",
    country: r.country || "",
    countryIso: r.country_iso || "",
    countryIso2: r.country_iso2 || "",
    market: r.market || "",
    currency: r.currency || "",
    status: r.status || "",
    phase: r.phase || "",
    priceLow: num(r.price_low),
    priceHigh: num(r.price_high),
    priceText: r.price_text || "",
    shares: num(r.shares),
    offerValue: num(r.offer_value),
    offerValueEstimated: !!r.offer_value_estimated,
    issueType: r.issue_type || "",
    subscription: num(r.subscription),
    openDate: r.open_date || "",
    closeDate: r.close_date || "",
    filedDate: r.filed_date || "",
    pricedDate: r.priced_date || "",
    withdrawDate: r.withdraw_date || "",
    expectedDate: r.expected_date || "",
    confirmed: !!r.confirmed,
    source: r.source || "",
    sourceUrl: r.source_url || "",
  };
}

function monthValueFromLive(month, deals, providerUpdated) {
  const counts = { listed: 0, filed: 0, withdrawn: 0, upcoming: 0 };
  for (const d of deals) counts[d.status] = (counts[d.status] || 0) + 1;
  return {
    status: "connected",
    month,
    fetchedAt: new Date().toISOString(),
    source: IPO_SOURCE,
    sourceUrl: IPO_SOURCE_URL,
    providerUpdated,
    coverage: "United States listings (NYSE, Nasdaq, NYSE American). Other markets are not in this feed.",
    counts,
    deals,
  };
}

async function dbStoreMonth(db, month, value) {
  const fetchedAt = value.fetchedAt || new Date().toISOString();
  const changed = await dbSyncDeals(db, { month, deals: value.deals || [], fetchedAt, scope: "us" });
  await dbSetState(db, `month:${month}`, {
    status: "connected",
    fetchedAt,
    source: value.source || IPO_SOURCE,
    sourceUrl: value.sourceUrl || IPO_SOURCE_URL,
    providerUpdated: value.providerUpdated || "",
    counts: value.counts || {},
    stored: (value.deals || []).length,
  });
  return changed;
}

async function dbReadMonth(db, month) {
  const state = await dbGetState(db, `month:${month}`);
  if (!state || state.status !== "connected") return null;
  let rows = [];
  try {
    const res = await db.prepare("SELECT * FROM ipo_deals WHERE month = ? AND country_iso <> 'IND'").bind(month).all();
    rows = res.results || [];
  } catch {
    return null;
  }
  const deals = rows.map(rowToDeal);
  const counts = { listed: 0, filed: 0, withdrawn: 0, upcoming: 0 };
  for (const d of deals) counts[d.status] = (counts[d.status] || 0) + 1;
  return {
    status: "connected",
    month,
    fetchedAt: state.fetchedAt,
    source: state.source || IPO_SOURCE,
    sourceUrl: state.sourceUrl || IPO_SOURCE_URL,
    providerUpdated: state.providerUpdated || "",
    coverage: "United States listings (NYSE, Nasdaq, NYSE American). Other markets are not in this feed.",
    counts,
    deals,
    stored: true,
  };
}

async function syncMonthToDb(db, month) {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  try {
    const { deals, providerUpdated } = await fetchNasdaqMonth(month);
    const value = monthValueFromLive(month, deals, providerUpdated);
    const changed = await dbStoreMonth(db, month, value);
    if (changed > 0) await dbLog(db, "month", month, "ok", `Stored ${deals.length} deals (${changed} rows changed)`, deals.length, startedAt, Date.now() - t0);
    return { ...value, stored: true, changed };
  } catch (err) {
    if (err && err.code === "WRITE_BUDGET") throw err;
    const message = String((err && err.message) || err);
    await dbLog(db, "month", month, "failed", message, 0, startedAt, Date.now() - t0);
    await dbSetState(db, `fail:month:${month}`, { at: new Date().toISOString(), error: message.slice(0, 160) });
    throw err;
  }
}

async function ipoCalendar(month, force, env) {
  const db = await ipoDb(env);
  if (db) {
    const stored = await dbReadMonth(db, month);
    // Page requests never write to the database. Server sync jobs do all collection.
    if (stored) return stored;
  }
  return ipoCalendarCached(month, force);
}

/** Fallback for copies without a database (local dev): cache only, fetch live. */
async function ipoCalendarCached(month, force) {
  const key = `ipo-calendar:${month}`;
  const ttl = 15 * 60_000;
  const now = Date.now();
  const hit = memoryCache.get(key);
  if (!force && hit && now - hit.at < ttl && hit.value && hit.value.status === "connected") return hit.value;
  let cfCache = null;
  try {
    cfCache = typeof caches !== "undefined" ? caches.default : null;
  } catch {
    cfCache = null;
  }
  const cacheKey = new Request(`https://akverse.local/cache/${key}`, { method: "GET" });
  if (!force && cfCache) {
    try {
      const found = await cfCache.match(cacheKey);
      if (found) {
        const value = await found.json();
        if (value && value.status === "connected") {
          memoryCache.set(key, { at: now, value });
          return value;
        }
      }
    } catch {
      /* cache is optional */
    }
  }
  try {
    const { deals, providerUpdated } = await fetchNasdaqMonth(month);
    const value = monthValueFromLive(month, deals, providerUpdated);
    memoryCache.set(key, { at: Date.now(), value });
    if (cfCache) {
      try {
        await cfCache.put(
          cacheKey,
          new Response(JSON.stringify(value), {
            headers: { "content-type": "application/json", "cache-control": `public, max-age=${Math.round(ttl / 1000)}` },
          }),
        );
      } catch {
        /* cache is optional */
      }
    }
    return value;
  } catch (err) {
    // Keep the last verified month when the provider fails again.
    if (hit && hit.value && hit.value.status === "connected") {
      return { ...hit.value, stale: true, warning: `Nasdaq did not answer. Showing the last verified copy from ${hit.value.fetchedAt}.` };
    }
    return {
      status: "unavailable",
      month,
      fetchedAt: new Date().toISOString(),
      source: IPO_SOURCE,
      sourceUrl: IPO_SOURCE_URL,
      message: String((err && err.message) || err),
      counts: { listed: 0, filed: 0, withdrawn: 0, upcoming: 0 },
      deals: [],
    };
  }
}

/* ---------------- NSE India ---------------- */

async function nseJson(path, cookie) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(`https://www.nseindia.com${path}`, {
      signal: ctrl.signal,
      headers: {
        "user-agent": UA,
        accept: "*/*",
        "accept-language": "en-US,en;q=0.9",
        referer: "https://www.nseindia.com/market-data/all-upcoming-issues-ipo",
        ...(cookie ? { cookie } : {}),
      },
      cf: { cacheTtl: 120, cacheEverything: true },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function nseCookieFrom(res) {
  let list = [];
  try {
    if (typeof res.headers.getSetCookie === "function") list = res.headers.getSetCookie();
  } catch {
    list = [];
  }
  return list.map((c) => c.split(";")[0]).filter(Boolean).join("; ");
}

/* ---------------- NSE IPO category-wise subscription ---------------- */

const NSE_ISSUE_INFO_BASE = "https://www.nseindia.com/market-data/issue-information";
const SUBSCRIPTION_DAILY_SCHEMA = `CREATE TABLE IF NOT EXISTS ipo_subscription_daily (
  deal_id TEXT NOT NULL, date TEXT NOT NULL, symbol TEXT, name TEXT,
  total REAL, qib REAL, nii REAL, retail REAL, employee REAL, shareholder REAL,
  consolidated_total REAL, categories_json TEXT, consolidated_json TEXT,
  source TEXT, source_url TEXT, fetched_at TEXT, updated_at TEXT,
  PRIMARY KEY (deal_id, date)
)`;

function nseNum(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).replace(/,/g, "").trim();
  if (!s || s === "-") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function nseCategoryKey(category) {
  const c = String(category || "").trim().toLowerCase();
  if (c === "qualified institutional buyers(qibs)") return "qib";
  if (c === "non institutional investors") return "nii";
  if (c === "retail individual investors(riis)") return "retail";
  if (c === "employees" || c === "employee") return "employee";
  if (c === "shareholders" || c === "shareholder") return "shareholder";
  if (c === "total") return "total";
  return "";
}

/** Reads the main category rows only (QIB, NII, Retail, Employee, Shareholder, Total). */
function parseNseCategoryRows(rows, valueKey, offeredKey, bidKey) {
  const out = { total: null, totalSharesOffered: null, totalSharesBid: null, qib: null, nii: null, retail: null, employee: null, shareholder: null, categories: [] };
  const labels = { qib: "QIB", nii: "NII", retail: "Retail", employee: "Employee", shareholder: "Shareholder" };
  for (const r of rows || []) {
    if (!r || !r.category) continue;
    const key = nseCategoryKey(r.category);
    if (!key) continue;
    const value = nseNum(r[valueKey]);
    const sharesOffered = nseNum(r[offeredKey]);
    const sharesBid = nseNum(r[bidKey]);
    if (key === "total") {
      out.total = value;
      out.totalSharesOffered = sharesOffered;
      out.totalSharesBid = sharesBid;
      continue;
    }
    out[key] = value;
    out.categories.push({ key, name: labels[key], value, sharesOffered, sharesBid });
  }
  return out;
}

async function nseBootCookie() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const boot = await fetch("https://www.nseindia.com/market-data/all-upcoming-issues-ipo", {
      signal: ctrl.signal,
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "en-US,en;q=0.9" },
      redirect: "follow",
    });
    return nseCookieFrom(boot);
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

/** Fetches NSE issue information for one symbol: NSE bid details and NSE+BSE consolidated categories. */
async function fetchNseIpoDetail(symbol, cookie) {
  const sym = String(symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9&\-]{1,24}$/.test(sym)) return null;
  const ck = cookie != null ? cookie : await nseBootCookie();
  const raw = await nseJson(`/api/ipo-detail?symbol=${encodeURIComponent(sym)}`, ck);
  if (!raw || typeof raw !== "object") return null;
  const nse = parseNseCategoryRows(raw.bidDetails, "noOfTime", "noOfSharesOffered", "noOfsharesBid");
  const consolidated = parseNseCategoryRows((raw.activeCat && raw.activeCat.dataList) || [], "noOfTotalMeant", "noOfShareOffered", "noOfSharesBid");
  const hasAny = nse.total != null || nse.categories.some((c) => c.value != null) || consolidated.total != null || consolidated.categories.some((c) => c.value != null);
  return {
    status: hasAny ? "connected" : "unavailable",
    symbol: sym,
    name: raw.companyName || sym,
    fetchedAt: new Date().toISOString(),
    source: "NSE India issue information (ipo-detail)",
    sourceUrl: `${NSE_ISSUE_INFO_BASE}?series=EQ&symbol=${encodeURIComponent(sym)}&type=Active`,
    nse,
    consolidated,
  };
}

/** Cached NSE category-wise subscription for page requests (no D1 writes). */
async function nseIpoSubscription(symbol) {
  const sym = String(symbol || "").trim().toUpperCase();
  if (!sym) return null;
  return cachedJson(`nse-ipo-sub:${sym}`, 3 * 60_000, false, async () => {
    try {
      const detail = await fetchNseIpoDetail(sym);
      return detail || { status: "unavailable", symbol: sym, fetchedAt: new Date().toISOString(), message: "NSE returned no bid details for this symbol." };
    } catch (err) {
      return { status: "unavailable", symbol: sym, fetchedAt: new Date().toISOString(), message: String((err && err.message) || err) };
    }
  });
}

/** Daily subscription snapshots stored by the sync job (read-only here). */
async function ipoSubscriptionHistory(dealId, env) {
  const db = await ipoDb(env);
  if (!db) return [];
  try {
    const res = await db
      .prepare("SELECT date, total, qib, nii, retail, employee, shareholder, consolidated_total, fetched_at FROM ipo_subscription_daily WHERE deal_id = ? ORDER BY date ASC LIMIT 90")
      .bind(dealId)
      .all();
    return (res.results || []).map((r) => ({
      date: r.date,
      total: r.total == null ? null : Number(r.total),
      qib: r.qib == null ? null : Number(r.qib),
      nii: r.nii == null ? null : Number(r.nii),
      retail: r.retail == null ? null : Number(r.retail),
      employee: r.employee == null ? null : Number(r.employee),
      shareholder: r.shareholder == null ? null : Number(r.shareholder),
      consolidatedTotal: r.consolidated_total == null ? null : Number(r.consolidated_total),
      fetchedAt: r.fetched_at || "",
    }));
  } catch {
    return [];
  }
}

function istDay(date = new Date()) {
  return new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** Sync job step: stores one NSE category-wise snapshot per open Indian IPO per day (India time). */
async function syncIndiaSubscription(db, deals) {
  const today = istDay();
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400_000).toISOString().slice(0, 10);
  const targets = (deals || [])
    .filter((d) => d && d.ticker && (d.status === "open" || (d.closeDate && d.closeDate >= yesterday)))
    .slice(0, 8);
  if (!targets.length) return { count: 0, changed: 0 };
  await db.prepare(SUBSCRIPTION_DAILY_SCHEMA).run();
  const cookie = await nseBootCookie();
  let count = 0;
  let changed = 0;
  for (const d of targets) {
    try {
      const detail = await fetchNseIpoDetail(d.ticker, cookie);
      if (!detail || detail.status !== "connected") continue;
      count += 1;
      const nse = detail.nse || {};
      const cons = detail.consolidated || {};
      const prev = await db.prepare("SELECT * FROM ipo_subscription_daily WHERE deal_id = ? AND date = ?").bind(d.id, today).first();
      const next = {
        total: nse.total,
        qib: nse.qib,
        nii: nse.nii,
        retail: nse.retail,
        employee: nse.employee,
        shareholder: nse.shareholder,
        consolidated_total: cons.total,
        categories_json: JSON.stringify(nse.categories || []),
        consolidated_json: JSON.stringify(cons.categories || []),
      };
      if (
        prev &&
        prev.total === next.total &&
        prev.qib === next.qib &&
        prev.nii === next.nii &&
        prev.retail === next.retail &&
        prev.employee === next.employee &&
        prev.shareholder === next.shareholder &&
        prev.consolidated_total === next.consolidated_total
      ) continue;
      await db
        .prepare(
          "INSERT INTO ipo_subscription_daily (deal_id, date, symbol, name, total, qib, nii, retail, employee, shareholder, consolidated_total, categories_json, consolidated_json, source, source_url, fetched_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(deal_id, date) DO UPDATE SET symbol = excluded.symbol, name = excluded.name, total = excluded.total, qib = excluded.qib, nii = excluded.nii, retail = excluded.retail, employee = excluded.employee, shareholder = excluded.shareholder, consolidated_total = excluded.consolidated_total, categories_json = excluded.categories_json, consolidated_json = excluded.consolidated_json, source = excluded.source, source_url = excluded.source_url, fetched_at = excluded.fetched_at, updated_at = excluded.updated_at",
        )
        .bind(d.id, today, d.ticker, d.name || "", next.total, next.qib, next.nii, next.retail, next.employee, next.shareholder, next.consolidated_total, next.categories_json, next.consolidated_json, detail.source, detail.sourceUrl, detail.fetchedAt, new Date().toISOString())
        .run();
      changed += 1;
    } catch (err) {
      if (err && err.code === "WRITE_BUDGET") throw err;
      /* one failed symbol does not stop the others */
    }
  }
  return { count, changed };
}

function parseRupeeBand(text) {
  const nums = String(text || "").match(/\d+(?:\.\d+)?/g);
  if (!nums || !nums.length) return { low: null, high: null };
  const values = nums.map(Number).filter((n) => Number.isFinite(n));
  if (!values.length) return { low: null, high: null };
  return { low: values[0], high: values[values.length - 1] };
}

function nseDate(value) {
  const s = String(value || "").trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const d = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (!d) return "";
  const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const m = months[d[2].toLowerCase()];
  if (!m) return "";
  return `${d[3]}-${String(m).padStart(2, "0")}-${d[1].padStart(2, "0")}`;
}

function nseDeal(row, status) {
  if (!row || !row.companyName) return null;
  const band = parseRupeeBand(row.issuePrice);
  const shares = parseHumanNumber(row.issueSize);
  const offerValue = shares !== null && band.high !== null ? Math.round(shares * band.high) : null;
  const subscription = parseHumanNumber(row.noOfTime);
  const symbol = String(row.symbol || "").trim().toUpperCase();
  const openDate = nseDate(row.issueStartDate || row.orderStartDate);
  const closeDate = nseDate(row.issueEndDate || row.orderEndDate);
  return {
    id: `in-${symbol || row.companyName}`,
    name: String(row.companyName).trim(),
    ticker: symbol,
    exchange: "NSE",
    country: "India",
    countryIso: "IND",
    countryIso2: "IN",
    market: "India · NSE",
    currency: "INR",
    status,
    phase: status === "open" ? "OPEN" : "UPCOMING",
    priceLow: band.low,
    priceHigh: band.high,
    priceText: band.low !== null && band.high !== null ? `₹${band.low} – ₹${band.high}` : String(row.issuePrice || "Not announced"),
    shares,
    offerValue,
    offerValueEstimated: offerValue !== null,
    issueType: String(row.issueType || ""),
    subscription,
    openDate,
    closeDate,
    filedDate: "",
    pricedDate: "",
    withdrawDate: "",
    expectedDate: closeDate,
    confirmed: false,
    source: NSE_SOURCE,
    sourceUrl: NSE_SOURCE_URL,
  };
}

async function syncIndiaToDb(db) {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  try {
    const value = await fetchIndiaLive();
    if (value.status !== "connected" || !value.deals.length) {
      throw new Error((value.errors && value.errors.join("; ")) || value.message || "NSE returned no open or forthcoming issues");
    }
    const month = currentUtcMonth();
    const fetchedAt = value.fetchedAt || new Date().toISOString();
    const changed = await dbSyncDeals(db, { month, deals: value.deals, fetchedAt, scope: "india" });
    await dbSetState(db, "india", { status: "stored", fetchedAt, month, count: value.deals.length });
    let subscriptionSnapshots = { count: 0, changed: 0 };
    try {
      subscriptionSnapshots = await syncIndiaSubscription(db, value.deals);
    } catch (err) {
      if (err && err.code === "WRITE_BUDGET") throw err;
      subscriptionSnapshots = { count: 0, changed: 0, error: String((err && err.message) || err) };
    }
    if (changed > 0 || subscriptionSnapshots.changed > 0) {
      await dbLog(db, "india", "NSE open and forthcoming", "ok", `Stored ${value.deals.length} issues for ${month} (${changed} rows changed, ${subscriptionSnapshots.changed} subscription snapshots)`, value.deals.length, startedAt, Date.now() - t0);
    }
    return { ...value, stored: true, changed, subscriptionSnapshots };
  } catch (err) {
    if (err && err.code === "WRITE_BUDGET") throw err;
    const message = String((err && err.message) || err);
    await dbLog(db, "india", "NSE open and forthcoming", "failed", message, 0, startedAt, Date.now() - t0);
    await dbSetState(db, "fail:india", { at: new Date().toISOString(), error: message.slice(0, 160) });
    throw err;
  }
}

async function dbReadIndia(db) {
  const state = await dbGetState(db, "india");
  if (!state || state.status !== "stored" || !state.month) return null;
  let rows = [];
  try {
    const res = await db.prepare("SELECT * FROM ipo_deals WHERE month = ? AND country_iso = 'IND'").bind(state.month).all();
    rows = res.results || [];
  } catch {
    return null;
  }
  const deals = rows.map(rowToDeal);
  if (!deals.length) return null;
  return {
    status: "connected",
    fetchedAt: state.fetchedAt,
    source: NSE_SOURCE,
    sourceUrl: NSE_SOURCE_URL,
    coverage: "NSE main-board issues that are open or forthcoming. Priced and listed Indian IPOs are not in this feed.",
    errors: [],
    deals,
    stored: true,
  };
}

async function ipoIndia(force, env) {
  const db = await ipoDb(env);
  if (db) {
    const stored = await dbReadIndia(db);
    // Page requests never write to the database. Server sync jobs do all collection.
    if (stored) return stored;
  }
  return cachedJson("ipo-india-nse", 5 * 60_000, force, fetchIndiaLive);
}

async function fetchIndiaLive() {
  {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      let cookie = "";
      try {
        const boot = await fetch("https://www.nseindia.com/market-data/all-upcoming-issues-ipo", {
          signal: ctrl.signal,
          headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "en-US,en;q=0.9" },
        });
        cookie = nseCookieFrom(boot);
      } catch {
        cookie = "";
      } finally {
        clearTimeout(timer);
      }
      const deals = [];
      let errors = [];
      const [current, upcoming] = await Promise.allSettled([
        nseJson("/api/ipo-current-issue", cookie),
        nseJson("/api/all-upcoming-issues?category=ipo", cookie),
      ]);
      if (current.status === "fulfilled" && Array.isArray(current.value)) {
        for (const row of current.value) {
          const deal = nseDeal(row, "open");
          if (deal) deals.push(deal);
        }
      } else if (current.status === "rejected") {
        errors.push(`current issues: ${String(current.reason && current.reason.message ? current.reason.message : current.reason)}`);
      }
      if (upcoming.status === "fulfilled" && Array.isArray(upcoming.value)) {
        for (const row of upcoming.value) {
          const deal = nseDeal(row, "upcoming");
          if (deal && !deals.some((d) => d.id === deal.id)) deals.push(deal);
        }
      } else if (upcoming.status === "rejected") {
        errors.push(`forthcoming issues: ${String(upcoming.reason && upcoming.reason.message ? upcoming.reason.message : upcoming.reason)}`);
      }
      return {
        status: deals.length ? "connected" : "unavailable",
        fetchedAt: new Date().toISOString(),
        source: NSE_SOURCE,
        sourceUrl: NSE_SOURCE_URL,
        coverage: "NSE main-board issues that are open or forthcoming. Priced and listed Indian IPOs are not in this feed.",
        errors,
        deals,
      };
    } catch (err) {
      return {
        status: "unavailable",
        fetchedAt: new Date().toISOString(),
        source: NSE_SOURCE,
        sourceUrl: NSE_SOURCE_URL,
        message: String((err && err.message) || err),
        deals: [],
      };
    }
  }
}

/* ---------------- Overview ---------------- */

function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

async function ipoOverview(force, env) {
  const ttl = 20 * 60_000;
  const cached = memoryCache.get("ipo-overview");
  if (!force && cached && Date.now() - cached.at < ttl) return cached.value;
  {
    const now = new Date();
    const year = now.getUTCFullYear();
    // Year-to-date months only. Expected-pricing rows appear in the month of the expected date.
    const months = [];
    for (let m = 1; m <= now.getUTCMonth() + 1; m++) months.push(monthKey(year, m));
    const results = new Array(months.length);
    let cursor = 0;
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const one = async (m) => {
      let r = await ipoCalendar(m, false, env);
      if (!r || r.status !== "connected") {
        await pause(450);
        r = await ipoCalendar(m, true, env);
      }
      return r;
    };
    // Two at a time with a short pause: Nasdaq throttles bursts from one address.
    const worker = async () => {
      while (cursor < months.length) {
        const i = cursor++;
        results[i] = await one(months[i]);
        await pause(150);
      }
    };
    await Promise.all([worker(), worker()]);
    const totals = { listed: 0, filed: 0, withdrawn: 0, upcoming: 0, listedValue: 0, listedWithValue: 0, listedWithoutPrice: 0 };
    const byMonth = [];
    const byExchange = {};
    const seen = new Set();
    let answered = 0;
    const failedMonths = [];
    results.forEach((r, i) => {
      if (!r || r.status !== "connected") {
        failedMonths.push(months[i]);
        return;
      }
      answered += 1;
      const m = { month: months[i], listed: 0, filed: 0, withdrawn: 0, upcoming: 0, listedValue: 0 };
      for (const d of r.deals) {
        // The same deal ID can appear in different buckets (filed earlier, priced
        // or withdrawn later). De-duplicate inside each status, not across them.
        const key = `${d.status}:${d.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (d.status === "listed") {
          m.listed += 1;
          totals.listed += 1;
          if (d.offerValue !== null) {
            m.listedValue += d.offerValue;
            totals.listedValue += d.offerValue;
            totals.listedWithValue += 1;
          } else {
            totals.listedWithoutPrice += 1;
          }
          const ex = d.exchange || "Other";
          if (!byExchange[ex]) byExchange[ex] = { listed: 0, listedValue: 0 };
          byExchange[ex].listed += 1;
          if (d.offerValue !== null) byExchange[ex].listedValue += d.offerValue;
        } else if (d.status === "filed") {
          m.filed += 1;
          totals.filed += 1;
        } else if (d.status === "withdrawn") {
          m.withdrawn += 1;
          totals.withdrawn += 1;
        } else if (d.status === "upcoming") {
          m.upcoming += 1;
          totals.upcoming += 1;
        }
      }
      byMonth.push(m);
    });
    const india = await ipoIndia(false);
    const byCountry = {
      USA: {
        country: "United States",
        iso3: "USA",
        iso2: "US",
        currency: "USD",
        listed: totals.listed,
        filed: totals.filed,
        withdrawn: totals.withdrawn,
        upcoming: totals.upcoming,
        listedValue: totals.listedValue,
        note: "Nasdaq IPO calendar. Listed value is the sum of deals with a disclosed offer amount.",
      },
      IND: {
        country: "India",
        iso3: "IND",
        iso2: "IN",
        currency: "INR",
        open: india.deals.filter((d) => d.status === "open").length,
        upcoming: india.deals.filter((d) => d.status === "upcoming").length,
        listed: 0,
        note: "NSE current and forthcoming issues only. Priced and listed Indian IPOs are not covered by this feed.",
      },
    };
    const partial = failedMonths.length > 0;
    const value = {
      status: answered ? "connected" : "unavailable",
      fetchedAt: new Date().toISOString(),
      year,
      monthsLoaded: answered,
      failedMonths,
      partial,
      source: `${IPO_SOURCE}; ${NSE_SOURCE}`,
      coverage:
        "Live deal data covers United States listings and open or forthcoming NSE India issues. Other markets appear in the news feed only." +
        (partial ? ` ${failedMonths.length} month(s) did not answer, so the year-to-date totals exclude them.` : ""),
      totals,
      byMonth,
      byExchange,
      byCountry,
    };
    // A partial overview is not cached, so the next request retries the missing months.
    if (!partial && answered > 0) memoryCache.set("ipo-overview", { at: Date.now(), value });
    return value;
  }
}

/* ---------------- Listing performance (Yahoo chart) ---------------- */

async function ipoPrice(symbol, from, force) {
  const key = `ipo-px:${symbol}:${from || "5y"}`;
  return cachedJson(key, 5 * 60_000, force, async () => {
    try {
      let url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d&includePrePost=false`;
      const fromMs = from ? Date.parse(`${from}T00:00:00Z`) : NaN;
      if (Number.isFinite(fromMs)) {
        const start = Math.floor((fromMs - 2 * 86_400_000) / 1000);
        const end = Math.floor(Date.now() / 1000) + 600;
        url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${start}&period2=${end}&interval=1d&includePrePost=false`;
      }
      const payload = await fetchJson(url, 12000, { accept: "application/json" });
      const result = payload && payload.chart && payload.chart.result && payload.chart.result[0];
      if (!result || !result.meta) throw new Error("No chart result");
      const meta = result.meta;
      const stamps = result.timestamp || [];
      const q = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
      const bars = [];
      for (let i = 0; i < stamps.length; i++) {
        const c = toNumber(q.close ? q.close[i] : null);
        if (c === null) continue;
        bars.push({
          t: new Date(stamps[i] * 1000).toISOString().slice(0, 10),
          o: toNumber(q.open ? q.open[i] : null),
          h: toNumber(q.high ? q.high[i] : null),
          l: toNumber(q.low ? q.low[i] : null),
          c,
          v: toNumber(q.volume ? q.volume[i] : null),
        });
      }
      const listing = bars.slice(0, 20);
      const series = bars.length > 400 ? bars.slice(-400) : bars;
      return {
        status: bars.length ? "connected" : "unavailable",
        symbol,
        fetchedAt: new Date().toISOString(),
        source: "Yahoo Finance chart data",
        sourceUrl: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}`,
        currency: meta.currency || "",
        exchange: meta.fullExchangeName || meta.exchangeName || "",
        timezone: meta.exchangeTimezoneName || "",
        regularMarketPrice: toNumber(meta.regularMarketPrice),
        regularMarketTime: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : "",
        firstTradeDate: meta.firstTradeDate ? new Date(meta.firstTradeDate * 1000).toISOString() : "",
        truncated: bars.length > listing.length + series.length,
        listing,
        series,
      };
    } catch (err) {
      return {
        status: "unavailable",
        symbol,
        fetchedAt: new Date().toISOString(),
        source: "Yahoo Finance chart data",
        message: String((err && err.message) || err),
      };
    }
  });
}

/* ---------------- SEC EDGAR filings ---------------- */

const SEC_IPO_FORMS = new Set(["S-1", "S-1/A", "S-1MEF", "F-1", "F-1/A", "F-1MEF", "424B1", "424B3", "424B4", "8-A12B", "8-A12G"]);

async function secTickerMap() {
  return cachedJson("ipo-sec-tickers", 24 * 3600_000, false, async () => {
    const raw = await fetchText("https://www.sec.gov/files/company_tickers.json", 20000, { "user-agent": SEC_UA });
    const parsed = JSON.parse(raw);
    const out = {};
    for (const key of Object.keys(parsed)) {
      const row = parsed[key];
      if (row && row.ticker) out[String(row.ticker).toUpperCase()] = { cik: String(row.cik_str).padStart(10, "0"), title: row.title };
    }
    return out;
  });
}

async function ipoSec(ticker, force) {
  return cachedJson(`ipo-sec:${ticker}`, 6 * 3600_000, force, async () => {
    try {
      const map = await secTickerMap();
      const hit = map && map[ticker];
      if (!hit) {
        return { status: "not-found", ticker, fetchedAt: new Date().toISOString(), source: "SEC EDGAR", message: "No SEC registrant matches this ticker." };
      }
      const payload = await fetchJson(`https://data.sec.gov/submissions/CIK${hit.cik}.json`, 15000, { "user-agent": SEC_UA });
      const recent = (payload && payload.filings && payload.filings.recent) || {};
      const forms = recent.form || [];
      const dates = recent.filingDate || [];
      const accessions = recent.accessionNumber || [];
      const docs = recent.primaryDocument || [];
      const descriptions = recent.primaryDocDescription || [];
      const filings = [];
      for (let i = 0; i < forms.length; i++) {
        if (!SEC_IPO_FORMS.has(forms[i])) continue;
        const accession = String(accessions[i] || "");
        const doc = String(docs[i] || "");
        if (!accession || !doc) continue;
        const cikNum = String(Number(hit.cik));
        filings.push({
          form: forms[i],
          date: dates[i] || "",
          title: descriptions[i] || forms[i],
          url: `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accession.replace(/-/g, "")}/${doc}`,
          indexUrl: `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accession.replace(/-/g, "")}/${accession}-index.htm`,
        });
        if (filings.length >= 24) break;
      }
      return {
        status: "connected",
        ticker,
        company: payload.name || hit.title,
        cik: hit.cik,
        sic: payload.sicDescription || "",
        filings,
        fetchedAt: new Date().toISOString(),
        source: "SEC EDGAR",
        sourceUrl: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${hit.cik}&type=S-1&dateb=&owner=include&count=40`,
      };
    } catch (err) {
      return { status: "unavailable", ticker, fetchedAt: new Date().toISOString(), source: "SEC EDGAR", message: String((err && err.message) || err), filings: [] };
    }
  });
}

/* ---------------- IPO news ---------------- */

const IPO_OFFICIAL_HOSTS = [
  "sec.gov", "nseindia.com", "bseindia.com", "sebi.gov.in", "hkexnews.hk", "hkex.com.hk", "londonstockexchange.com",
  "fca.org.uk", "jpx.co.jp", "asx.com.au", "asic.gov.au", "sgx.com", "mas.gov.sg", "nasdaq.com", "nyse.com",
  "federalreserve.gov", "ecb.europa.eu", "rbi.org.in", "finance.gov.in", "statcan.gc.ca", "rba.gov.au", "abs.gov.au",
  "csrc.gov.cn", "pbc.gov.cn", "sse.com.cn", "szse.cn", "krx.co.kr", "fsc.go.kr", "tsx.com", "tmx.com",
];

const IPO_COUNTRY_HINTS = [
  ["India", "IND", "IN", ["india", "nse", "bse", "sebi", "rupee", "mumbai", "nifty", "sensex"]],
  ["United States", "USA", "US", ["u.s.", "united states", "nasdaq", "nyse", "sec ", "wall street", "new york", "washington"]],
  ["Hong Kong", "HKG", "HK", ["hong kong", "hkex"]],
  ["China", "CHN", "CN", ["china", "beijing", "shanghai", "shenzhen", "csrc"]],
  ["United Kingdom", "GBR", "GB", ["uk ", "u.k.", "britain", "london stock exchange", "ftse", "fca "]],
  ["Japan", "JPN", "JP", ["japan", "tokyo stock exchange", "tse ", "jpx", "nikkei"]],
  ["Australia", "AUS", "AU", ["australia", "asx", "sydney"]],
  ["Singapore", "SGP", "SG", ["singapore", "sgx"]],
  ["South Korea", "KOR", "KR", ["south korea", "korea", "kospi", "krx"]],
  ["Canada", "CAN", "CA", ["canada", "toronto", "tsx"]],
  ["Germany", "DEU", "DE", ["germany", "frankfurt", "xetra", "deutsche"]],
  ["Indonesia", "IDN", "ID", ["indonesia", "jakarta", "idx"]],
  ["Saudi Arabia", "SAU", "SA", ["saudi", "tadawul", "riyadh"]],
  ["United Arab Emirates", "ARE", "AE", ["uae", "dubai", "abu dhabi"]],
];

function ipoNewsCountry(text) {
  const hay = ` ${String(text || "").toLowerCase()} `;
  for (const [country, iso3, iso2, hints] of IPO_COUNTRY_HINTS) {
    if (hints.some((h) => hay.includes(h))) return { country, iso3, iso2 };
  }
  return { country: "Global", iso3: "", iso2: "" };
}

function ipoNewsCategory(title) {
  const t = String(title || "").toLowerCase();
  if (/withdraw|cancel|postpon|delay|pull(s|ed)? |scrap/.test(t)) return "withdrawal";
  if (/price band|pricing|priced|offer price|fixes price|sets price|valuation/.test(t)) return "pricing";
  if (/listed|listing|debut|debuts|surge|jump|gain|fall|drop|slide|trade/.test(t)) return "listing";
  if (/subscribe|subscription|oversubscrib|bids?|allotment|allot/.test(t)) return "subscription";
  if (/filing|files|prospectus|draft|s-1|regulator|approval|approves|sebi|sec |regulatory/.test(t)) return "filing";
  return "other";
}

function ipoNewsItem(title, link, publisher, publisherUrl, published, summary, official) {
  const geo = ipoNewsCountry(`${title} ${summary || ""}`);
  return {
    title: String(title || "").slice(0, 220),
    link,
    publisher: publisher || "Unknown publisher",
    publisherUrl: publisherUrl || "",
    published: published || "",
    summary: String(summary || "").slice(0, 300),
    category: ipoNewsCategory(title),
    official: !!official,
    sourceType: official ? "official" : "media",
    country: geo.country,
    countryIso: geo.iso3,
    countryIso2: geo.iso2,
  };
}

function parseGoogleNews(xml) {
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const out = [];
  for (const block of blocks) {
    const title = stripHtml(tagValue(block, ["title"]));
    const link = tagValue(block, ["link"]);
    if (!title || !link) continue;
    const pub = tagValue(block, ["pubDate"]);
    const time = pub ? Date.parse(pub) : NaN;
    const srcBlock = block.match(/<source[^>]*url=["']([^"']+)["'][^>]*>([\s\S]*?)<\/source>/i);
    const publisher = srcBlock ? stripHtml(srcBlock[2]) : "";
    const publisherUrl = srcBlock ? srcBlock[1] : "";
    const desc = stripHtml(tagValue(block, ["description"]));
    const host = publisherUrl.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "").toLowerCase();
    const official = publisher ? IPO_OFFICIAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) : false;
    // Google News descriptions repeat the headline and publisher. Keep only extra text.
    const cleaned = desc.replace(title, "").replace(publisher, "").replace(/\s-\s*$/, "").trim();
    out.push(ipoNewsItem(title, link, publisher, publisherUrl, Number.isFinite(time) ? new Date(time).toISOString() : "", cleaned.slice(0, 240), official));
  }
  return out;
}

function normalizeHeadline(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 12)
    .join(" ");
}

let ipoNewsLastGood = null;

function bingArticleUrl(link) {
  try {
    const u = new URL(link);
    const inner = u.searchParams.get("url");
    if (inner && /^https?:\/\//.test(inner)) return inner;
  } catch {
    /* keep the original link */
  }
  return link;
}

function parseBingNews(xml) {
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const out = [];
  for (const block of blocks) {
    const title = stripHtml(tagValue(block, ["title"]));
    const rawLink = tagValue(block, ["link"]);
    if (!title || !rawLink) continue;
    const link = bingArticleUrl(rawLink);
    const pub = tagValue(block, ["pubDate"]);
    const time = pub ? Date.parse(pub) : NaN;
    const publisher = stripHtml(tagValue(block, ["News:Source", "source"]));
    const desc = stripHtml(tagValue(block, ["description"]));
    let host = "";
    try {
      host = new URL(link).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      host = "";
    }
    const official = IPO_OFFICIAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
    out.push(ipoNewsItem(title, link, publisher, host ? `https://${host}` : "", Number.isFinite(time) ? new Date(time).toISOString() : "", desc.slice(0, 240), official));
  }
  return out;
}

async function produceIpoNews() {
  const items = [];
  const seenTitle = new Set();
  const seenLink = new Set();
  const log = [];
  const push = (item) => {
    const key = normalizeHeadline(item.title);
    if (!key || seenTitle.has(key) || seenLink.has(item.link)) return;
    seenTitle.add(key);
    seenLink.add(item.link);
    items.push(item);
  };
  let failed = 0;
  let googleCount = 0;
  let bingCount = 0;
  let extraCount = 0;
  const describe = (label, err) => {
    failed += 1;
    log.push(`${label}: ${String((err && err.message) || err).slice(0, 90)}`);
  };
  const firstBits = (xml) => String(xml || "").replace(/\s+/g, " ").slice(0, 70);
  // Google News is asked one query at a time. Bursts trigger its rate limit.
  for (const q of ["IPO when:3d", "IPO India when:3d"]) {
    try {
      const xml = await fetchText(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`, 8000);
      const list = parseGoogleNews(xml);
      googleCount += list.length;
      log.push(`google(${list.length}): ${firstBits(xml).slice(0, 40)}`);
      list.forEach(push);
    } catch (err) {
      describe("google", err);
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  // Bing News RSS is the fallback media feed. It gives a direct article link and a short summary.
  if (googleCount < 5) {
    try {
      const xml = await fetchText("https://www.bing.com/news/search?q=IPO%20OR%20%22initial%20public%20offering%22&format=RSS&count=40", 8000);
      const list = parseBingNews(xml);
      bingCount += list.length;
      log.push(`bing(${list.length})`);
      list.forEach(push);
    } catch (err) {
      describe("bing", err);
    }
  }
  // General business feeds that the site already mirrors. Only IPO-related items are kept.
  const IPO_WORDS = /\bipo\b|initial public offering|prospectus|public offering|stock market debut|listing debut|direct listing|goes public|going public|debuts on|\bspac\b/i;
  if (googleCount + bingCount < 5) {
    const fallbackFeeds = [
      { url: "https://feeds.a.dj.com/rss/RSSMarketsMain.xml", publisher: "The Wall Street Journal", publisherUrl: "https://www.wsj.com" },
      { url: "https://feeds.bbci.co.uk/news/business/rss.xml", publisher: "BBC News", publisherUrl: "https://www.bbc.com" },
      { url: "https://www.investing.com/rss/news_25.rss", publisher: "Investing.com", publisherUrl: "https://www.investing.com" },
    ];
    for (const feed of fallbackFeeds) {
      try {
        const list = parseFeed(await fetchText(feed.url, 8000));
        let kept = 0;
        for (const item of list) {
          const plain = stripHtml(item.title);
          if (!IPO_WORDS.test(plain)) continue;
          kept += 1;
          extraCount += 1;
          push(ipoNewsItem(plain, item.link, feed.publisher, feed.publisherUrl, item.published, "", false));
        }
        log.push(`${feed.publisher}(${kept}/${list.length})`);
      } catch (err) {
        describe(feed.publisher, err);
      }
    }
  }
  // Official feeds. SEC items are kept only when the headline is about a listing.
  const officialFeeds = [
    { url: "https://www.sec.gov/news/pressreleases.rss", publisher: "U.S. Securities and Exchange Commission", publisherUrl: "https://www.sec.gov", filter: /ipo|initial public offering|exchange.{0,20}listing|going public/i, secUa: true },
    { url: "https://www.nasdaq.com/feed/rssoutbound?category=IPOs", publisher: "Nasdaq", publisherUrl: "https://www.nasdaq.com", filter: null, secUa: false },
  ];
  for (const feed of officialFeeds) {
    try {
      const xml = await fetchText(feed.url, 9000, feed.secUa ? { "user-agent": SEC_UA } : { accept: "application/rss+xml, application/xml, */*" });
      const list = parseFeed(xml);
      let kept = 0;
      for (const item of list.slice(0, 25)) {
        const plain = stripHtml(item.title);
        if (feed.filter && !feed.filter.test(plain)) continue;
        kept += 1;
        push(ipoNewsItem(plain, item.link, feed.publisher, feed.publisherUrl, item.published, "", true));
      }
      log.push(`${feed.publisher}(${kept}/${list.length}): ${list.length ? "rss" : firstBits(xml).slice(0, 40)}`);
    } catch (err) {
      describe(feed.publisher, err);
    }
  }
  items.sort((a, b) => Date.parse(b.published || "0") - Date.parse(a.published || "0"));
  return { items: items.slice(0, 80), mediaCount: googleCount + bingCount + extraCount, googleCount, bingCount, extraCount, failed, log };
}

async function syncNewsToDb(db) {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  try {
    const { items, mediaCount, googleCount, bingCount, extraCount, failed, log } = await produceIpoNews();
    if (!items.length) throw new Error(`No headlines returned (${log.join(" | ").slice(0, 160)})`);
    const labels = [];
    if (googleCount > 0) labels.push("Google News RSS");
    if (bingCount > 0) labels.push("Bing News RSS");
    if (extraCount > 0) labels.push("WSJ, BBC and Investing.com business feeds");
    const source = labels.length ? `${labels.join(", ")} plus official SEC and Nasdaq feeds` : "Official feeds only (SEC, Nasdaq)";
    const fetchedAt = new Date().toISOString();
    // Compare with the stored headlines and write only new or changed ones.
    const existing = new Map();
    try {
      const res = await db.prepare("SELECT * FROM ipo_news").all();
      for (const r of res.results || []) existing.set(r.id, r);
    } catch {
      existing.clear();
    }
    const stmts = [];
    const upsert = db.prepare("INSERT INTO ipo_news (id, title, link, publisher, publisher_url, published_at, summary, category, official, source_type, country, country_iso, country_iso2, first_seen, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title = excluded.title, link = excluded.link, publisher = excluded.publisher, publisher_url = excluded.publisher_url, published_at = excluded.published_at, summary = excluded.summary, category = excluded.category, official = excluded.official, source_type = excluded.source_type, country = excluded.country, country_iso = excluded.country_iso, country_iso2 = excluded.country_iso2, updated_at = excluded.updated_at");
    let changed = 0;
    for (const it of items) {
      const key = normalizeHeadline(it.title) || it.link;
      if (!key) continue;
      const fields = [
        it.title || "",
        it.link || "",
        it.publisher || "",
        it.publisherUrl || "",
        it.published || "",
        it.summary || "",
        it.category || "",
        it.official ? 1 : 0,
        it.sourceType || (it.official ? "official" : "media"),
        it.country || "",
        it.countryIso || "",
        it.countryIso2 || "",
      ];
      const prev = existing.get(key);
      if (
        prev &&
        prev.title === fields[0] &&
        prev.link === fields[1] &&
        prev.publisher === fields[2] &&
        prev.publisher_url === fields[3] &&
        prev.published_at === fields[4] &&
        prev.summary === fields[5] &&
        prev.category === fields[6] &&
        prev.official === fields[7] &&
        prev.source_type === fields[8] &&
        prev.country === fields[9] &&
        prev.country_iso === fields[10] &&
        prev.country_iso2 === fields[11]
      ) {
        continue;
      }
      stmts.push(upsert.bind(key, ...fields, fetchedAt, fetchedAt));
      changed += 1;
    }
    // Keep the newest 400 headlines; prune only when the table grows past that.
    if (existing.size + changed > 400) {
      stmts.push(db.prepare("DELETE FROM ipo_news WHERE id NOT IN (SELECT id FROM ipo_news ORDER BY published_at DESC, updated_at DESC LIMIT 400)"));
    }
    if (stmts.length) await db.batch(stmts);
    const state = { fetchedAt, source, mediaCount, failedFeeds: failed, count: items.length };
    await dbSetState(db, "news", state);
    if (changed > 0) await dbLog(db, "news", "IPO headlines", mediaCount > 0 ? "ok" : "partial", `${changed} new or changed headlines (${items.length} in feed); media groups that answered: ${mediaCount}; feeds that failed: ${failed}`, changed, startedAt, Date.now() - t0);
    return { ...state, changed };
  } catch (err) {
    if (err && err.code === "WRITE_BUDGET") throw err;
    const message = String((err && err.message) || err);
    await dbLog(db, "news", "IPO headlines", "failed", message, 0, startedAt, Date.now() - t0);
    await dbSetState(db, "fail:news", { at: new Date().toISOString(), error: message.slice(0, 160) });
    throw err;
  }
}

async function dbReadNews(db, state) {
  let rows = [];
  try {
    const res = await db.prepare("SELECT * FROM ipo_news ORDER BY published_at DESC, updated_at DESC LIMIT 80").all();
    rows = res.results || [];
  } catch {
    return { status: "unavailable", fetchedAt: new Date().toISOString(), source: "Stored IPO news", items: [] };
  }
  const items = rows.map((r) => ({
    title: r.title || "",
    link: r.link || "",
    publisher: r.publisher || "Unknown publisher",
    publisherUrl: r.publisher_url || "",
    published: r.published_at || "",
    summary: r.summary || "",
    category: r.category || "",
    official: !!r.official,
    sourceType: r.source_type || (r.official ? "official" : "media"),
    country: r.country || "",
    countryIso: r.country_iso || "",
    countryIso2: r.country_iso2 || "",
  }));
  return {
    status: items.length ? "connected" : "unavailable",
    fetchedAt: (state && state.fetchedAt) || new Date().toISOString(),
    source: (state && state.source) || "Stored IPO news",
    note: "Media items link to the publisher or through the news index. Official items link directly to the institution.",
    failedFeeds: (state && state.failedFeeds) || 0,
    items,
    stored: true,
  };
}

async function ipoNews(force, env) {
  const db = await ipoDb(env);
  if (db) {
    const state = await dbGetState(db, "news");
    const stored = await dbReadNews(db, state);
    // Page requests never write to the database. Server sync jobs do all collection.
    if (stored.items.length > 0) return stored;
  }
  return ipoNewsCached(force);
}

/** Fallback for copies without a database (local dev): in-memory and edge cache only. */
async function ipoNewsCached(force) {
  const now = Date.now();
  if (!force && ipoNewsLastGood && now - ipoNewsLastGood.at < 5 * 60_000) return ipoNewsLastGood.value;
  let cf = null;
  try {
    cf = typeof caches !== "undefined" ? caches.default : null;
  } catch {
    cf = null;
  }
  const freshKey = new Request("https://akverse.local/cache/ipo-news-v3", { method: "GET" });
  const lastKey = new Request("https://akverse.local/cache/ipo-news-lastgood", { method: "GET" });
  if (!force && cf) {
    try {
      const found = await cf.match(freshKey);
      if (found) {
        const value = await found.json();
        ipoNewsLastGood = { at: now, value };
        return value;
      }
    } catch {
      /* cache is optional */
    }
  }
  const put = async (key, value, maxAge) => {
    if (!cf) return;
    try {
      await cf.put(key, new Response(JSON.stringify(value), { headers: { "content-type": "application/json", "cache-control": `public, max-age=${maxAge}` } }));
    } catch {
      /* cache is optional */
    }
  };
  const { items, mediaCount, googleCount, bingCount, extraCount, failed, log } = await produceIpoNews();
  const diag = log.join(" | ");
  if (mediaCount > 0 && items.length) {
    const labels = [];
    if (googleCount > 0) labels.push("Google News RSS");
    if (bingCount > 0) labels.push("Bing News RSS");
    if (extraCount > 0) labels.push("WSJ, BBC and Investing.com business feeds");
    const source = `${labels.join(", ")} plus official SEC and Nasdaq feeds`;
    const value = {
      status: "connected",
      fetchedAt: new Date().toISOString(),
      source,
      note: "Media items link to the publisher or through the news index. Official items link directly to the institution.",
      failedFeeds: failed,
      diagnostics: diag,
      items,
    };
    ipoNewsLastGood = { at: now, value };
    await put(freshKey, value, 300);
    await put(lastKey, value, 7200);
    return value;
  }
  // Every media query failed. Keep the last verified headlines instead of replacing them with almost nothing.
  let last = ipoNewsLastGood ? ipoNewsLastGood.value : null;
  if (!last && cf) {
    try {
      const found = await cf.match(lastKey);
      if (found) last = await found.json();
    } catch {
      /* cache is optional */
    }
  }
  if (last) {
    return {
      ...last,
      stale: true,
      failedFeeds: failed,
      warning: "The media feeds did not answer. Showing the last verified headlines.",
    };
  }
  return {
    status: items.length ? "connected" : "unavailable",
    fetchedAt: new Date().toISOString(),
    source: "Official feeds only (SEC, Nasdaq)",
    note: "The media news feeds did not answer. Only official items are shown.",
    failedFeeds: failed,
    diagnostics: diag,
    items,
  };
}

/* ---------------- Scheduled background collection ---------------- */

function monthOffset(month, delta) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Older months not yet stored: first this year Jan..last month, then the previous year.
 * One month per hour at most, so the daily row-write allowance is not drained by backfill.
 * History before the previous year is stored on demand when a visitor opens that month.
 */
async function pickBackfillMonths(db, now, limit) {
  const cur = currentUtcMonth();
  const year = now.getUTCFullYear();
  const last = await dbGetState(db, "backfill");
  if (last && last.at && now.getTime() - Date.parse(last.at) < 60 * 60_000) return [];
  let stored = new Set();
  try {
    const res = await db.prepare("SELECT key, value FROM ipo_sync_state WHERE key LIKE 'month:%'").all();
    for (const row of res.results || []) {
      try {
        if (JSON.parse(row.value || "{}").status === "connected") stored.add(row.key.slice(6));
      } catch {
        /* ignore unreadable state */
      }
    }
  } catch {
    return [];
  }
  const candidates = [];
  for (let m = 1; m < Number(cur.slice(5)); m++) candidates.push(`${year}-${String(m).padStart(2, "0")}`);
  for (let m = 12; m >= 1; m--) candidates.push(`${year - 1}-${String(m).padStart(2, "0")}`);
  const out = [];
  for (const month of candidates) {
    if (out.length >= limit) break;
    if (stored.has(month)) continue;
    const fail = await dbGetState(db, `fail:month:${month}`);
    if (fail && fail.at && now.getTime() - Date.parse(fail.at) < 60 * 60_000) continue;
    out.push(month);
  }
  if (out.length) await dbSetState(db, "backfill", { at: now.toISOString(), months: out });
  return out;
}

/* ---------------- Sync safety: auth, lock, write budget, dry-run ---------------- */

const SYNC_DEFAULT_DAILY_BUDGET = 8000;
const SYNC_DEFAULT_MAX_RUN = 300;
const SYNC_LOCK_LEASE_MS = 4 * 60_000;
const SYNC_SIG_WINDOW_MS = 5 * 60_000;

function timingSafeEqualStr(a, b) {
  const x = new TextEncoder().encode(String(a || ""));
  const y = new TextEncoder().encode(String(b || ""));
  if (!x.length || x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Checks sync credentials. Accepts either:
 *   x-akverse-token: <SYNC_TOKEN>
 *   x-akverse-timestamp + x-akverse-signature = hex(HMAC-SHA256(SYNC_TOKEN, ts + "\n" + METHOD + "\n" + pathname + search))
 * Open when SYNC_TOKEN is configured. A missing SYNC_TOKEN locks sync routes.
 */
async function authorizeSync(request, env, url) {
  const secret = (env && env.SYNC_TOKEN) || "";
  if (!secret) return { ok: false, status: 503, message: "Sync is locked: SYNC_TOKEN is not set on the site." };
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const token = request.headers.get("x-akverse-token") || bearer;
  if (token && timingSafeEqualStr(token, secret)) return { ok: true };
  const ts = request.headers.get("x-akverse-timestamp") || "";
  const sig = (request.headers.get("x-akverse-signature") || "").toLowerCase();
  if (ts && sig) {
    const t = Number(ts);
    if (Number.isFinite(t) && Math.abs(Date.now() - t) <= SYNC_SIG_WINDOW_MS) {
      const expected = await hmacHex(secret, `${ts}\n${request.method.toUpperCase()}\n${url.pathname}${url.search}`);
      if (timingSafeEqualStr(sig, expected)) return { ok: true };
    }
  }
  return { ok: false, status: 401, message: "Missing or invalid sync credentials." };
}

function writeKind(sql) {
  return /^\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)\b/i.test(String(sql || ""));
}

/**
 * Wraps a D1 database so every write counts against the per-run limit.
 * A write that would pass the limit throws an error with code WRITE_BUDGET.
 * In dry-run mode writes are counted but not executed.
 */
function guardDb(rawDb, opts) {
  const maxWrites = Math.max(0, Number(opts.maxWrites) || 0);
  const dryRun = !!opts.dryRun;
  const stats = { writes: 0, statements: [] };
  const kindOf = (sql) => (String(sql || "").trim().split(/\s+/)[0] || "").toUpperCase();
  const spend = (kind, est) => {
    const n = Math.max(1, Number(est) || 1);
    if (!dryRun && stats.writes + n > maxWrites) {
      const err = new Error(`Write budget reached after ${stats.writes} writes (limit ${maxWrites})`);
      err.code = "WRITE_BUDGET";
      throw err;
    }
    stats.writes += n;
    if (stats.statements.length < 60) stats.statements.push(`${kind} ${dryRun ? "~+" : "+"}${n}`);
  };
  const wrapStmt = (raw, sql) => ({
    raw,
    sql,
    bind(...args) {
      return wrapStmt(raw.bind(...args), sql);
    },
    first(...a) {
      return raw.first(...a);
    },
    all(...a) {
      return raw.all(...a);
    },
    async run() {
      if (!writeKind(sql)) return raw.run();
      spend(kindOf(sql), 1);
      if (dryRun) return { success: true, meta: { changes: 0 }, dryRun: true };
      return raw.run();
    },
  });
  const db = {
    prepare(sql) {
      return wrapStmt(rawDb.prepare(sql), sql);
    },
    async batch(stmts) {
      const list = stmts || [];
      const raws = list.map((s) => (s && s.raw ? s.raw : s));
      const writes = list.filter((s) => s && s.sql && writeKind(s.sql));
      if (writes.length) spend(kindOf(writes[0].sql), writes.length);
      if (dryRun || !raws.length) return raws.map(() => ({ success: true, meta: { changes: 0 }, dryRun }));
      return rawDb.batch(raws);
    },
  };
  return { db, stats };
}

function utcDay(date) {
  return date.toISOString().slice(0, 10);
}

function dailyWriteLimit(env) {
  const n = Number(env && env.SYNC_DAILY_WRITE_BUDGET);
  return Number.isFinite(n) && n >= 0 ? n : SYNC_DEFAULT_DAILY_BUDGET;
}

async function readDailyBudget(db, day) {
  const state = await dbGetState(db, `budget:${day}`);
  return { day, writes: Math.max(0, Number(state && state.writes) || 0) };
}

async function storeDailyBudget(db, budget) {
  try {
    await db
      .prepare("INSERT INTO ipo_sync_state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
      .bind(`budget:${budget.day}`, JSON.stringify({ day: budget.day, writes: budget.writes }), new Date().toISOString())
      .run();
  } catch {
    /* budget bookkeeping is best effort */
  }
}

const IPO_SYNC_STAGES = new Set(["calendar", "india", "news", "all"]);

/**
 * Background collection. An outside pinger calls the authenticated sync route:
 *   GET /api/sync/run?stage=calendar|india|news|all   (or /api/ipo?view=run&stage=...)
 *   add &dryRun=1 to estimate writes without changing data.
 * Each stage does only the work that is due. A lease prevents overlapping jobs,
 * and a write guard stops the job before the daily write budget is passed.
 */
async function runSyncRequest(env, stage, opts = {}) {
  const rawDb = await ipoDb(env);
  const dryRun = !!opts.dryRun;
  if (!rawDb) return { status: "no-database", stage, dryRun, message: "No database is attached to this copy of the site." };
  const now = new Date();
  const nowMs = now.getTime();
  const day = utcDay(now);
  const dailyLimit = dailyWriteLimit(env);
  const maxRun = Math.max(1, Number(env && env.SYNC_MAX_WRITES_PER_RUN) || SYNC_DEFAULT_MAX_RUN);
  const daily = await readDailyBudget(rawDb, day);
  const remaining = Math.max(0, dailyLimit - daily.writes);
  const base = { stage, dryRun, budget: { day, limit: dailyLimit, used: daily.writes, remaining }, at: now.toISOString() };
  if (!dryRun && remaining <= 4) {
    return { status: "budget-exhausted", ...base, summary: [], message: "Daily database write budget is used up. No writes were made." };
  }
  if (!dryRun) {
    let acquired = false;
    try {
      const r = await rawDb
        .prepare(
          "INSERT INTO ipo_sync_state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at WHERE ipo_sync_state.updated_at < ?",
        )
        .bind(`lock:${stage}`, JSON.stringify({ stage, at: now.toISOString() }), now.toISOString(), new Date(nowMs - SYNC_LOCK_LEASE_MS).toISOString())
        .run();
      acquired = !!(r && r.meta && Number(r.meta.changes));
    } catch {
      acquired = false;
    }
    if (!acquired) return { status: "busy", ...base, summary: [], message: "Another sync for this stage is already running." };
  }
  const bookkeeping = 4; // lock acquire, lock release, cron state, budget row
  const runLimit = dryRun ? Number.MAX_SAFE_INTEGER : Math.max(1, Math.min(maxRun, remaining - bookkeeping));
  const { db, stats } = guardDb(rawDb, { dryRun, maxWrites: runLimit });
  const summary = [];
  let stopped = false;
  const due = (at, ttl) => !at || !Number.isFinite(Date.parse(at)) || nowMs - Date.parse(at) > ttl;
  const job = async (name, fn) => {
    if (stopped) return;
    try {
      const text = await fn();
      if (text) summary.push(`${name}: ${text}`);
    } catch (err) {
      if (err && err.code === "WRITE_BUDGET") {
        stopped = true;
        summary.push(`${name}: stopped by write budget`);
        return;
      }
      summary.push(dryRun ? `${name}: failed (${String((err && err.message) || err).slice(0, 80)})` : `${name}: failed`);
    }
  };
  if (stage === "calendar" || stage === "all") {
    const cur = currentUtcMonth();
    const prev = monthOffset(cur, -1);
    await job(`calendar ${cur}`, async () => {
      const st = await dbGetState(db, `month:${cur}`);
      if (!due(st && st.fetchedAt, 15 * 60_000)) return "";
      const v = await syncMonthToDb(db, cur);
      return `${v.deals.length} deals, ${v.changed} changed`;
    });
    await job(`calendar ${prev}`, async () => {
      const st = await dbGetState(db, `month:${prev}`);
      if (!due(st && st.fetchedAt, 20 * 60 * 60_000)) return "";
      const v = await syncMonthToDb(db, prev);
      return `${v.deals.length} deals, ${v.changed} changed`;
    });
    if (!stopped && !dryRun) {
      for (const month of await pickBackfillMonths(db, now, 1)) {
        await job(`backfill ${month}`, async () => {
          const v = await syncMonthToDb(db, month);
          return `${v.deals.length} deals, ${v.changed} changed`;
        });
      }
    }
  }
  if ((stage === "india" || stage === "all") && !stopped) {
    await job("india", async () => {
      const st = await dbGetState(db, "india");
      if (!due(st && st.fetchedAt, 10 * 60_000)) return "";
      const fail = await dbGetState(db, "fail:india");
      if (fail && fail.at && nowMs - Date.parse(fail.at) < IPO_RETRY_BACKOFF) return "";
      const v = await syncIndiaToDb(db);
      return `${v.deals.length} issues, ${v.changed} changed, ${(v.subscriptionSnapshots && v.subscriptionSnapshots.changed) || 0} subscription snapshots`;
    });
  }
  if ((stage === "news" || stage === "all") && !stopped) {
    await job("news", async () => {
      const st = await dbGetState(db, "news");
      if (!due(st && st.fetchedAt, 10 * 60_000)) return "";
      const fail = await dbGetState(db, "fail:news");
      if (fail && fail.at && nowMs - Date.parse(fail.at) < IPO_RETRY_BACKOFF) return "";
      const st2 = await syncNewsToDb(db);
      return `${st2.count} headlines, ${st2.changed} changed`;
    });
  }
  if (!dryRun && !stopped) {
    await job("prune logs", async () => {
      const cutoff = new Date(nowMs - 45 * 86400_000).toISOString();
      const row = await db.prepare("SELECT COUNT(*) AS n FROM ipo_sync_logs WHERE started_at < ?").bind(cutoff).first();
      if (!row || !Number(row.n)) return "";
      await db.prepare("DELETE FROM ipo_sync_logs WHERE started_at < ?").bind(cutoff).run();
      return `${Number(row.n)} old log rows removed`;
    });
  }
  if (!dryRun) {
    const used = Math.min(dailyLimit, daily.writes + stats.writes + bookkeeping);
    try {
      if (!stopped) await dbSetState(db, "cron", { lastRun: now.toISOString(), stage, summary });
    } catch {
      /* best effort */
    }
    await storeDailyBudget(rawDb, { day, writes: used });
    try {
      await rawDb.prepare("DELETE FROM ipo_sync_state WHERE key = ?").bind(`lock:${stage}`).run();
    } catch {
      /* the lease expires on its own */
    }
    if (stopped) summary.push("Stopped safely at the write budget. Remaining work runs on the next schedule.");
    return {
      status: "connected",
      ...base,
      summary,
      writes: stats.writes + bookkeeping,
      budget: { day, limit: dailyLimit, used, remaining: Math.max(0, dailyLimit - used) },
    };
  }
  return {
    status: "connected",
    ...base,
    summary,
    writes: 0,
    estimatedWrites: stats.writes,
    statements: stats.statements.slice(0, 40),
  };
}

async function healthReport(env) {
  const now = new Date();
  const day = utcDay(now);
  const dailyLimit = dailyWriteLimit(env);
  const base = { status: "ok", time: now.toISOString(), lowWrite: true, syncAuthConfigured: !!(env && env.SYNC_TOKEN) };
  const db = await ipoDb(env);
  if (!db) return { ...base, db: false, budget: { day, limit: dailyLimit, used: 0, remaining: dailyLimit }, lastSuccess: {} };
  const [budgetRow, cron, india, news, budgetToday] = await Promise.all([
    readDailyBudget(db, day),
    dbGetState(db, "cron"),
    dbGetState(db, "india"),
    dbGetState(db, "news"),
    dbGetState(db, `budget:${day}`),
  ]);
  let lastMonth = null;
  try {
    const rows = (await db.prepare("SELECT key, value FROM ipo_sync_state WHERE key LIKE 'month:%'").all()).results || [];
    for (const row of rows) {
      try {
        const v = JSON.parse(row.value || "{}");
        if (v.fetchedAt && (!lastMonth || Date.parse(v.fetchedAt) > Date.parse(lastMonth.fetchedAt))) {
          lastMonth = { month: row.key.slice(6), fetchedAt: v.fetchedAt };
        }
      } catch {
        /* ignore unreadable state */
      }
    }
  } catch {
    lastMonth = null;
  }
  return {
    ...base,
    db: true,
    budget: { day, limit: dailyLimit, used: budgetRow.writes, remaining: Math.max(0, dailyLimit - budgetRow.writes) },
    lastSuccess: {
      ipoCalendar: lastMonth ? lastMonth.fetchedAt : null,
      ipoCalendarMonth: lastMonth ? lastMonth.month : null,
      ipoIndia: (india && india.fetchedAt) || null,
      ipoNews: (news && news.fetchedAt) || null,
      lastRun: (cron && cron.lastRun) || null,
    },
    lastRun: cron || null,
    budgetStored: !!budgetToday,
  };
}

async function ipoSyncStatus(env) {
  const db = await ipoDb(env);
  if (!db) return { status: "no-database", db: false, lowWrite: true, message: "No database is attached to this copy of the site." };
  try {
    const cron = await dbGetState(db, "cron");
    const monthRows = (await db.prepare("SELECT key, value FROM ipo_sync_state WHERE key LIKE 'month:%'").all()).results || [];
    const months = [];
    for (const row of monthRows) {
      try {
        const v = JSON.parse(row.value || "{}");
        if (v.status === "connected" && v.fetchedAt) months.push({ month: row.key.slice(6), fetchedAt: v.fetchedAt, deals: v.stored || 0 });
      } catch {
        /* ignore unreadable state */
      }
    }
    months.sort((a, b) => (a.month < b.month ? -1 : 1));
    const count = async (table) => {
      try {
        const r = await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first();
        return r ? Number(r.n) : 0;
      } catch {
        return 0;
      }
    };
    const [deals, events, news, logs] = await Promise.all([count("ipo_deals"), count("ipo_calendar_events"), count("ipo_news"), count("ipo_sync_logs")]);
    let recentLogs = [];
    try {
      recentLogs = (await db.prepare("SELECT job, target, status, message, items, duration_ms, started_at FROM ipo_sync_logs ORDER BY id DESC LIMIT 15").all()).results || [];
    } catch {
      recentLogs = [];
    }
    // lowWrite: true marks the version that writes only changed rows. The scheduled workflow waits for this flag.
    const day = utcDay(new Date());
    const budgetToday = await readDailyBudget(db, day);
    const dailyLimit = dailyWriteLimit(env);
    return {
      status: "connected",
      db: true,
      lowWrite: true,
      syncAuthConfigured: !!(env && env.SYNC_TOKEN),
      cron: cron || null,
      months,
      counts: { deals, events, news, logs },
      recentLogs,
      budget: { day, limit: dailyLimit, used: budgetToday.writes, remaining: Math.max(0, dailyLimit - budgetToday.writes) },
      lastSuccess: { india: (await dbGetState(db, "india")) || null, news: (await dbGetState(db, "news")) || null },
    };
  } catch (err) {
    return { status: "unavailable", db: true, message: String((err && err.message) || err) };
  }
}

/* ------------------------------------------------------------------ */
/* TARIFF INTELLIGENCE — read-only global trade and tariff data         */
/* ------------------------------------------------------------------ */

const TARIFF_YEAR_MIN = 2015;
const TARIFF_YEAR_MAX = 2024;
const TARIFF_MFN_INDICATOR = "TM.TAX.MRCH.WM.AR.ZS";
const TARIFF_AGREEMENTS = [
  {
    id: "rcep",
    name: "Regional Comprehensive Economic Partnership (RCEP)",
    participants: ["AUS", "BRN", "KHM", "CHN", "IDN", "JPN", "KOR", "LAO", "MYS", "MMR", "NZL", "PHL", "SGP", "THA", "VNM"],
    effective: "2022-01-01",
    note: "Entered into force for the first ratifying members on 1 Jan 2022; dates differ by member.",
    coverage: "Goods, services, investment and rules of origin. Tariff schedules are country-specific.",
    sourceUrl: "https://rcepsec.org/",
  },
  {
    id: "usmca",
    name: "United States–Mexico–Canada Agreement (USMCA)",
    participants: ["USA", "MEX", "CAN"],
    effective: "2020-07-01",
    note: "Replaced NAFTA on 1 July 2020.",
    coverage: "Goods, services, investment, digital trade and rules of origin.",
    sourceUrl: "https://ustr.gov/trade-agreements/free-trade-agreements/united-states-mexico-canada-agreement",
  },
  {
    id: "cptpp",
    name: "Comprehensive and Progressive Agreement for Trans-Pacific Partnership (CPTPP)",
    participants: ["AUS", "BRN", "CAN", "CHL", "JPN", "MYS", "MEX", "NZL", "PER", "SGP", "VNM", "GBR"],
    effective: "2018-12-30",
    note: "Entered into force on 30 Dec 2018; the United Kingdom acceded on 24 Dec 2024. Dates differ by member.",
    coverage: "Goods, services and investment. Tariff elimination schedules differ by member and product.",
    sourceUrl: "https://www.mfat.govt.nz/en/trade/free-trade-agreements/free-trade-agreements-in-force/cptpp",
  },
  {
    id: "eu-japan",
    name: "EU–Japan Economic Partnership Agreement",
    participants: ["AUT", "BEL", "BGR", "HRV", "CYP", "CZE", "DNK", "EST", "FIN", "FRA", "DEU", "GRC", "HUN", "IRL", "ITA", "LVA", "LTU", "LUX", "MLT", "NLD", "POL", "PRT", "ROU", "SVK", "SVN", "ESP", "SWE", "JPN"],
    effective: "2019-02-01",
    note: "Entered into force on 1 Feb 2019.",
    coverage: "Goods, services, procurement and regulatory cooperation. Preferential rates need origin evidence.",
    sourceUrl: "https://policy.trade.ec.europa.eu/eu-trade-relationships-country-and-region/countries-and-regions/japan_en",
  },
  {
    id: "eu-singapore",
    name: "EU–Singapore Free Trade Agreement",
    participants: ["AUT", "BEL", "BGR", "HRV", "CYP", "CZE", "DNK", "EST", "FIN", "FRA", "DEU", "GRC", "HUN", "IRL", "ITA", "LVA", "LTU", "LUX", "MLT", "NLD", "POL", "PRT", "ROU", "SVK", "SVN", "ESP", "SWE", "SGP"],
    effective: "2019-11-21",
    note: "Entered into force on 21 Nov 2019.",
    coverage: "Goods, services, investment and procurement. Origin rules apply.",
    sourceUrl: "https://policy.trade.ec.europa.eu/eu-trade-relationships-country-and-region/countries-and-regions/singapore_en",
  },
  {
    id: "india-uae",
    name: "India–United Arab Emirates Comprehensive Economic Partnership Agreement (CEPA)",
    participants: ["IND", "ARE"],
    effective: "2022-05-01",
    note: "Entered into force on 1 May 2022.",
    coverage: "Goods, services and investment. Preferential tariff lines are defined in national schedules.",
    sourceUrl: "https://commerce.gov.in/trade-agreements/",
  },
  {
    id: "afcfta",
    name: "African Continental Free Trade Area (AfCFTA)",
    participants: ["DZA", "AGO", "BEN", "BWA", "BFA", "BDI", "CPV", "CMR", "CAF", "TCD", "COM", "COG", "COD", "CIV", "DJI", "EGY", "GNQ", "ERI", "SWZ", "ETH", "GAB", "GMB", "GHA", "GIN", "GNB", "KEN", "LSO", "LBR", "LBY", "MDG", "MWI", "MLI", "MRT", "MUS", "MAR", "MOZ", "NAM", "NER", "NGA", "RWA", "STP", "SEN", "SYC", "SLE", "SOM", "ZAF", "SSD", "SDN", "TZA", "TGO", "TUN", "UGA", "ZMB", "ZWE"],
    effective: "2019-05-30",
    note: "Agreement entered into force on 30 May 2019; guided trade started on 1 Jan 2021. Tariff schedules are phased and not uniform.",
    coverage: "Goods, services, investment, competition and digital trade protocols.",
    sourceUrl: "https://au.int/en/afcfta",
  },
  {
    id: "atiga",
    name: "ASEAN Trade in Goods Agreement (ATIGA)",
    participants: ["BRN", "KHM", "IDN", "LAO", "MYS", "MMR", "PHL", "SGP", "THA", "VNM"],
    effective: "2010-05-17",
    note: "Signed 26 Feb 2009; entered into force 17 May 2010.",
    coverage: "Tariff reduction and elimination among ASEAN members, with country-specific sensitivities.",
    sourceUrl: "https://asean.org/our-communities/economic-community/trade-in-goods/",
  },
  {
    id: "mercosur",
    name: "Mercosur",
    participants: ["ARG", "BRA", "PRY", "URY"],
    effective: "1995-01-01",
    note: "Customs union started on 1 Jan 1995 under the Treaty of Asunción (1991).",
    coverage: "Common external tariff with national exceptions and special regimes.",
    sourceUrl: "https://www.mercosur.int/",
  },
];

function tariffYear(value) {
  const y = Number(value);
  if (!Number.isInteger(y)) return 2021;
  return Math.min(TARIFF_YEAR_MAX, Math.max(TARIFF_YEAR_MIN, y));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** World Bank country metadata + UN Comtrade reporter codes. Cached for a day. */
async function tariffMeta() {
  return cachedJson("tariff:meta-v1", 24 * 3600_000, false, async () => {
    const [payload, reporters] = await Promise.all([
      fetchJson("https://api.worldbank.org/v2/country?format=json&per_page=400", 16000),
      fetchJson("https://comtradeapi.un.org/files/v1/app/reference/Reporters.json", 16000),
    ]);
    const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
    const countries = {};
    for (const r of rows) {
      if (!r || !r.id || r.id.length !== 3 || !r.iso2Code) continue;
      if (!r.region || r.region.value === "Aggregates") continue;
      countries[r.id] = {
        iso3: r.id,
        iso2: r.iso2Code,
        name: r.name,
        region: (r.region.value || "").trim(),
        income: (r.incomeLevel && r.incomeLevel.value) || "",
      };
    }
    const byIso3 = {};
    const byCode = {};
    for (const r of Array.isArray(reporters && reporters.results) ? reporters.results : []) {
      if (!r || r.isGroup || !r.reporterCodeIsoAlpha3 || r.entryExpiredDate) continue;
      const iso3 = String(r.reporterCodeIsoAlpha3).toUpperCase();
      byIso3[iso3] = { code: Number(r.reporterCode), name: r.text || r.reporterDesc || iso3 };
      byCode[String(r.reporterCode)] = iso3;
    }
    return { status: "connected", fetchedAt: new Date().toISOString(), source: "World Bank country metadata + UN Comtrade reporter list", countries, byIso3, byCode };
  });
}

/** All-country simple average applied MFN tariff series from World Bank WDI via DBnomics. */
async function tariffWbMap() {
  return cachedJson("tariff:wb-map-v1", 12 * 3600_000, false, async () => {
    const dimensions = encodeURIComponent(JSON.stringify({ indicator: [TARIFF_MFN_INDICATOR] }));
    const payload = await fetchJson(
      `https://api.db.nomics.world/v22/series/WB/WDI?dimensions=${dimensions}&observations=1&limit=300`,
      22000,
    );
    const docs = payload && payload.series && Array.isArray(payload.series.docs) ? payload.series.docs : [];
    if (!docs.length) throw new Error("World Bank tariff data unavailable");
    const tariffsByYear = {};
    const latestByIso3 = {};
    let providerUpdated = "";
    for (const d of docs) {
      const iso3 = d && d.dimensions && d.dimensions.country;
      if (!iso3) continue;
      if (d.indexed_at && d.indexed_at > providerUpdated) providerUpdated = d.indexed_at;
      const periods = d.period || [];
      const values = d.value || [];
      for (let i = 0; i < periods.length; i++) {
        const raw = values[i];
        if (raw === "NA" || raw === null || raw === undefined || !Number.isFinite(Number(raw))) continue;
        const y = String(periods[i]);
        const value = Math.round(Number(raw) * 100) / 100;
        if (!tariffsByYear[y]) tariffsByYear[y] = {};
        tariffsByYear[y][iso3] = value;
        if (!latestByIso3[iso3] || Number(y) > latestByIso3[iso3].year) latestByIso3[iso3] = { value, year: Number(y) };
      }
    }
    if (!Object.keys(latestByIso3).length) throw new Error("No tariff observations in provider payload");
    return {
      status: "connected",
      fetchedAt: new Date().toISOString(),
      indicator: TARIFF_MFN_INDICATOR,
      indicatorName: "Simple average applied MFN tariff, all products",
      unit: "%",
      source: "World Bank WDI (via DBnomics) · WITS / UNCTAD TRAINS tariff statistics",
      providerUpdated,
      tariffsByYear,
      latestByIso3,
    };
  });
}

function seriesLatestAtOrBefore(doc, maxYear) {
  const periods = (doc && doc.period) || [];
  const values = (doc && doc.value) || [];
  let best = null;
  for (let i = 0; i < periods.length; i++) {
    const y = Number(periods[i]);
    const raw = values[i];
    if (y > maxYear || raw === "NA" || raw === null || raw === undefined) continue;
    if (!Number.isFinite(Number(raw))) continue;
    if (!best || y > best.year) best = { year: y, value: Math.round(Number(raw) * 100) / 100 };
  }
  return best;
}

async function tariffWbCountry(iso3, year) {
  return cachedJson(`tariff:wb-country:${iso3}:${year}`, 12 * 3600_000, false, async () => {
    const ids = [TARIFF_MFN_INDICATOR, "NE.EXP.GNFS.CD", "NE.IMP.GNFS.CD"];
    const dimensions = encodeURIComponent(JSON.stringify({ country: [iso3], indicator: ids }));
    const payload = await fetchJson(
      `https://api.db.nomics.world/v22/series/WB/WDI?dimensions=${dimensions}&observations=1`,
      20000,
    );
    const docs = payload && payload.series && Array.isArray(payload.series.docs) ? payload.series.docs : [];
    const out = {};
    for (const d of docs) {
      const id = d && d.dimensions && d.dimensions.indicator;
      if (id) out[id] = seriesLatestAtOrBefore(d, year);
    }
    return {
      status: "connected",
      iso3,
      year,
      fetchedAt: new Date().toISOString(),
      source: "World Bank WDI via DBnomics · WITS / UNCTAD TRAINS tariff statistics",
      mfn: out[TARIFF_MFN_INDICATOR] || null,
      exportsGoodsServices: out["NE.EXP.GNFS.CD"] || null,
      importsGoodsServices: out["NE.IMP.GNFS.CD"] || null,
    };
  });
}

async function comtradeRequest(params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  const url = `https://comtradeapi.un.org/public/v1/preview/C/A/HS?${qs.toString()}`;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const payload = await fetchJson(url, 18000, { accept: "application/json" });
      if (payload && payload.error) throw new Error(String(payload.error));
      if (payload && payload.statusCode === 429) throw new Error("Comtrade rate limit");
      return Array.isArray(payload && payload.data) ? payload.data : [];
    } catch (err) {
      lastErr = err;
      if (attempt === 0) await sleep(2200);
    }
  }
  throw lastErr || new Error("UN Comtrade request failed");
}

function comtradeValue(row) {
  if (!row) return null;
  const n = Number(row.primaryValue != null ? row.primaryValue : row.cifvalue != null ? row.cifvalue : row.fobvalue);
  return Number.isFinite(n) ? n : null;
}

async function tariffOverview(env, year, force) {
  const [meta, wb] = await Promise.all([tariffMeta(), tariffWbMap()]);
  return {
    status: "connected",
    year,
    fetchedAt: new Date().toISOString(),
    countries: meta.countries,
    reporters: meta.byIso3,
    tariffs: wb.tariffsByYear[String(year)] || {},
    latestTariffs: wb.latestByIso3,
    tariffProvider: {
      indicator: wb.indicator,
      indicatorName: wb.indicatorName,
      unit: wb.unit,
      source: wb.source,
      fetchedAt: wb.fetchedAt,
      providerUpdated: wb.providerUpdated,
      year: Number(year),
    },
    agreements: TARIFF_AGREEMENTS,
    sources: [
      { name: "World Bank WDI / WITS / UNCTAD TRAINS", url: "https://wits.worldbank.org/", use: "Country-level simple average applied MFN tariff" },
      { name: "UN Comtrade", url: "https://comtradeplus.un.org/", use: "Bilateral trade flows on demand" },
      { name: "Natural Earth", url: "https://www.naturalearthdata.com/", use: "Country boundaries" },
    ],
    writes: 0,
  };
}

async function tariffCountry(iso3, year) {
  const meta = await tariffMeta();
  const reporter = meta.byIso3[iso3];
  const info = meta.countries[iso3] || { iso3, iso2: "", name: iso3, region: "" };
  let wb = null;
  let wbError = "";
  try {
    wb = await tariffWbCountry(iso3, year);
  } catch (err) {
    wbError = String((err && err.message) || err);
  }
  let trade = null;
  let tradeError = "";
  if (reporter) {
    try {
      const rows = await comtradeRequest({ reporterCode: reporter.code, period: year, flowCode: "X,M", cmdCode: "TOTAL" });
      const exportRows = rows.filter((r) => r && r.flowCode === "X");
      const importRows = rows.filter((r) => r && r.flowCode === "M");
      const worldOf = (list) => {
        const row = list.find((r) => Number(r.partnerCode) === 0);
        return row ? comtradeValue(row) : null;
      };
      const partnersOf = (list) => {
        const out = [];
        for (const r of list) {
          const code = Number(r.partnerCode);
          if (!code || code >= 900) continue;
          const partnerIso = meta.byCode[String(code)];
          const value = comtradeValue(r);
          if (!partnerIso || value === null || value <= 0 || partnerIso === iso3) continue;
          const pInfo = meta.countries[partnerIso];
          out.push({ iso3: partnerIso, name: (pInfo && pInfo.name) || r.partnerDesc || partnerIso, value });
        }
        out.sort((a, b) => b.value - a.value);
        return out;
      };
      const exportPartners = partnersOf(exportRows);
      const importPartners = partnersOf(importRows);
      const exportsTotal = worldOf(exportRows);
      const importsTotal = worldOf(importRows);
      trade = {
        status: "connected",
        year,
        reporterCode: reporter.code,
        reportedBy: info.name,
        currency: "USD",
        exports: { value: exportsTotal, partners: exportPartners.slice(0, 15), partnerCount: exportPartners.length, basis: "Exports reported by the selected country (FOB, total goods)" },
        imports: { value: importsTotal, partners: importPartners.slice(0, 15), partnerCount: importPartners.length, basis: "Imports reported by the selected country (CIF, total goods)" },
        balance: exportsTotal !== null && importsTotal !== null ? exportsTotal - importsTotal : null,
        source: "UN Comtrade public preview API · HS total merchandise trade (TOTAL)",
        sourceUrl: `https://comtradeplus.un.org/TradeFlow?Frequency=A&Flows=X,M&CommodityCodes=TOTAL&Partners=0&Reporters=${reporter.code}&Periods=${year}&AggregateOn=World`,
        fetchedAt: new Date().toISOString(),
      };
    } catch (err) {
      tradeError = String((err && err.message) || err);
    }
  } else {
    tradeError = "No current UN Comtrade reporter code is available for this economy.";
  }
  const limitations = [];
  if (!reporter) limitations.push("This economy has no current UN Comtrade reporter code in the reference list.");
  if (tradeError) limitations.push(`UN Comtrade trade flow unavailable: ${tradeError}`);
  if (wbError) limitations.push(`World Bank tariff data unavailable: ${wbError}`);
  if (!wb || !wb.mfn) limitations.push("No simple average applied MFN tariff observation is available at or before the selected year.");
  limitations.push("The World Bank tariff figure is a country-level simple average applied MFN rate for all products. It is not a product-specific legal rate and not a bilateral preferential rate.");
  limitations.push("Export and import totals and partner rankings come from the selected reporter. Mirror statistics from the partner can differ.");
  const agreements = TARIFF_AGREEMENTS.filter((a) => a.participants.includes(iso3));
  return {
    status: trade || wb ? "connected" : "unavailable",
    iso3,
    year,
    fetchedAt: new Date().toISOString(),
    profile: { iso3, iso2: info.iso2 || "", name: info.name || iso3, region: info.region || "", income: info.income || "", reporterCode: reporter ? reporter.code : null },
    trade,
    tradeError,
    tariff: wb && wb.mfn ? { indicator: TARIFF_MFN_INDICATOR, indicatorName: "Simple average applied MFN tariff, all products", value: wb.mfn.value, observedYear: wb.mfn.year, unit: "%", source: wb.source, fetchedAt: wb.fetchedAt } : null,
    wbGoodsServices: wb ? { exports: wb.exportsGoodsServices, imports: wb.importsGoodsServices, source: "World Bank WDI (NE.EXP.GNFS.CD, NE.IMP.GNFS.CD)" } : null,
    agreements,
    limitations,
    sources: [
      "UN Comtrade public preview API (https://comtradeplus.un.org/)",
      "World Bank WDI via DBnomics · WITS / UNCTAD TRAINS tariff statistics",
    ],
    writes: 0,
  };
}

async function tariffBilateral(aIso, bIso, year) {
  const meta = await tariffMeta();
  const a = meta.byIso3[aIso];
  const b = meta.byIso3[bIso];
  const infoA = meta.countries[aIso] || { iso3: aIso, name: aIso, iso2: "" };
  const infoB = meta.countries[bIso] || { iso3: bIso, name: bIso, iso2: "" };
  const flows = [];
  const limitations = [];
  let aRows = [];
  let bRows = [];
  let aError = "";
  let bError = "";
  if (a && b) {
    try {
      aRows = await comtradeRequest({ reporterCode: a.code, partnerCode: b.code, period: year, flowCode: "X,M", cmdCode: "TOTAL" });
    } catch (err) {
      aError = String((err && err.message) || err);
    }
    await sleep(1100);
    try {
      bRows = await comtradeRequest({ reporterCode: b.code, partnerCode: a.code, period: year, flowCode: "X,M", cmdCode: "TOTAL" });
    } catch (err) {
      bError = String((err && err.message) || err);
    }
  } else {
    if (!a) aError = "No current UN Comtrade reporter code for " + aIso;
    if (!b) bError = "No current UN Comtrade reporter code for " + bIso;
  }
  const pick = (rows, flow) => {
    const row = (rows || []).find((r) => r && r.flowCode === flow);
    return row ? comtradeValue(row) : null;
  };
  const addFlow = (key, label, from, reporter, partner, value, flow, basis) => {
    flows.push({ key, label, from, reporterIso: reporter, partnerIso: partner, value, currency: "USD", year, flow, basis, source: "UN Comtrade public preview API", status: value === null ? "unavailable" : "connected" });
  };
  addFlow("a_exports_b", `${infoA.name} exports to ${infoB.name}`, aIso, aIso, bIso, pick(aRows, "X"), "X", "Exports reported by " + infoA.name + " (FOB)");
  addFlow("a_imports_b", `${infoA.name} imports from ${infoB.name}`, bIso, aIso, bIso, pick(aRows, "M"), "M", "Imports reported by " + infoA.name + " (CIF)");
  addFlow("b_exports_a", `${infoB.name} exports to ${infoA.name}`, bIso, bIso, aIso, pick(bRows, "X"), "X", "Exports reported by " + infoB.name + " (FOB)");
  addFlow("b_imports_a", `${infoB.name} imports from ${infoA.name}`, aIso, bIso, aIso, pick(bRows, "M"), "M", "Imports reported by " + infoB.name + " (CIF)");
  const exAB = pick(aRows, "X");
  const imAB = pick(aRows, "M");
  const exBA = pick(bRows, "X");
  const imBA = pick(bRows, "M");
  const balanceFromA = exAB !== null && imAB !== null ? exAB - imAB : null;
  if (aError) limitations.push(`Flows reported by ${infoA.name} unavailable: ${aError}`);
  if (bError) limitations.push(`Flows reported by ${infoB.name} unavailable: ${bError}`);
  let tariffA = null;
  let tariffB = null;
  try {
    const wa = await tariffWbCountry(aIso, year);
    if (wa.mfn) tariffA = { iso3: aIso, name: infoA.name, value: wa.mfn.value, year: wa.mfn.year, unit: "%", indicator: TARIFF_MFN_INDICATOR };
  } catch {
    /* tariff optional */
  }
  try {
    const wbB = await tariffWbCountry(bIso, year);
    if (wbB.mfn) tariffB = { iso3: bIso, name: infoB.name, value: wbB.mfn.value, year: wbB.mfn.year, unit: "%", indicator: TARIFF_MFN_INDICATOR };
  } catch {
    /* tariff optional */
  }
  const agreements = TARIFF_AGREEMENTS.filter((ag) => ag.participants.includes(aIso) && ag.participants.includes(bIso));
  limitations.push("Import and export figures can differ between reporters because of valuation (CIF/FOB), timing, transshipment, customs procedures and revisions. Each figure keeps its reporting country; no silent reconciliation is applied.");
  limitations.push("Country tariff values are simple average applied MFN rates for all products. They are not the bilateral rate for a specific product. Preferential treatment requires eligibility and origin evidence.");
  return {
    status: flows.some((f) => f.value !== null) ? "connected" : "unavailable",
    year,
    fetchedAt: new Date().toISOString(),
    a: { iso3: aIso, iso2: infoA.iso2 || "", name: infoA.name || aIso, reporterCode: a ? a.code : null },
    b: { iso3: bIso, iso2: infoB.iso2 || "", name: infoB.name || bIso, reporterCode: b ? b.code : null },
    flows,
    balanceFromA: { value: balanceFromA, reporter: aIso, period: year, currency: "USD", note: `Balance calculated from ${infoA.name}'s reported exports and imports. The partner-side view may differ.` },
    tariffProfiles: [tariffA, tariffB].filter(Boolean),
    agreements,
    reconciliation: "The two reporters' figures are shown separately. Differences are normal and are not averaged or silently combined.",
    limitations,
    sources: [
      "UN Comtrade public preview API (exports and imports for reporter/partner pair)",
      "World Bank WDI via DBnomics · WITS / UNCTAD TRAINS tariff statistics",
    ],
    writes: 0,
  };
}

async function tariffProduct(importer, origin, hs, year) {
  const meta = await tariffMeta();
  const imp = meta.byIso3[importer];
  const org = meta.byIso3[origin];
  const infoImp = meta.countries[importer] || { name: importer };
  const infoOrg = meta.countries[origin] || { name: origin };
  const limitations = [];
  let trade = { status: "unavailable", message: "Product-level trade flow unavailable." };
  if (imp && org) {
    try {
      const rows = await comtradeRequest({ reporterCode: imp.code, partnerCode: org.code, period: year, flowCode: "M", cmdCode: hs });
      const row = rows.find((r) => r && Number(r.partnerCode) === org.code) || rows[0];
      const value = comtradeValue(row);
      if (value !== null) {
        trade = {
          status: "connected",
          value,
          currency: "USD",
          year,
          hs,
          classification: (row && row.classificationCode) || "H6",
          importerReported: true,
          reporter: importer,
          partner: origin,
          basis: "Imports reported by the importing country (CIF)",
          source: "UN Comtrade public preview API",
          sourceUrl: `https://comtradeplus.un.org/TradeFlow?Frequency=A&Flows=M&CommodityCodes=${hs}&Partners=${org.code}&Reporters=${imp.code}&Periods=${year}&AggregateOn=World`,
          fetchedAt: new Date().toISOString(),
        };
      } else {
        trade = { status: "unavailable", message: `UN Comtrade returned no product flow for HS ${hs} from ${origin} to ${importer} in ${year}. The HS classification or reporting year may not match. Try another year or HS code.` };
        limitations.push(trade.message);
      }
    } catch (err) {
      limitations.push(`UN Comtrade product flow unavailable: ${String((err && err.message) || err)}`);
    }
  } else {
    limitations.push("No current UN Comtrade reporter code for the importing or origin economy.");
  }
  let wb = null;
  try {
    wb = await tariffWbCountry(importer, year);
  } catch {
    limitations.push("World Bank tariff data unavailable for the importing country.");
  }
  const mfn = wb && wb.mfn ? { value: wb.mfn.value, year: wb.mfn.year, unit: "%" } : null;
  limitations.push("Product-specific MFN and preferential tariff lines are not supplied by the connected keyless providers. The MFN value shown is the importing country's simple average applied MFN tariff for all products, not the legal rate for this HS code.");
  limitations.push("A preferential rate is never assumed. Eligibility depends on the applicable agreement, origin rules and evidence.");
  return {
    status: trade.status === "connected" || mfn ? "connected" : "unavailable",
    year,
    hs,
    fetchedAt: new Date().toISOString(),
    importer: { iso3: importer, name: infoImp.name || importer, iso2: infoImp.iso2 || "", reporterCode: imp ? imp.code : null },
    origin: { iso3: origin, name: infoOrg.name || origin, iso2: infoOrg.iso2 || "", reporterCode: org ? org.code : null },
    trade,
    tariff: {
      mfnSimpleAverage: mfn
        ? { ...mfn, scope: "Country-level simple average applied MFN tariff, all products", source: "World Bank WDI via DBnomics · WITS / UNCTAD TRAINS", indicator: TARIFF_MFN_INDICATOR }
        : { status: "unavailable", message: "No simple average applied MFN tariff observation at or before the selected year." },
      productSpecific: { status: "unavailable", message: "No keyless product-level tariff-line provider is connected. Use the official national tariff schedule or WTO/WITS tariff database for the legal rate." },
      preferential: { status: "unavailable", message: "Not assumed. Check the trade agreement and rules of origin before applying a preferential rate." },
      additionalDuties: { status: "unavailable", message: "Anti-dumping, countervailing, safeguard and other additional duties must be checked in official sources." },
      dutyFormat: "Ad valorem percentage (country average). Specific and compound duties are not provided.",
    },
    agreements: TARIFF_AGREEMENTS.filter((a) => a.participants.includes(importer) && a.participants.includes(origin)),
    limitations,
    sources: ["UN Comtrade public preview API", "World Bank WDI via DBnomics · WITS / UNCTAD TRAINS tariff statistics"],
    writes: 0,
  };
}

function policyMeasureType(title) {
  const t = String(title || "").toLowerCase();
  if (/postponement|extension of comment|comment period|hearing|meeting/.test(t)) return "Procedural notice";
  if (/antidumping|anti-dumping/.test(t)) return "Anti-dumping duty notice";
  if (/countervailing/.test(t)) return "Countervailing duty notice";
  if (/safeguard/.test(t)) return "Safeguard measure notice";
  if (/exclusion/.test(t)) return "Exclusion / exemption notice";
  if (/increase|raise|raising|additional/.test(t) && /tariff|duty|duties/.test(t)) return "Tariff increase notice";
  if (/reduction|reduce|lower/.test(t) && /tariff|duty|duties/.test(t)) return "Tariff reduction notice";
  if (/suspension|suspend/.test(t)) return "Suspension notice";
  if (/agreement/.test(t)) return "Trade agreement notice";
  return "Tariff / trade measure notice";
}

async function tariffPolicy(force) {
  return cachedJson("tariff:policy-v1", 30 * 60_000, force, async () => {
    const fields = ["title", "publication_date", "html_url", "agencies", "type", "abstract", "document_number"]
      .map((f) => `fields%5B%5D=${encodeURIComponent(f)}`)
      .join("&");
    const url = `https://www.federalregister.gov/api/v1/documents.json?conditions%5Bterm%5D=tariff&per_page=20&order=newest&${fields}`;
    const payload = await fetchJson(url, 16000);
    const rows = Array.isArray(payload && payload.results) ? payload.results : [];
    const items = rows.map((r) => ({
      id: r.document_number || r.html_url,
      title: String(r.title || "").slice(0, 240),
      measureType: policyMeasureType(r.title),
      affectedCountry: "Not identified in the feed",
      tradingPartner: "Not identified in the feed",
      productHs: "Not identified in the feed",
      previousMeasure: "Not stated in feed summary",
      newMeasure: policyMeasureType(r.title),
      announcementDate: r.publication_date || "",
      effectiveDate: "Not supplied by feed — verify in the official notice",
      status: "Published notice — verify whether in force",
      officialSource: "US Federal Register",
      sourceUrl: r.html_url || "",
      lastVerified: new Date().toISOString(),
      agency: Array.isArray(r.agencies) && r.agencies.length ? r.agencies.map((a) => a.name).filter(Boolean).join(", ") : "",
      documentType: r.type || "",
    }));
    return {
      status: items.length ? "connected" : "unavailable",
      fetchedAt: new Date().toISOString(),
      source: "US Federal Register API · documents matching 'tariff'",
      sourceUrl: "https://www.federalregister.gov/" ,
      coverage: "United States federal trade and tariff notices only. Other governments and WTO notifications are not covered by this feed.",
      note: "Feed entries are published notices. A notice can be a proposal, a procedural step or a final action. Publication is not proof that a measure is in force. Do not treat it as an effective tariff change before checking the official source and effective date.",
      items,
      writes: 0,
    };
  });
}

async function tariffRequest(url, env) {
  const view = (url.searchParams.get("view") || "overview").toLowerCase();
  const force = url.searchParams.get("refresh") === "1";
  if (view === "overview") return tariffOverview(env, tariffYear(url.searchParams.get("year")), force);
  if (view === "agreements") return { status: "connected", fetchedAt: new Date().toISOString(), source: "Official agreement pages (reference list)", items: TARIFF_AGREEMENTS, writes: 0 };
  if (view === "policy") return tariffPolicy(force);
  const iso = (url.searchParams.get("iso") || "").trim().toUpperCase();
  if (view === "country") {
    if (!/^[A-Z]{3}$/.test(iso)) return { status: "error", message: "iso must be a 3-letter country code" };
    return tariffCountry(iso, tariffYear(url.searchParams.get("year")));
  }
  if (view === "bilateral") {
    const a = (url.searchParams.get("a") || "").trim().toUpperCase();
    const b = (url.searchParams.get("b") || "").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(a) || !/^[A-Z]{3}$/.test(b)) return { status: "error", message: "a and b must be 3-letter country codes" };
    if (a === b) return { status: "error", message: "Choose two different countries" };
    return tariffBilateral(a, b, tariffYear(url.searchParams.get("year")));
  }
  if (view === "product") {
    const importer = (url.searchParams.get("importer") || "").trim().toUpperCase();
    const origin = (url.searchParams.get("origin") || "").trim().toUpperCase();
    const hs = (url.searchParams.get("hs") || "").trim();
    if (!/^[A-Z]{3}$/.test(importer) || !/^[A-Z]{3}$/.test(origin)) return { status: "error", message: "importer and origin must be 3-letter country codes" };
    if (!/^\d{4,8}$/.test(hs)) return { status: "error", message: "hs must be a 4 to 8 digit HS code" };
    return tariffProduct(importer, origin, hs, tariffYear(url.searchParams.get("year")));
  }
  return { status: "error", message: "Unknown tariff view" };
}

/* ------------------------------------------------------------------ */
/* COMPANY UNIVERSE — SEC EDGAR, GLEIF and Yahoo Finance (read-only)   */
/* ------------------------------------------------------------------ */

const CU_UA = "AKVERSE FINANCIAL INTELLIGENCE research contact@akverse.example";
const CU_EXCHANGE_OPTIONS = ["NYSE", "Nasdaq", "CBOE", "OTC", "TXSE", "Other"];
const CU_ANNUAL_FORMS = new Set(["10-K", "10-K/A", "20-F", "20-F/A", "40-F", "40-F/A"]);
const CU_FILING_FORMS = new Set([
  "10-K", "10-K/A", "10-Q", "10-Q/A", "8-K", "20-F", "20-F/A", "6-K", "40-F", "40-F/A", "DEF 14A", "S-1", "S-1/A", "424B4",
]);
const CU_NAME_STOP = new Set([
  "THE", "AND", "OF", "INC", "INCORPORATED", "CORP", "CORPORATION", "CO", "COMPANY", "LTD", "LIMITED", "PLC",
  "LLC", "LP", "SA", "NV", "AG", "SE", "GROUP", "HOLDINGS", "HOLDING",
]);

function cuCik(value) {
  const digits = String(value || "").trim().replace(/^0+/, "");
  if (!/^\d{1,10}$/.test(digits)) return "";
  return digits.padStart(10, "0");
}

function cuLei(value) {
  const s = String(value || "").trim().toUpperCase();
  return /^[A-Z0-9]{18,20}$/.test(s) ? s : "";
}

function cuSymbol(value) {
  const s = String(value || "").trim().toUpperCase();
  return /^[A-Z0-9.\-^]{1,16}$/.test(s) ? s : "";
}

function cuNorm(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

function cuCoreTokens(s) {
  const all = cuNorm(s).split(/\s+/).filter(Boolean);
  const core = all.filter((t) => !CU_NAME_STOP.has(t));
  return core.length ? core : all;
}

/** Token overlap (Jaccard) after removing common legal suffixes. */
function cuNameScore(a, b) {
  const A = cuCoreTokens(a);
  const B = cuCoreTokens(b);
  if (!A.length || !B.length) return 0;
  const setA = new Set(A);
  const setB = new Set(B);
  let inter = 0;
  for (const t of setA) if (setB.has(t)) inter++;
  const union = setA.size + setB.size - inter;
  return union ? inter / union : 0;
}

async function cuTickerList() {
  return cachedJson("company:sec-tickers-v1", 24 * 3600_000, false, async () => {
    const raw = await fetchJson("https://www.sec.gov/files/company_tickers_exchange.json", 20000, { "user-agent": CU_UA });
    const rows = [];
    for (const r of Array.isArray(raw && raw.data) ? raw.data : []) {
      const cik = cuCik(r && r[0]);
      if (!cik) continue;
      const name = String(r[1] || "").trim();
      const ticker = String(r[2] || "").trim().toUpperCase();
      const exchange = String(r[3] || "").trim();
      if (!name || !ticker) continue;
      rows.push({ cik, name, ticker, exchange });
    }
    return { fetchedAt: new Date().toISOString(), rows };
  });
}

async function cuGlobalSearch(query) {
  const q = String(query || "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (!q) return { fetchedAt: new Date().toISOString(), rows: [] };
  return cachedJson(`company:global-search:${q.toUpperCase()}`, 6 * 3600_000, false, async () => {
    try {
      const payload = await fetchJson(
        `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0&listsCount=0&enableFuzzyQuery=false`,
        9000,
      );
      const rows = [];
      for (const x of Array.isArray(payload && payload.quotes) ? payload.quotes : []) {
        if (!x || String(x.quoteType || "").toUpperCase() !== "EQUITY") continue;
        const symbol = cuSymbol(x.symbol);
        const name = String(x.longname || x.shortname || "").trim();
        if (!symbol || !name) continue;
        rows.push({
          symbol,
          name,
          exchange: String(x.exchDisp || x.exchange || "").trim(),
          exchangeCode: String(x.exchange || "").trim(),
          region: String(x.region || "").trim(),
        });
      }
      return { fetchedAt: new Date().toISOString(), rows };
    } catch {
      return { fetchedAt: new Date().toISOString(), rows: [] };
    }
  });
}

function cuTextScore(r, Q, QN, tokens) {
  const t = r.ticker || r.symbol || "";
  let score = 0;
  if (t === Q) score = 100;
  else if (/^[A-Z0-9.\-^]{1,8}$/.test(Q) && t.startsWith(Q)) score = 70;
  const nn = cuNorm(r.name);
  const nameTokens = new Set(nn.split(/\s+/).filter(Boolean));
  if (nn === QN) score = Math.max(score, 95);
  else if (tokens.length && cuCoreTokens(r.name).join(" ") === tokens.join(" ")) score = Math.max(score, 90 - nn.length / 80);
  else if (tokens.length && tokens.every((tok) => nameTokens.has(tok))) score = Math.max(score, 60 + Math.min(20, tokens.length * 4) - nn.length / 80);
  return score;
}

async function cuSearch(query, exchange) {
  const q = String(query || "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (!q) return { status: "error", message: "q is required" };
  const ex = String(exchange || "").trim();
  const exFilter = ex && !["all", "all exchanges"].includes(ex.toLowerCase()) ? ex : "";
  const [data, global] = await Promise.all([cuTickerList(), exFilter ? Promise.resolve(null) : cuGlobalSearch(q)]);
  const Q = q.toUpperCase();
  const QN = cuNorm(q);
  const tokens = cuNorm(q).split(/\s+/).filter((t) => t.length >= 2);
  const pool = exFilter
    ? data.rows.filter((r) =>
        exFilter.toLowerCase() === "other"
          ? !r.exchange || !CU_EXCHANGE_OPTIONS.slice(0, 5).some((e) => e.toLowerCase() === r.exchange.toLowerCase())
          : r.exchange.toLowerCase() === exFilter.toLowerCase(),
      )
    : data.rows;
  const secScored = [];
  const secTickers = new Set();
  for (const r of pool) {
    const score = cuTextScore(r, Q, QN, tokens);
    if (score > 0) {
      secScored.push({ r, score });
      secTickers.add(r.ticker);
    }
  }
  secScored.sort((a, b) => b.score - a.score || a.r.name.localeCompare(b.r.name));
  const secItems = secScored.map(({ r }) => ({ kind: "sec", cik: r.cik, lei: "", name: r.name, ticker: r.ticker, exchange: r.exchange, source: "SEC EDGAR" }));

  const globalScored = [];
  for (const r of (global && global.rows) || []) {
    if (secTickers.has(r.symbol)) continue;
    const score = cuTextScore(r, Q, QN, tokens);
    if (score > 0) globalScored.push({ r, score });
  }
  globalScored.sort((a, b) => b.score - a.score || a.r.name.localeCompare(b.r.name));
  const globalItems = globalScored.slice(0, 10).map(({ r }) => ({
    kind: "global",
    cik: "",
    lei: "",
    name: r.name,
    ticker: r.symbol,
    symbol: r.symbol,
    exchange: r.exchange,
    exchangeCode: r.exchangeCode,
    region: r.region,
    source: "Yahoo Finance global listings",
  }));
  const total = secScored.length + globalScored.length;
  const items = [...secItems, ...globalItems].slice(0, 20);
  return {
    status: "connected",
    view: "search",
    query: q,
    exchange: exFilter || "All exchanges",
    total,
    returned: items.length,
    items,
    exchangeOptions: ["All exchanges", ...CU_EXCHANGE_OPTIONS],
    source: "SEC EDGAR company_tickers_exchange.json (US-listed SEC registrants) + Yahoo Finance global symbol search (non-SEC listings)",
    sourceUrl: "https://www.sec.gov/edgar/searchedgar/companysearch",
    note: exFilter
      ? "The exchange filter applies to SEC EDGAR listings. Set Exchange to All exchanges to include global listings from Yahoo Finance."
      : "SEC EDGAR rows open SEC profiles. Global rows open a profile with a Yahoo Finance price and, when matched, a GLEIF legal entity record.",
    fetchedAt: data.fetchedAt,
    writes: 0,
  };
}

function cuRecentFilings(raw, cik) {
  const recent = (raw && raw.filings && raw.filings.recent) || {};
  const forms = recent.form || [];
  const dates = recent.filingDate || [];
  const accessions = recent.accessionNumber || [];
  const docs = recent.primaryDocument || [];
  const descriptions = recent.primaryDocDescription || [];
  const out = [];
  const cikNum = String(Number(cik));
  for (let i = 0; i < forms.length && out.length < 14; i++) {
    if (!CU_FILING_FORMS.has(forms[i])) continue;
    const accession = String(accessions[i] || "");
    const doc = String(docs[i] || "");
    if (!accession || !doc) continue;
    const plain = accession.replace(/-/g, "");
    out.push({
      form: forms[i],
      date: dates[i] || "",
      title: descriptions[i] || forms[i],
      url: `https://www.sec.gov/Archives/edgar/data/${cikNum}/${plain}/${doc}`,
      indexUrl: `https://www.sec.gov/Archives/edgar/data/${cikNum}/${plain}/${accession}-index.htm`,
    });
  }
  return out;
}

async function cuCompanyRecord(cik) {
  return cachedJson(`company:rec:${cik}`, 6 * 3600_000, false, async () => {
    const raw = await fetchJson(`https://data.sec.gov/submissions/CIK${cik}.json`, 15000, { "user-agent": CU_UA });
    const addr = (raw && raw.addresses && raw.addresses.business) || {};
    return {
      fetchedAt: new Date().toISOString(),
      cik,
      name: String((raw && raw.name) || "").trim(),
      tickers: Array.isArray(raw && raw.tickers) ? raw.tickers.filter(Boolean) : [],
      exchanges: Array.isArray(raw && raw.exchanges) ? raw.exchanges.filter(Boolean) : [],
      sic: String((raw && raw.sic) || ""),
      sicDescription: String((raw && raw.sicDescription) || ""),
      entityType: String((raw && raw.entityType) || ""),
      category: String((raw && raw.category) || ""),
      fiscalYearEnd: String((raw && raw.fiscalYearEnd) || ""),
      stateOfIncorporation: String((raw && (raw.stateOfIncorporationDescription || raw.stateOfIncorporation)) || ""),
      phone: String((raw && raw.phones) || ""),
      website: String((raw && raw.website) || ""),
      investorWebsite: String((raw && raw.investorWebsite) || ""),
      lei: String((raw && raw.lei) || ""),
      description: String((raw && raw.description) || ""),
      business: {
        street: [addr.street1, addr.street2].filter(Boolean).join(", "),
        city: String(addr.city || ""),
        region: String(addr.stateOrCountryDescription || addr.stateOrCountry || ""),
        country: String(addr.countryCode || addr.country || ""),
        zip: String(addr.zipCode || ""),
      },
      formerNames: (Array.isArray(raw && raw.formerNames) ? raw.formerNames : []).slice(0, 3).map((f) => ({
        name: String((f && f.name) || ""),
        from: String((f && f.from) || "").slice(0, 10),
        to: String((f && f.to) || "").slice(0, 10),
      })),
      filings: cuRecentFilings(raw, cik),
    };
  });
}

async function cuQuote(ticker) {
  const raw = String(ticker || "").trim().toUpperCase();
  if (!raw) return null;
  return cachedJson(`company:quote:${raw.replace(/[^A-Z0-9.\-^]/g, "_")}`, 10 * 60_000, false, async () => {
    const candidates = [raw];
    const dashed = raw.replace(/\./g, "-");
    if (dashed !== raw) candidates.push(dashed);
    for (const symbol of candidates) {
      try {
        const payload = await fetchJson(
          `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`,
          9000,
        );
        const meta = (payload && payload.chart && payload.chart.result && payload.chart.result[0] && payload.chart.result[0].meta) || {};
        const price = toNumber(meta.regularMarketPrice);
        if (price === null) continue;
        return {
          symbol,
          price,
          currency: String(meta.currency || ""),
          exchange: String(meta.fullExchangeName || meta.exchangeName || ""),
          exchangeCode: String(meta.exchangeName || ""),
          name: String(meta.shortName || meta.longName || ""),
          longName: String(meta.longName || meta.shortName || ""),
          asOf: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : "",
        };
      } catch {
        /* try the next symbol form */
      }
    }
    return null;
  });
}

const CU_YAHOO_ANNUAL_TYPES = [
  "annualOperatingRevenue",
  "annualTotalRevenue",
  "annualRevenue",
  "annualGrossProfit",
  "annualOperatingIncome",
  "annualNetIncome",
  "annualNetIncomeCommonStockholders",
  "annualDilutedEPS",
  "annualBasicEPS",
  "annualDividendsPerShare",
  "annualTotalAssets",
  "annualTotalLiabilitiesNetMinorityInterest",
  "annualStockholdersEquity",
  "annualCashAndCashEquivalents",
  "annualOrdinarySharesNumber",
  "annualShareIssued",
  "annualFreeCashFlow",
];

/** Latest annual reported figure from Yahoo Finance fundamentals for a listing. */
async function cuYahooFinancials(symbol) {
  const sym = cuSymbol(symbol);
  if (!sym) return cuEmptyFinancials("Yahoo Finance annual fundamentals", "No valid listing symbol was given.");
  return cachedJson(`company:yfin:${sym}`, 12 * 3600_000, false, async () => {
    const empty = cuEmptyFinancials(
      "Yahoo Finance annual fundamentals",
      "Yahoo Finance returned no annual financial figures for this listing. They are not estimated.",
    );
    try {
      const url = `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(sym)}?symbol=${encodeURIComponent(sym)}&type=${CU_YAHOO_ANNUAL_TYPES.join(",")}&period1=1356998400&period2=${Math.floor(Date.now() / 1000)}`;
      const payload = await fetchJson(url, 12000);
      const result = (payload && payload.timeseries && payload.timeseries.result) || [];
      const byType = new Map();
      for (const item of result) {
        const type = item && item.meta && item.meta.type && item.meta.type[0];
        if (!type) continue;
        const rows = Array.isArray(item[type]) ? item[type] : [];
        const best = rows
          .filter((r) => r && r.asOfDate && r.periodType !== "TTM" && r.periodType !== "6M" && r.periodType !== "3M")
          .filter((r) => r.reportedValue && typeof r.reportedValue.raw === "number" && Number.isFinite(r.reportedValue.raw))
          .sort((a, b) => String(b.asOfDate).localeCompare(String(a.asOfDate)))[0];
        if (best) byType.set(type, best);
      }
      const pick = (types) => {
        for (const type of types) {
          const r = byType.get(type);
          if (!r) continue;
          const unit = String(r.currencyCode || "");
          return {
            value: r.reportedValue.raw,
            end: String(r.asOfDate || ""),
            start: "",
            fy: Number(String(r.asOfDate || "").slice(0, 4)) || null,
            form: "Annual",
            filed: "",
            unit,
            tag: `Yahoo:${type}`,
          };
        }
        return null;
      };
      const revenue = pick(["annualOperatingRevenue", "annualTotalRevenue", "annualRevenue"]);
      const grossProfit = pick(["annualGrossProfit"]);
      const operatingIncome = pick(["annualOperatingIncome"]);
      const netIncome = pick(["annualNetIncome", "annualNetIncomeCommonStockholders"]);
      const epsDiluted = pick(["annualDilutedEPS", "annualBasicEPS"]);
      const dividendsPerShare = pick(["annualDividendsPerShare"]);
      const totalAssets = pick(["annualTotalAssets"]);
      const totalLiabilities = pick(["annualTotalLiabilitiesNetMinorityInterest"]);
      const stockholdersEquity = pick(["annualStockholdersEquity"]);
      const cash = pick(["annualCashAndCashEquivalents"]);
      const freeCashFlow = pick(["annualFreeCashFlow"]);
      const shares = pick(["annualOrdinarySharesNumber", "annualShareIssued"]);
      const currency = (revenue && /^[A-Z]{3}$/.test(revenue.unit) && revenue.unit) || (totalAssets && /^[A-Z]{3}$/.test(totalAssets.unit) && totalAssets.unit) || "";
      const available = Boolean(revenue || netIncome || totalAssets || grossProfit || operatingIncome);
      return {
        source: "Yahoo Finance annual fundamentals",
        available,
        error: available ? "" : empty.error,
        currency,
        revenue,
        grossProfit,
        operatingIncome,
        netIncome,
        epsDiluted,
        dividendsPerShare,
        totalAssets,
        totalLiabilities,
        stockholdersEquity,
        cash,
        freeCashFlow,
        shares,
      };
    } catch {
      return empty;
    }
  });
}

function cuFactRows(facts, taxonomy, tag) {
  const node = facts && facts[taxonomy] && facts[taxonomy][tag];
  if (!node || !node.units) return [];
  const unit = Object.keys(node.units)[0];
  const rows = node.units[unit];
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r) => r && typeof r.val === "number" && Number.isFinite(r.val) && r.end)
    .map((r) => ({
      start: r.start || "",
      end: r.end || "",
      val: r.val,
      accn: r.accn || "",
      fy: r.fy ?? null,
      fp: r.fp || "",
      form: r.form || "",
      filed: r.filed || "",
      frame: r.frame || "",
      unit,
    }));
}

function cuAnnualRow(rows) {
  const annual = rows
    .filter((r) => r.start && r.end && CU_ANNUAL_FORMS.has(r.form))
    .map((r) => ({ ...r, days: (Date.parse(r.end) - Date.parse(r.start)) / 86400000 }))
    .filter((r) => r.days >= 300 && r.days <= 400);
  const fy = annual.filter((r) => r.fp === "FY");
  const pool = fy.length ? fy : annual;
  pool.sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed));
  return pool[0] || null;
}

function cuInstantRow(rows) {
  const instants = rows.filter((r) => !r.start && r.end);
  const annual = instants.filter((r) => CU_ANNUAL_FORMS.has(r.form));
  const pool = annual.length ? annual : instants;
  pool.sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed));
  return pool[0] || null;
}

function cuLatestRow(rows) {
  const pool = rows.filter((r) => r.end);
  pool.sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed));
  return pool[0] || null;
}

async function cuFinancials(cik) {
  return cachedJson(`company:facts:${cik}`, 12 * 3600_000, false, async () => {
    const empty = {
      source: "SEC EDGAR XBRL company facts",
      available: false,
      error: "",
      revenue: null,
      grossProfit: null,
      operatingIncome: null,
      netIncome: null,
      epsDiluted: null,
      dividendsPerShare: null,
      totalAssets: null,
      totalLiabilities: null,
      stockholdersEquity: null,
      cash: null,
      freeCashFlow: null,
      shares: null,
    };
    try {
      const raw = await fetchJson(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, 25000, { "user-agent": CU_UA });
      const facts = (raw && raw.facts) || {};
      const flow = (tags) => {
        for (const tag of tags) {
          const hit = cuAnnualRow(cuFactRows(facts, "us-gaap", tag));
          if (hit) return { tag, ...hit };
        }
        return null;
      };
      const instant = (tags) => {
        for (const tag of tags) {
          const hit = cuInstantRow(cuFactRows(facts, "us-gaap", tag));
          if (hit) return { tag, ...hit };
        }
        return null;
      };
      const revenue = flow([
        "RevenueFromContractWithCustomerExcludingAssessedTax",
        "Revenues",
        "RevenueFromContractWithCustomerIncludingAssessedTax",
        "SalesRevenueNet",
      ]);
      const grossProfit = flow(["GrossProfit"]);
      const operatingIncome = flow(["OperatingIncomeLoss"]);
      const netIncome = flow(["NetIncomeLoss", "ProfitLoss"]);
      const epsDiluted = flow(["EarningsPerShareDiluted", "EarningsPerShareBasicAndDiluted"]);
      const dividendsPerShare = flow(["CommonStockDividendsPerShareDeclared", "CommonStockDividendsPerShareCashPaid"]);
      const totalAssets = instant(["Assets"]);
      const totalLiabilities = instant(["Liabilities"]);
      const stockholdersEquity = instant(["StockholdersEquity"]);
      const cash = instant(["CashAndCashEquivalentsAtCarryingValue"]);
      const freeCashFlow = flow(["NetCashProvidedByUsedInOperatingActivities"]);
      let shares = null;
      const deiShares = cuLatestRow(cuFactRows(facts, "dei", "EntityCommonStockSharesOutstanding"));
      if (deiShares) shares = { tag: "dei:EntityCommonStockSharesOutstanding", ...deiShares };
      else {
        const s = instant(["CommonStockSharesOutstanding"]);
        if (s) shares = s;
      }
      const available = Object.keys(facts).length > 0 && Boolean(revenue || netIncome || totalAssets || epsDiluted);
      return {
        source: "SEC EDGAR XBRL company facts",
        available,
        error: available ? "" : "No annual XBRL financial facts were available for this registrant.",
        revenue,
        grossProfit,
        operatingIncome,
        netIncome,
        epsDiluted,
        dividendsPerShare,
        totalAssets,
        totalLiabilities,
        stockholdersEquity,
        cash,
        freeCashFlow,
        shares,
      };
    } catch (err) {
      return { ...empty, error: String((err && err.message) || err) };
    }
  });
}

function cuPublicFinancials(fin) {
  if (!fin) return null;
  const pick = (r) =>
    r
      ? { value: r.val, end: r.end, start: r.start || "", fy: r.fy, form: r.form, filed: r.filed, unit: r.unit, tag: r.tag || "" }
      : null;
  return {
    source: fin.source,
    available: fin.available,
    error: fin.error,
    revenue: pick(fin.revenue),
    grossProfit: pick(fin.grossProfit),
    operatingIncome: pick(fin.operatingIncome),
    netIncome: pick(fin.netIncome),
    epsDiluted: pick(fin.epsDiluted),
    dividendsPerShare: pick(fin.dividendsPerShare),
    totalAssets: pick(fin.totalAssets),
    totalLiabilities: pick(fin.totalLiabilities),
    stockholdersEquity: pick(fin.stockholdersEquity),
    cash: pick(fin.cash),
    freeCashFlow: pick(fin.freeCashFlow),
    shares: pick(fin.shares),
  };
}

async function cuProfile(cik) {
  return cachedJson(`company:profile:${cik}`, 6 * 3600_000, false, async () => {
    const rec = await cuCompanyRecord(cik);
    const ticker = rec.tickers[0] || "";
    const [facts, quote] = await Promise.all([cuFinancials(cik), ticker ? cuQuote(ticker) : Promise.resolve(null)]);
    const fin = cuPublicFinancials(facts);
    const currency = fin && fin.revenue && /^[A-Z]{3}$/.test(fin.revenue.unit || "") ? fin.revenue.unit : "USD";
    const price = quote ? quote.price : null;
    const shares = fin && fin.shares ? fin.shares.value : null;
    const eps = fin && fin.epsDiluted ? fin.epsDiluted.value : null;
    const dps = fin && fin.dividendsPerShare ? fin.dividendsPerShare.value : null;
    const marketCap = price !== null && shares !== null ? { value: price * shares, currency: (quote && quote.currency) || currency, basis: "Latest price × latest reported shares outstanding" } : null;
    const peRatio = price !== null && eps !== null && eps > 0 ? { value: price / eps, basis: "Latest price ÷ diluted EPS (latest annual)" } : null;
    const dividendYield = price !== null && dps !== null && dps > 0 ? { value: (dps / price) * 100, unit: "%", basis: "Latest annual dividend per share ÷ latest price" } : null;
    const sources = [
      { name: "SEC EDGAR company submissions", url: `https://data.sec.gov/submissions/CIK${cik}.json` },
      { name: "SEC EDGAR XBRL company facts", url: `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, available: Boolean(fin && fin.available) },
    ];
    if (quote) sources.push({ name: "Yahoo Finance chart API (price only)", url: `https://finance.yahoo.com/quote/${encodeURIComponent(ticker)}` });
    return {
      status: "connected",
      view: "profile",
      fetchedAt: new Date().toISOString(),
      writes: 0,
      sources,
      company: { cik, name: rec.name, ticker, tickers: rec.tickers, exchanges: rec.exchanges },
      overview: {
        legalName: rec.name,
        cik,
        tickers: rec.tickers,
        exchanges: rec.exchanges,
        sic: rec.sic,
        sicDescription: rec.sicDescription,
        entityType: rec.entityType,
        category: rec.category,
        fiscalYearEnd: rec.fiscalYearEnd,
        stateOfIncorporation: rec.stateOfIncorporation,
        headquarters: rec.business,
        phone: rec.phone,
        website: rec.website,
        investorWebsite: rec.investorWebsite,
        formerNames: rec.formerNames,
        description: rec.description,
      },
      financials: { currency, ...fin },
      quote: quote || null,
      derived: { marketCap, peRatio, dividendYield },
      filings: rec.filings,
      notes: [
        "Financial values are the latest annual figures tagged in SEC XBRL filings (10-K, 20-F or 40-F).",
        "Market capitalisation, P/E ratio and dividend yield are calculated from the latest price and reported figures. They are estimates, not official values.",
        "Employees and business descriptions are not published in these SEC data files, so they are not shown.",
      ],
    };
  });
}

function cuGleifAddress(a) {
  const addr = a || {};
  const lines = Array.isArray(addr.addressLines) ? addr.addressLines.filter(Boolean).map(String) : [];
  return {
    lines,
    street: lines.join(", "),
    city: String(addr.city || ""),
    region: String(addr.region || ""),
    country: String(addr.country || ""),
    zip: String(addr.postalCode || ""),
  };
}

function cuGleifDetailRecord(r) {
  const at = (r && r.attributes) || {};
  const e = at.entity || {};
  const reg = at.registration || {};
  const otherNames = Array.isArray(e.transliteratedOtherNames)
    ? e.transliteratedOtherNames.map((n) => n && n.name).filter(Boolean)
    : [];
  return {
    lei: (r && r.id) || "",
    name: String((e.legalName && e.legalName.name) || ""),
    otherNames,
    jurisdiction: String(e.jurisdiction || ""),
    status: String(e.status || ""),
    registration: String(reg.status || ""),
    legalForm: String((e.legalForm && e.legalForm.id) || ""),
    category: String(e.category || ""),
    registeredAs: String(e.registeredAs || ""),
    registeredAt: String((e.registeredAt && e.registeredAt.id) || (at.registrationAuthority && at.registrationAuthority.id) || ""),
    legalAddress: cuGleifAddress(e.legalAddress),
    headquarters: cuGleifAddress(e.headquartersAddress || e.legalAddress),
    initialRegistrationDate: String(reg.initialRegistrationDate || "").slice(0, 10),
    lastUpdateDate: String(reg.lastUpdateDate || "").slice(0, 10),
    nextRenewalDate: String(reg.nextRenewalDate || "").slice(0, 10),
    managingLou: String(reg.managingLou || ""),
    corroborationLevel: String(reg.corroborationLevel || ""),
  };
}

async function cuGleifRecord(lei) {
  return cachedJson(`company:gleif-rec:${lei}`, 12 * 3600_000, false, async () => {
    const full = await cuGleifJson(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(lei)}`);
    return cuGleifDetailRecord(full && full.data);
  });
}

function cuEmptyFinancials(source, error) {
  return {
    source,
    available: false,
    error,
    currency: "",
    revenue: null,
    grossProfit: null,
    operatingIncome: null,
    netIncome: null,
    epsDiluted: null,
    dividendsPerShare: null,
    totalAssets: null,
    totalLiabilities: null,
    stockholdersEquity: null,
    cash: null,
    freeCashFlow: null,
    shares: null,
  };
}

function cuGlobalSources(symbol, quote, registry, fin) {
  const sources = [];
  if (quote) {
    sources.push({ name: "Yahoo Finance chart API (price and listing data)", url: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}` });
  }
  if (fin) {
    sources.push({
      name: "Yahoo Finance annual fundamentals (income statement, balance sheet)",
      url: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}/financials`,
      available: Boolean(fin.available),
    });
  }
  if (registry) {
    sources.push({ name: "GLEIF legal entity record", url: `https://search.gleif.org/#/record/${encodeURIComponent(registry.lei)}` });
  }
  return sources;
}

async function cuGlobalProfile(symbol) {
  const sym = cuSymbol(symbol);
  if (!sym) return { status: "error", message: "symbol must be a valid listing ticker (up to 16 characters)" };
  return cachedJson(`company:global-profile:${sym}`, 30 * 60_000, false, async () => {
    const [quote, yfin] = await Promise.all([cuQuote(sym), cuYahooFinancials(sym)]);
    const displayName = quote ? quote.longName || quote.name || sym : "";
    if (!quote || !displayName) {
      return {
        status: "not-found",
        view: "profile",
        kind: "global",
        fetchedAt: new Date().toISOString(),
        message: "No global listing data was returned for this ticker. Check the symbol, for example 7203.T or NESN.SW.",
        writes: 0,
      };
    }
    let registry = null;
    try {
      const match = await cuGleifMatch(`sym-${sym}`, quote.longName || quote.name || sym);
      if (match && match.lei) registry = await cuGleifRecord(match.lei);
    } catch {
      registry = null;
    }
    const emptyAddr = cuGleifAddress(null);
    const exchange = quote.exchange || "";
    const name = displayName;
    const fin = yfin && yfin.available
      ? yfin
      : cuEmptyFinancials(
          "Yahoo Finance annual fundamentals",
          (yfin && yfin.error) || "Yahoo Finance returned no annual financial figures for this listing. They are not estimated.",
        );
    const currency = quote.currency || fin.currency || "";
    const price = quote.price;
    const shares = fin.shares ? fin.shares.value : null;
    const eps = fin.epsDiluted ? fin.epsDiluted.value : null;
    const dps = fin.dividendsPerShare ? fin.dividendsPerShare.value : null;
    const marketCap = shares !== null && shares > 0 ? { value: price * shares, currency, basis: "Latest price × latest reported shares outstanding" } : null;
    const peRatio = eps !== null && eps > 0 ? { value: price / eps, basis: "Latest price ÷ latest annual diluted EPS" } : null;
    const dividendYield = dps !== null && dps > 0 ? { value: (dps / price) * 100, unit: "%", basis: "Latest annual dividend per share ÷ latest price" } : null;
    return {
      status: "connected",
      view: "profile",
      kind: "global",
      fetchedAt: new Date().toISOString(),
      writes: 0,
      sources: cuGlobalSources(sym, quote, registry, fin),
      company: { cik: "", lei: registry ? registry.lei : "", name, ticker: sym, tickers: [sym], exchanges: exchange ? [exchange] : [], symbol: sym },
      overview: {
        legalName: registry ? registry.name : name,
        lei: registry ? registry.lei : "",
        cik: "",
        tickers: [sym],
        exchanges: exchange ? [exchange] : [],
        symbol: sym,
        sic: "",
        sicDescription: "",
        entityType: registry ? registry.category : "",
        category: "",
        fiscalYearEnd: "",
        stateOfIncorporation: "",
        jurisdiction: registry ? registry.jurisdiction : "",
        legalForm: registry ? registry.legalForm : "",
        entityCategory: registry ? registry.category : "",
        registrationStatus: registry ? registry.registration : "",
        registeredAs: registry ? registry.registeredAs : "",
        registeredAt: registry ? registry.registeredAt : "",
        managingLou: registry ? registry.managingLou : "",
        registeredDate: registry ? registry.initialRegistrationDate : "",
        registryUpdated: registry ? registry.lastUpdateDate : "",
        entityStatus: registry ? registry.status : "",
        headquarters: registry ? registry.headquarters : emptyAddr,
        legalAddress: registry ? registry.legalAddress : emptyAddr,
        phone: "",
        website: "",
        investorWebsite: "",
        formerNames: [],
        description: "",
      },
      financials: { currency: currency || fin.currency || "", ...fin },
      quote,
      derived: { marketCap, peRatio, dividendYield },
      filings: [],
      notes: [
        "This company is shown from global listing data (Yahoo Finance) and, when a match is found, the GLEIF legal entity registry. It is not an SEC EDGAR company record, so it has no SEC filings.",
        "Financial figures are the latest annual reported values from Yahoo Finance fundamentals, in the company's reporting currency. Market capitalisation, P/E and dividend yield are calculated from the latest price and reported figures, and are estimates.",
        "Fields that this feed does not publish for the company (for example per-share figures) are shown as not reported. They are not estimated. Check the company's annual report for complete audited statements.",
        "Corporate ownership and subsidiary links come from GLEIF control records. GLEIF does not publish exact ownership percentages.",
        "Share prices come from Yahoo Finance and may be delayed or unavailable. Nothing here is investment advice.",
      ],
    };
  });
}

async function cuLeiProfile(lei) {
  const id = cuLei(lei);
  if (!id) return { status: "error", message: "lei must be an 18 to 20 character LEI" };
  return cachedJson(`company:lei-profile:${id}`, 12 * 3600_000, false, async () => {
    let registry = null;
    try {
      registry = await cuGleifRecord(id);
    } catch {
      registry = null;
    }
    if (!registry || !registry.name) {
      return {
        status: "not-found",
        view: "profile",
        kind: "global",
        fetchedAt: new Date().toISOString(),
        message: "No GLEIF legal entity record was found for this LEI.",
        writes: 0,
      };
    }
    const fin = cuEmptyFinancials(
      "Not available for an LEI-only lookup",
      "GLEIF publishes legal entity registration data and control links. It does not publish financial statements, share prices or filings. Search by company name or listing ticker to load annual financial figures when available.",
    );
    return {
      status: "connected",
      view: "profile",
      kind: "global",
      fetchedAt: new Date().toISOString(),
      writes: 0,
      sources: cuGlobalSources("", null, registry),
      company: { cik: "", lei: registry.lei, name: registry.name, ticker: "", tickers: [], exchanges: [], symbol: "" },
      overview: {
        legalName: registry.name,
        lei: registry.lei,
        cik: "",
        tickers: [],
        exchanges: [],
        symbol: "",
        sic: "",
        sicDescription: "",
        entityType: registry.category,
        category: "",
        fiscalYearEnd: "",
        stateOfIncorporation: "",
        jurisdiction: registry.jurisdiction,
        legalForm: registry.legalForm,
        entityCategory: registry.category,
        registrationStatus: registry.registration,
        registeredAs: registry.registeredAs,
        registeredAt: registry.registeredAt,
        managingLou: registry.managingLou,
        registeredDate: registry.initialRegistrationDate,
        registryUpdated: registry.lastUpdateDate,
        entityStatus: registry.status,
        headquarters: registry.headquarters,
        legalAddress: registry.legalAddress,
        phone: "",
        website: "",
        investorWebsite: "",
        formerNames: [],
        description: "",
      },
      financials: { currency: "", ...fin },
      quote: null,
      derived: { marketCap: null, peRatio: null, dividendYield: null },
      filings: [],
      notes: [
        "This company is shown from the GLEIF global legal entity registry using its Legal Entity Identifier (LEI).",
        "GLEIF publishes registration data and control links. It does not publish financial statements, share prices or filings.",
        "GLEIF does not publish exact ownership percentages, so none are shown or estimated.",
        "Nothing here is investment advice.",
      ],
    };
  });
}

async function cuCompare(ciks) {
  const columns = await Promise.all(
    ciks.map(async (cik) => {
      try {
        const p = await cuProfile(cik);
        return {
          cik,
          status: "connected",
          name: p.company.name,
          ticker: p.company.ticker,
          tickers: p.company.tickers,
          exchange: p.overview.exchanges[0] || "",
          exchanges: p.overview.exchanges,
          headquarters: p.overview.headquarters,
          fiscalYearEnd: p.overview.fiscalYearEnd,
          currency: p.financials.currency,
          financials: p.financials,
          quote: p.quote,
          derived: p.derived,
          sources: p.sources,
        };
      } catch (err) {
        return { cik, status: "unavailable", name: "", ticker: "", message: String((err && err.message) || err) };
      }
    }),
  );
  return {
    status: columns.some((c) => c.status === "connected") ? "connected" : "unavailable",
    view: "compare",
    fetchedAt: new Date().toISOString(),
    writes: 0,
    columns,
    sources: ["SEC EDGAR company submissions", "SEC EDGAR XBRL company facts", "Yahoo Finance chart API (price only)"],
    notes: [
      "Each column shows the latest annual SEC XBRL figures and the latest available price.",
      "Market capitalisation is the latest price multiplied by the latest reported shares outstanding. It is an estimate.",
    ],
  };
}

async function cuGleifJson(url) {
  const raw = await fetchText(url, 14000, { "user-agent": CU_UA, accept: "application/vnd.api+json" });
  return JSON.parse(raw);
}

function cuGleifEntity(r) {
  const e = (r && r.attributes && r.attributes.entity) || {};
  const otherNames = Array.isArray(e.transliteratedOtherNames)
    ? e.transliteratedOtherNames.map((n) => n && n.name).filter(Boolean)
    : [];
  return {
    lei: (r && r.id) || "",
    name: String((e.legalName && e.legalName.name) || ""),
    otherNames,
    jurisdiction: String(e.jurisdiction || ""),
    status: String(e.status || ""),
    registration: String((r && r.attributes && r.attributes.registration && r.attributes.registration.status) || ""),
  };
}

async function cuGleifMatch(cik, name) {
  return cachedJson(`company:gleif-match:${cik}`, 7 * 24 * 3600_000, false, async () => {
    const target = String(name || "").trim();
    if (!target) return null;
    const candidates = new Map();
    const add = (ent) => {
      if (!ent || !ent.lei || candidates.has(ent.lei)) return;
      const prev = candidates.get(ent.lei);
      if (prev) return;
      candidates.set(ent.lei, ent);
    };
    try {
      const d = await cuGleifJson(`https://api.gleif.org/api/v1/lei-records?filter%5Bentity.legalName%5D=${encodeURIComponent(target)}&page%5Bsize%5D=5`);
      for (const r of (d && d.data) || []) add(cuGleifEntity(r));
    } catch {
      /* try the next lookup */
    }
    try {
      const d = await cuGleifJson(`https://api.gleif.org/api/v1/fuzzycompletions?field=entity.legalName&q=${encodeURIComponent(target)}&page%5Bsize%5D=8`);
      for (const item of ((d && d.data) || []).slice(0, 8)) {
        const lei = item && item.relationships && item.relationships["lei-records"] && item.relationships["lei-records"].data && item.relationships["lei-records"].data.id;
        if (!lei) continue;
        add({ lei, name: String((item.attributes && item.attributes.value) || ""), otherNames: [], jurisdiction: "", status: "", registration: "" });
      }
    } catch {
      /* try the next lookup */
    }
    try {
      const shortQuery = cuCoreTokens(target).join(" ") || target;
      const d = await cuGleifJson(`https://api.gleif.org/api/v1/lei-records?filter%5Bfulltext%5D=${encodeURIComponent(shortQuery)}&page%5Bsize%5D=8`);
      for (const r of (d && d.data) || []) add(cuGleifEntity(r));
    } catch {
      /* try the next lookup */
    }
    const score = (ent) => Math.max(cuNameScore(target, ent.name), ...ent.otherNames.map((n) => cuNameScore(target, n)));
    const ranked = Array.from(candidates.values())
      .map((ent) => ({ ent, score: score(ent) }))
      .filter((x) => x.score >= 0.8);
    ranked.sort((a, b) => b.score - a.score || (b.ent.registration === "ISSUED") - (a.ent.registration === "ISSUED"));
    const best = ranked[0];
    if (!best) return null;
    try {
      const full = await cuGleifJson(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(best.ent.lei)}`);
      const ent = cuGleifEntity(full && full.data);
      return {
        ...ent,
        matchScore: Number(best.score.toFixed(2)),
        matchedOn: cuNameScore(target, ent.name) >= 0.8 ? "legal name" : "transliterated legal name",
      };
    } catch {
      return { ...best.ent, matchScore: Number(best.score.toFixed(2)), matchedOn: "legal name" };
    }
  });
}

async function cuOwnership(cik) {
  return cachedJson(`company:ownership:${cik}`, 12 * 3600_000, false, async () => {
    const rec = await cuCompanyRecord(cik);
    const base = {
      view: "ownership",
      cik,
      company: { cik, name: rec.name, ticker: rec.tickers[0] || "" },
      fetchedAt: new Date().toISOString(),
      writes: 0,
      source: "GLEIF Global LEI Foundation",
      sourceUrl: "https://search.gleif.org/",
      percentagesPublished: false,
    };
    let ent = null;
    let matchedBy = "";
    if (rec.lei && /^[A-Z0-9]{18,20}$/.test(rec.lei)) {
      try {
        const full = await cuGleifJson(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(rec.lei)}`);
        ent = { ...cuGleifEntity(full && full.data), matchScore: 1, matchedOn: "SEC submissions LEI field" };
        matchedBy = "LEI published in SEC submissions";
      } catch {
        ent = null;
      }
    }
    if (!ent) {
      try {
        const m = await cuGleifMatch(cik, rec.name);
        if (m) {
          ent = m;
          matchedBy = `GLEIF name match (${m.matchedOn}, similarity ${m.matchScore})`;
        }
      } catch {
        ent = null;
      }
    }
    if (!ent) {
      return {
        ...base,
        status: "not-found",
        entity: null,
        matchedBy: "",
        parents: [],
        children: [],
        childrenTotal: 0,
        message: "No GLEIF entity with a similar legal name was found, so ownership links are not shown for this company.",
      };
    }
    const lei = ent.lei;
    const [directRes, ultRes, childRes] = await Promise.allSettled([
      cuGleifJson(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(lei)}/direct-parent-relationship`),
      cuGleifJson(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(lei)}/ultimate-parent-relationship`),
      cuGleifJson(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(lei)}/direct-children?page%5Bsize%5D=25`),
    ]);
    const parentRef = (settled, relationLabel) => {
      if (settled.status !== "fulfilled") return null;
      const rel = settled.value && settled.value.data && settled.value.data.attributes && settled.value.data.attributes.relationship;
      if (!rel || !rel.endNode || !rel.endNode.id) return null;
      const periods = Array.isArray(rel.periods) ? rel.periods : [];
      const period = periods.find((p) => p && p.type === "RELATIONSHIP_PERIOD") || periods[0] || {};
      return {
        lei: rel.endNode.id,
        relationType: rel.type || "",
        relation: relationLabel,
        status: rel.status || "",
        since: String(period.startDate || (settled.value.data.attributes && settled.value.data.attributes.validFrom) || "").slice(0, 10),
      };
    };
    const resolveParent = async (ref) => {
      if (!ref) return null;
      try {
        const full = await cuGleifJson(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(ref.lei)}`);
        const e = cuGleifEntity(full && full.data);
        return { ...ref, name: e.name, otherNames: e.otherNames, jurisdiction: e.jurisdiction, status: e.status, registration: e.registration };
      } catch {
        return { ...ref, name: ref.lei, otherNames: [], jurisdiction: "", status: "", registration: "" };
      }
    };
    const [directParent, ultimateParent] = await Promise.all([
      resolveParent(parentRef(directRes, "Direct parent")),
      resolveParent(parentRef(ultRes, "Ultimate parent")),
    ]);
    const children = [];
    let childrenTotal = 0;
    let childrenError = "";
    if (childRes.status === "fulfilled") {
      const payload = childRes.value || {};
      const pagination = payload.meta && payload.meta.pagination;
      childrenTotal = Number(pagination && pagination.total != null ? pagination.total : (payload.data || []).length) || 0;
      for (const r of (payload.data || []).slice(0, 25)) {
        const e = cuGleifEntity(r);
        children.push({ name: e.name, lei: e.lei, jurisdiction: e.jurisdiction, status: e.status, registration: e.registration });
      }
    } else {
      childrenError = "GLEIF subsidiary records were unavailable for this request.";
    }
    return {
      ...base,
      status: "connected",
      entity: {
        lei: ent.lei,
        legalName: ent.name,
        otherNames: ent.otherNames || [],
        jurisdiction: ent.jurisdiction,
        status: ent.status,
        registration: ent.registration,
        matchScore: ent.matchScore != null ? ent.matchScore : null,
        matchedOn: ent.matchedOn || "",
      },
      matchedBy,
      parents: [ultimateParent, directParent].filter(Boolean),
      children,
      childrenTotal,
      childrenError,
      note: "GLEIF publishes parent and subsidiary control relationships (consolidation). It does not publish exact ownership percentages, so no percentage is shown or estimated.",
    };
  });
}

async function cuOwnershipRelations(base, ent, matchedBy) {
  const lei = ent.lei;
  const [directRes, ultRes, childRes] = await Promise.allSettled([
    cuGleifJson(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(lei)}/direct-parent-relationship`),
    cuGleifJson(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(lei)}/ultimate-parent-relationship`),
    cuGleifJson(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(lei)}/direct-children?page%5Bsize%5D=25`),
  ]);
  const parentRef = (settled, relationLabel) => {
    if (settled.status !== "fulfilled") return null;
    const rel = settled.value && settled.value.data && settled.value.data.attributes && settled.value.data.attributes.relationship;
    if (!rel || !rel.endNode || !rel.endNode.id) return null;
    const periods = Array.isArray(rel.periods) ? rel.periods : [];
    const period = periods.find((p) => p && p.type === "RELATIONSHIP_PERIOD") || periods[0] || {};
    return {
      lei: rel.endNode.id,
      relationType: rel.type || "",
      relation: relationLabel,
      status: rel.status || "",
      since: String(period.startDate || (settled.value.data.attributes && settled.value.data.attributes.validFrom) || "").slice(0, 10),
    };
  };
  const resolveParent = async (ref) => {
    if (!ref) return null;
    try {
      const full = await cuGleifJson(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(ref.lei)}`);
      const e = cuGleifEntity(full && full.data);
      return { ...ref, name: e.name, otherNames: e.otherNames, jurisdiction: e.jurisdiction, status: e.status, registration: e.registration };
    } catch {
      return { ...ref, name: ref.lei, otherNames: [], jurisdiction: "", status: "", registration: "" };
    }
  };
  const [directParent, ultimateParent] = await Promise.all([
    resolveParent(parentRef(directRes, "Direct parent")),
    resolveParent(parentRef(ultRes, "Ultimate parent")),
  ]);
  const children = [];
  let childrenTotal = 0;
  let childrenError = "";
  if (childRes.status === "fulfilled") {
    const payload = childRes.value || {};
    const pagination = payload.meta && payload.meta.pagination;
    childrenTotal = Number(pagination && pagination.total != null ? pagination.total : (payload.data || []).length) || 0;
    for (const r of (payload.data || []).slice(0, 25)) {
      const e = cuGleifEntity(r);
      children.push({ name: e.name, lei: e.lei, jurisdiction: e.jurisdiction, status: e.status, registration: e.registration });
    }
  } else {
    childrenError = "GLEIF subsidiary records were unavailable for this request.";
  }
  return {
    ...base,
    status: "connected",
    entity: {
      lei: ent.lei,
      legalName: ent.name,
      otherNames: ent.otherNames || [],
      jurisdiction: ent.jurisdiction,
      status: ent.status,
      registration: ent.registration,
      matchScore: ent.matchScore != null ? ent.matchScore : null,
      matchedOn: ent.matchedOn || "",
    },
    matchedBy,
    parents: [ultimateParent, directParent].filter(Boolean),
    children,
    childrenTotal,
    childrenError,
    note: "GLEIF publishes parent and subsidiary control relationships (consolidation). It does not publish exact ownership percentages, so no percentage is shown or estimated.",
  };
}

async function cuOwnershipByLei(lei) {
  const id = cuLei(lei);
  if (!id) return { status: "error", message: "lei must be an 18 to 20 character LEI" };
  return cachedJson(`company:ownership-lei:${id}`, 12 * 3600_000, false, async () => {
    const rec = await cuGleifRecord(id).catch(() => null);
    const base = {
      view: "ownership",
      kind: "global",
      lei: id,
      company: { cik: "", lei: id, name: (rec && rec.name) || id, ticker: "" },
      fetchedAt: new Date().toISOString(),
      writes: 0,
      source: "GLEIF Global LEI Foundation",
      sourceUrl: "https://search.gleif.org/",
      percentagesPublished: false,
    };
    if (!rec || !rec.name) {
      return {
        ...base,
        status: "not-found",
        entity: null,
        matchedBy: "",
        parents: [],
        children: [],
        childrenTotal: 0,
        message: "No GLEIF legal entity record was found for this LEI, so ownership links are not shown.",
      };
    }
    return cuOwnershipRelations(base, { ...rec, matchScore: 1, matchedOn: "LEI" }, "LEI selected from GLEIF registry");
  });
}

async function cuGlobalOwnership(symbol) {
  const sym = cuSymbol(symbol);
  if (!sym) return { status: "error", message: "symbol must be a valid listing ticker (up to 16 characters)" };
  return cachedJson(`company:ownership-global:${sym}`, 12 * 3600_000, false, async () => {
    const quote = await cuQuote(sym);
    const name = quote ? quote.longName || quote.name : "";
    const base = {
      view: "ownership",
      kind: "global",
      symbol: sym,
      lei: "",
      company: { cik: "", lei: "", name: name || sym, ticker: sym },
      fetchedAt: new Date().toISOString(),
      writes: 0,
      source: "GLEIF Global LEI Foundation",
      sourceUrl: "https://search.gleif.org/",
      percentagesPublished: false,
    };
    if (!quote || !name) {
      return {
        ...base,
        status: "not-found",
        entity: null,
        matchedBy: "",
        parents: [],
        children: [],
        childrenTotal: 0,
        message: "No global listing or GLEIF entity was found for this ticker, so ownership links are not shown.",
      };
    }
    const match = await cuGleifMatch(`sym-${sym}`, name).catch(() => null);
    if (!match) {
      return {
        ...base,
        status: "not-found",
        entity: null,
        matchedBy: "",
        parents: [],
        children: [],
        childrenTotal: 0,
        message: "No GLEIF entity with a similar legal name was found, so ownership links are not shown for this company.",
      };
    }
    base.lei = match.lei;
    base.company.lei = match.lei;
    base.company.name = match.name || name;
    return cuOwnershipRelations(base, match, `GLEIF name match (${match.matchedOn || "legal name"}, similarity ${match.matchScore != null ? match.matchScore : "n/a"})`);
  });
}

async function companyRequest(url) {
  const view = (url.searchParams.get("view") || "search").toLowerCase();
  if (view === "search") {
    const q = (url.searchParams.get("q") || "").trim();
    if (!q) return { status: "error", message: "q is required" };
    return cuSearch(q, (url.searchParams.get("exchange") || "").trim());
  }
  if (view === "profile" || view === "ownership") {
    const rawCik = url.searchParams.get("cik");
    const rawLei = url.searchParams.get("lei");
    const rawSymbol = url.searchParams.get("symbol");
    if (rawCik != null && rawCik.trim() !== "") {
      const cik = cuCik(rawCik);
      if (!cik) return { status: "error", message: "cik must be a numeric SEC CIK (up to 10 digits)" };
      try {
        return view === "profile" ? await cuProfile(cik) : await cuOwnership(cik);
      } catch (err) {
        const msg = String((err && err.message) || err);
        if (/HTTP 404/.test(msg)) return { status: "not-found", view, message: "No SEC registrant was found for this CIK.", fetchedAt: new Date().toISOString() };
        throw err;
      }
    }
    if (rawLei != null && rawLei.trim() !== "") {
      const lei = cuLei(rawLei);
      if (!lei) return { status: "error", message: "lei must be an 18 to 20 character Legal Entity Identifier" };
      return view === "profile" ? await cuLeiProfile(lei) : await cuOwnershipByLei(lei);
    }
    if (rawSymbol != null && rawSymbol.trim() !== "") {
      const symbol = cuSymbol(rawSymbol);
      if (!symbol) return { status: "error", message: "symbol must be a valid listing ticker (up to 16 characters)" };
      return view === "profile" ? await cuGlobalProfile(symbol) : await cuGlobalOwnership(symbol);
    }
    return { status: "error", message: "cik, lei or symbol is required" };
  }
  if (view === "compare") {
    const raw = (url.searchParams.get("ciks") || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!raw.length) return { status: "error", message: "ciks is required (1 to 3 comma-separated CIKs)" };
    if (raw.length > 3) return { status: "error", message: "compare accepts 1 to 3 CIKs" };
    const ciks = raw.map(cuCik);
    if (ciks.some((c) => !c)) return { status: "error", message: "ciks must be numeric SEC CIKs" };
    if (new Set(ciks).size !== ciks.length) return { status: "error", message: "Duplicate CIK in comparison" };
    return cuCompare(ciks);
  }
  return { status: "error", message: "Unknown company view" };
}

/* ------------------------------------------------------------------ */
/* IPO INTELLIGENCE — read-only API (see ipoWorker.js)                 */
/* ------------------------------------------------------------------ */

const ipoIntelApi = createIpoIntel({
  cachedJson,
  fetchJson,
  toNumber,
  ipoCalendar,
  ipoIndia,
  ipoPrice,
  nseIpoSubscription,
  ipoSubscriptionHistory,
  secTickerMap,
  cuProfile,
  cuOwnership,
  cuGlobalProfile,
  cuGlobalOwnership,
  cuSearch,
  cuFactRows,
  cuCoreTokens,
  currentUtcMonth,
  CU_UA,
  SEC_UA,
});

/* ------------------------------------------------------------------ */
/* GLOBAL CAPITAL FLOW UNIVERSE — read-only API (see capitalWorker.js) */
/* ------------------------------------------------------------------ */

const capitalIntelApi = createCapitalIntel({
  cachedJson,
  fetchText,
  fetchJson,
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: { "access-control-allow-origin": url.origin, "access-control-allow-methods": "GET, OPTIONS" },
      });
    }
    if (request.method !== "GET") return json({ status: "error", message: "Method not allowed" }, 405);

    const syncRoute = url.pathname === "/api/sync/run" || (url.pathname === "/api/ipo" && url.searchParams.get("view") === "run");
    if (!rateLimit(request, url, syncRoute ? 30 : 240, 60_000)) {
      return json({ status: "error", message: "Too many requests. Try again shortly." }, 429);
    }

    const force = url.searchParams.get("refresh") === "1";

    try {
      if (url.pathname === "/api/health") return json(await healthReport(env));
      if (url.pathname === "/api/sync/status") return json(await ipoSyncStatus(env));
      if (url.pathname === "/api/sync/run") {
        const auth = await authorizeSync(request, env, url);
        if (!auth.ok) return json({ status: "unauthorized", message: auth.message }, auth.status);
        const stage = (url.searchParams.get("stage") || "all").toLowerCase();
        if (!IPO_SYNC_STAGES.has(stage)) return json({ status: "error", message: "stage must be calendar, india, news or all" }, 400);
        const dryRun = ["1", "true", "yes"].includes((url.searchParams.get("dryRun") || url.searchParams.get("dry_run") || "").toLowerCase());
        return json(await runSyncRequest(env, stage, { dryRun }));
      }

      if (url.pathname === "/api/news") return json(await loadNews(force));

      if (url.pathname === "/api/market") {
        const requested = (url.searchParams.get("symbols") || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const symbols = requested.filter((s) => ALLOWED_SYMBOLS.has(s)).slice(0, 12);
        if (!symbols.length) return json({ status: "error", message: "No supported symbols" }, 400);
        return json(
          await cachedJson(`market:${symbols.join(",")}`, 2 * 60_000, force, () => loadMarket(symbols)),
        );
      }

      if (url.pathname === "/api/history") {
        const symbol = (url.searchParams.get("symbol") || "").trim();
        if (!ALLOWED_SYMBOLS.has(symbol)) return json({ status: "error", message: "Unsupported symbol" }, 400);
        const range = ["1d", "5d", "1mo", "3mo", "6mo", "1y"].includes(url.searchParams.get("range") || "")
          ? url.searchParams.get("range")
          : "1mo";
        const interval = ["5m", "15m", "1h", "1d", "1wk"].includes(url.searchParams.get("interval") || "")
          ? url.searchParams.get("interval")
          : "1d";
        return json(
          await cachedJson(`history:${symbol}:${range}:${interval}`, 10 * 60_000, force, () =>
            loadHistory(symbol, range, interval),
          ),
        );
      }

      if (url.pathname === "/api/calendar") return json(await loadCalendar(force));

      if (url.pathname === "/api/ipo") {
        const view = url.searchParams.get("view") || "calendar";
        if (view === "calendar") {
          const month = (url.searchParams.get("month") || "").trim();
          if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || Number(month.slice(0, 4)) < 1980 || Number(month.slice(0, 4)) > 2035) {
            return json({ status: "error", message: "Month must be YYYY-MM between 1980 and 2035" }, 400);
          }
          return json(await ipoCalendar(month, force, env));
        }
        if (view === "india") return json(await ipoIndia(force, env));
        if (view === "overview") return json(await ipoOverview(force, env));
        if (view === "sync") return json(await ipoSyncStatus(env));
        if (view === "run") {
          const auth = await authorizeSync(request, env, url);
          if (!auth.ok) return json({ status: "unauthorized", message: auth.message }, auth.status);
          const stage = (url.searchParams.get("stage") || "all").toLowerCase();
          if (!IPO_SYNC_STAGES.has(stage)) return json({ status: "error", message: "stage must be calendar, india, news or all" }, 400);
          const dryRun = ["1", "true", "yes"].includes((url.searchParams.get("dryRun") || url.searchParams.get("dry_run") || "").toLowerCase());
          return json(await runSyncRequest(env, stage, { dryRun }));
        }
        if (view === "px") {
          const symbol = (url.searchParams.get("symbol") || "").trim().toUpperCase();
          if (!/^[A-Z0-9.\-]{1,12}$/.test(symbol)) return json({ status: "error", message: "Invalid symbol" }, 400);
          const from = (url.searchParams.get("from") || "").trim();
          const fromSafe = /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : "";
          return json(await ipoPrice(symbol, fromSafe, force));
        }
        if (view === "sec") {
          const ticker = (url.searchParams.get("ticker") || "").trim().toUpperCase();
          if (!/^[A-Z0-9.\-]{1,12}$/.test(ticker)) return json({ status: "error", message: "Invalid ticker" }, 400);
          return json(await ipoSec(ticker, force));
        }
        if (view === "news") return json(await ipoNews(force, env));
        return json({ status: "error", message: "Unknown IPO view" }, 400);
      }

      if (url.pathname === "/api/ipo-intel") {
        const out = await ipoIntelApi.request(url, env);
        if (out && out.status === "error") return json(out, 400);
        return json(out);
      }

      if (url.pathname === "/api/tariff") {
        const out = await tariffRequest(url, env);
        if (out && out.status === "error") return json(out, 400);
        return json(out);
      }

      if (url.pathname === "/api/capital") {
        const out = await capitalIntelApi.request(url, env);
        if (out && out.status === "error") return json(out, 400);
        return json(out);
      }

      if (url.pathname === "/api/company") {
        const out = await companyRequest(url);
        if (out && out.status === "error") return json(out, 400);
        return json(out);
      }

      if (url.pathname === "/api/wb") {
        if (url.searchParams.get("meta") === "countries") return json(await wbMeta());
        const indicator = (url.searchParams.get("indicator") || "").trim().toUpperCase();
        if (indicator && !WB_INDICATORS.has(indicator)) {
          return json({ status: "error", message: "Unsupported indicator" }, 400);
        }
        if (url.searchParams.get("map") === "1") {
          if (!indicator) return json({ status: "error", message: "Missing indicator" }, 400);
          const year = Number(url.searchParams.get("year"));
          if (!Number.isInteger(year) || year < 1960 || year > 2026) {
            return json({ status: "error", message: "Year out of range" }, 400);
          }
          return json(await wbMap(indicator, year));
        }
        const iso3 = (url.searchParams.get("country") || "").trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(iso3)) return json({ status: "error", message: "Country code required" }, 400);
        if (url.searchParams.get("bundle") === "1") return json(await wbBundle(iso3));
        if (!indicator) return json({ status: "error", message: "Missing indicator" }, 400);
        return json(await wbSeries(iso3, indicator));
      }

      return json({ status: "error", message: "Unknown route" }, 404);
    } catch (err) {
      return json(
        { status: "unavailable", message: String((err && err.message) || err), fetchedAt: new Date().toISOString() },
        502,
      );
    }
  },
};
