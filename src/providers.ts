/**
 * Data providers for AKVERSE GLOBAL.
 *
 * Only keyless, CORS-enabled public endpoints are called from the browser.
 * Every response keeps its source and timestamp, and a failed call returns an
 * "unavailable" row rather than a guessed number.
 */

export type IndicatorPoint = { year: number; value: number };

export type IndicatorSeries = {
  id: string;
  label: string;
  unit: string;
  points: IndicatorPoint[];
  latest: IndicatorPoint | null;
  year: number | null;
};

export type CountryIndicators = {
  source: string;
  updated: string;
  series: IndicatorSeries[];
};

const WB_INDICATORS: { id: string; label: string; unit: string }[] = [
  { id: "NY.GDP.MKTP.KD.ZG", label: "GDP growth", unit: "% annual" },
  { id: "FP.CPI.TOTL.ZG", label: "Inflation (CPI)", unit: "% annual" },
  { id: "SL.UEM.TOTL.ZS", label: "Unemployment", unit: "% labour force" },
];

const wbCache = new Map<string, CountryIndicators>();

async function getJson<T>(url: string, ms = 12000): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(String(res.status));
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

async function getJsonRetry<T>(url: string): Promise<T> {
  try {
    return await getJson<T>(url);
  } catch {
    return await getJson<T>(url);
  }
}

export async function loadCountryIndicators(iso3: string): Promise<CountryIndicators> {
  const cached = wbCache.get(iso3);
  if (cached) return cached;
  const results = await Promise.all(
    WB_INDICATORS.map(async (def) => {
      const url = `https://api.worldbank.org/v2/country/${iso3}/indicator/${def.id}?format=json&per_page=12&date=2014:2026`;
      const raw = await getJsonRetry<[ { lastupdated?: string }, { date: string; value: number | null }[] ]>(url);
      const rows = (raw[1] ?? [])
        .filter((r) => r.value !== null && Number.isFinite(Number(r.value)))
        .map((r) => ({ year: Number(r.date), value: Number(r.value) }))
        .sort((a, b) => a.year - b.year);
      const series: IndicatorSeries = {
        id: def.id,
        label: def.label,
        unit: def.unit,
        points: rows,
        latest: rows.length ? rows[rows.length - 1] : null,
        year: rows.length ? rows[rows.length - 1].year : null,
      };
      return series;
    }),
  );
  const data: CountryIndicators = {
    source: "World Bank Open Data",
    updated: new Date().toISOString().slice(0, 10),
    series: results,
  };
  wbCache.set(iso3, data);
  return data;
}

const gdpCache = new Map<string, number | null>();

/** Latest annual GDP growth for one country (single small World Bank request). */
export async function loadGdpGrowth(iso3: string): Promise<number | null> {
  if (gdpCache.has(iso3)) return gdpCache.get(iso3) ?? null;
  const url = `https://api.worldbank.org/v2/country/${iso3}/indicator/NY.GDP.MKTP.KD.ZG?format=json&per_page=12&date=2014:2026`;
  const raw = await getJsonRetry<[ { lastupdated?: string }, { date: string; value: number | null }[] ]>(url);
  const rows = (raw[1] ?? [])
    .filter((r) => r.value !== null && Number.isFinite(Number(r.value)))
    .sort((a, b) => Number(a.date) - Number(b.date));
  const value = rows.length ? Number(rows[rows.length - 1].value) : null;
  gdpCache.set(iso3, value);
  return value;
}

/** One request for every country: iso3 -> latest GDP growth (annual %). */
export async function loadGdpMap(): Promise<Record<string, number | null>> {
  const url =
    "https://api.worldbank.org/v2/country/all/indicator/NY.GDP.MKTP.KD.ZG?format=json&per_page=2000&date=2023:2026";
  const raw = await getJsonRetry<[ { lastupdated?: string }, { countryiso3code: string; date: string; value: number | null }[] ]>(url);
  const out: Record<string, number | null> = {};
  const year: Record<string, number> = {};
  (raw[1] ?? []).forEach((r) => {
    if (r.value === null || !r.countryiso3code) return;
    const y = Number(r.date);
    if (!year[r.countryiso3code] || y > year[r.countryiso3code]) {
      year[r.countryiso3code] = y;
      out[r.countryiso3code] = Number(r.value);
    }
  });
  return out;
}

export type Quote = {
  id: string;
  label: string;
  value: string;
  change?: number;
  updated: string;
  source: string;
  status: "daily" | "delayed" | "unavailable";
};

/* ------------------------------------------------------------------ */
/* Site API helpers                                                    */
/* ------------------------------------------------------------------ */

async function apiJson<T>(path: string): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 14000);
  try {
    const res = await fetch(path, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`API ${res.status}`);
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Commodities                                                         */
/* ------------------------------------------------------------------ */

export type CommodityQuote = {
  id: string;
  symbol: string;
  label: string;
  name: string;
  kind: "futures" | "spot";
  price: number | null;
  change: number | null;
  changePct: number | null;
  high: number | null;
  low: number | null;
  currency: string;
  exchange: string;
  unit: string;
  updated: string;
  source: string;
  status: "delayed" | "unavailable";
};

type MarketApi = {
  status: string;
  fetchedAt: string;
  source: string;
  quotes: {
    symbol: string;
    price: number | null;
    previous?: number | null;
    change?: number | null;
    changePct?: number | null;
    dayHigh?: number | null;
    dayLow?: number | null;
    currency?: string;
    exchange?: string;
    updated?: string;
    status?: string;
  }[];
};

type GoldApi = { price: number; updatedAt: string; name: string };

type CommodityDef = {
  id: string;
  label: string;
  name: string;
  symbol: string;
  spot?: string;
  unit: string;
  exchange: string;
};

export type CommodityBundle = {
  status: "connected" | "partial" | "unavailable";
  futuresAt: string;
  spotAt: string;
  quotes: CommodityQuote[];
  errors: string[];
};

let commodityCache: { at: number; data: CommodityBundle } | null = null;

function blankCommodity(def: CommodityDef, kind: "futures" | "spot"): CommodityQuote {
  return {
    id: def.id,
    symbol: kind === "spot" ? def.spot ?? def.symbol : def.symbol,
    label: def.label,
    name: def.name,
    kind,
    price: null,
    change: null,
    changePct: null,
    high: null,
    low: null,
    currency: "USD",
    exchange: kind === "spot" ? "OTC spot · " + (def.spot ?? "") : def.exchange,
    unit: def.unit,
    updated: "",
    source: kind === "spot" ? "GoldAPI.io" : "Yahoo Finance",
    status: "unavailable",
  };
}

export async function loadCommodities(defs: CommodityDef[], force = false): Promise<CommodityBundle> {
  if (!force && commodityCache && Date.now() - commodityCache.at < 3 * 60_000) return commodityCache.data;

  const futuresQuote: Quote = { id: "x", label: "", value: "", updated: "", source: "", status: "unavailable" };
  void futuresQuote;

  const futures = defs.map((d) => blankCommodity(d, "futures"));
  const spotDefs = defs.filter((d) => d.spot);
  const spots = spotDefs.map((d) => blankCommodity(d, "spot"));
  const errors: string[] = [];
  let futuresAt = "";
  let spotAt = "";

  const futuresPromise = apiJson<MarketApi>(`/api/market?symbols=${defs.map((d) => encodeURIComponent(d.symbol)).join(",")}`)
    .then((data) => {
      futuresAt = data.fetchedAt;
      data.quotes.forEach((q) => {
        const row = futures.find((f) => f.symbol === q.symbol);
        if (!row || q.price === null || q.price === undefined) return;
        row.price = q.price;
        row.change = q.change ?? null;
        row.changePct = q.changePct ?? null;
        row.high = q.dayHigh ?? null;
        row.low = q.dayLow ?? null;
        row.currency = q.currency || "USD";
        row.exchange = q.exchange || row.exchange;
        row.updated = q.updated || data.fetchedAt;
        row.status = "delayed";
      });
    })
    .catch(() => errors.push("Futures quotes unavailable"));

  const spotPromise = Promise.allSettled(
    spotDefs.map(async (d) => {
      const data = await getJson<GoldApi>(`https://api.gold-api.com/price/${d.spot}`);
      const row = spots.find((s) => s.symbol === d.spot);
      if (!row || !Number.isFinite(data.price)) return;
      row.price = data.price;
      row.updated = data.updatedAt;
      row.status = "delayed";
      spotAt = data.updatedAt;
    }),
  ).then((res) => {
    if (res.every((r) => r.status === "rejected")) errors.push("Spot metals provider unavailable");
  });

  await Promise.all([futuresPromise, spotPromise]);

  const quotes = [...spots, ...futures];
  const live = quotes.filter((q) => q.status !== "unavailable").length;
  const data: CommodityBundle = {
    status: live === 0 ? "unavailable" : live === quotes.length ? "connected" : "partial",
    futuresAt,
    spotAt,
    quotes,
    errors,
  };
  commodityCache = { at: Date.now(), data };
  return data;
}

/* ------------------------------------------------------------------ */
/* Indices                                                             */
/* ------------------------------------------------------------------ */

export type IndexQuote = {
  id: string;
  label: string;
  value: number | null;
  changePct: number | null;
  updated: string;
  status: "delayed" | "unavailable";
};

export type IndexBundle = {
  status: "connected" | "unavailable";
  fetchedAt: string;
  quotes: IndexQuote[];
};

const INDEX_SYMBOLS: { id: string; label: string; symbol: string }[] = [
  { id: "spx", label: "S&P 500", symbol: "^GSPC" },
  { id: "ndx", label: "NASDAQ Composite", symbol: "^IXIC" },
  { id: "dji", label: "Dow Jones", symbol: "^DJI" },
  { id: "ftse", label: "FTSE 100", symbol: "^FTSE" },
  { id: "dax", label: "DAX", symbol: "^GDAXI" },
  { id: "nkx", label: "Nikkei 225", symbol: "^N225" },
  { id: "hsi", label: "Hang Seng", symbol: "^HSI" },
  { id: "nifty", label: "NIFTY 50", symbol: "^NSEI" },
  { id: "sensex", label: "SENSEX", symbol: "^BSESN" },
];

let indexCache: { at: number; data: IndexBundle } | null = null;

export async function loadIndices(): Promise<IndexBundle> {
  if (indexCache && Date.now() - indexCache.at < 3 * 60_000) return indexCache.data;
  const quotes: IndexQuote[] = INDEX_SYMBOLS.map((s) => ({
    id: s.id,
    label: s.label,
    value: null,
    changePct: null,
    updated: "",
    status: "unavailable",
  }));
  let fetchedAt = "";
  try {
    const data = await apiJson<MarketApi>(`/api/market?symbols=${INDEX_SYMBOLS.map((s) => encodeURIComponent(s.symbol)).join(",")}`);
    fetchedAt = data.fetchedAt;
    data.quotes.forEach((q) => {
      const row = quotes.find((r) => INDEX_SYMBOLS.find((s) => s.id === r.id)?.symbol === q.symbol);
      if (!row || q.price === null || q.price === undefined) return;
      row.value = q.price;
      row.changePct = q.changePct ?? null;
      row.updated = q.updated || data.fetchedAt;
      row.status = "delayed";
    });
  } catch {
    /* rows stay unavailable */
  }
  const bundle: IndexBundle = {
    status: quotes.some((q) => q.status === "delayed") ? "connected" : "unavailable",
    fetchedAt,
    quotes,
  };
  indexCache = { at: Date.now(), data: bundle };
  return bundle;
}

export type HistoryPoint = { t: string; close: number };
export type HistoryBundle = {
  status: "connected" | "unavailable";
  symbol: string;
  points: HistoryPoint[];
  fetchedAt: string;
  currency: string;
  exchange: string;
};

const historyCache = new Map<string, HistoryBundle>();

export async function loadHistory(symbol: string, range = "1mo"): Promise<HistoryBundle> {
  const key = `${symbol}|${range}`;
  const hit = historyCache.get(key);
  if (hit) return hit;
  const data = await apiJson<HistoryBundle>(
    `/api/history?symbol=${encodeURIComponent(symbol)}&range=${encodeURIComponent(range)}&interval=1d`,
  );
  historyCache.set(key, data);
  return data;
}

/* ------------------------------------------------------------------ */
/* News                                                                */
/* ------------------------------------------------------------------ */

export type NewsItem = {
  id: string;
  title: string;
  link: string;
  publisher: string;
  published: string;
  category: string;
  region: string;
  source: string;
};

export type NewsSource = {
  id: string;
  name: string;
  publisher: string;
  url: string;
  count: number;
  status: "connected" | "unavailable";
};

export type NewsBundle = {
  status: "connected" | "unavailable";
  fetchedAt: string;
  items: NewsItem[];
  sources: NewsSource[];
};

export async function loadNews(force = false): Promise<NewsBundle> {
  return apiJson<NewsBundle>(`/api/news${force ? "?refresh=1" : ""}`);
}

/* ------------------------------------------------------------------ */
/* Economic calendar                                                   */
/* ------------------------------------------------------------------ */

export type CalendarEvent = {
  title: string;
  currency: string;
  date: string;
  impact: "High" | "Medium" | "Low";
  previous: string;
  forecast: string;
  actual: string;
  unit?: string;
};

export type CalendarBundle = {
  status: "connected" | "unavailable";
  fetchedAt: string;
  source: string;
  sourceUrl: string;
  events: CalendarEvent[];
};

export async function loadCalendar(force = false): Promise<CalendarBundle> {
  return apiJson<CalendarBundle>(`/api/calendar${force ? "?refresh=1" : ""}`);
}

export type QuoteBundle = {
  fx: Quote[];
  crypto: Quote[];
  fxUpdated: string;
  cryptoUpdated: string;
  fxStatus: "connected" | "unavailable";
  cryptoStatus: "connected" | "unavailable";
};

let quoteCache: { at: number; data: QuoteBundle } | null = null;

const FX_IDS = ["eurusd", "gbpusd", "usdjpy", "usdinr"];

type ErApi = {
  result: string;
  time_last_update_utc: string;
  rates: Record<string, number>;
};

type CoinGecko = Record<string, { usd: number; usd_24h_change?: number; last_updated_at?: number }>;

export async function loadQuotes(): Promise<QuoteBundle> {
  if (quoteCache && Date.now() - quoteCache.at < 5 * 60_000) return quoteCache.data;

  const fx: Quote[] = FX_IDS.map((id) => ({
    id,
    label: id === "eurusd" ? "EUR/USD" : id === "gbpusd" ? "GBP/USD" : id === "usdjpy" ? "USD/JPY" : "USD/INR",
    value: "—",
    updated: "",
    source: "ExchangeRate-API",
    status: "unavailable",
  }));
  const crypto: Quote[] = [
    { id: "btc", label: "BTC", value: "—", updated: "", source: "CoinGecko", status: "unavailable" },
    { id: "eth", label: "ETH", value: "—", updated: "", source: "CoinGecko", status: "unavailable" },
  ];
  let fxUpdated = "";
  let cryptoUpdated = "";
  let fxStatus: QuoteBundle["fxStatus"] = "unavailable";
  let cryptoStatus: QuoteBundle["cryptoStatus"] = "unavailable";

  try {
    const data = await getJson<ErApi>("https://open.er-api.com/v6/latest/USD");
    if (data.result === "success") {
      const r = data.rates;
      const fmt = (v: number, digits: number) => v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
      const values: Record<string, number> = {
        eurusd: 1 / r.EUR,
        gbpusd: 1 / r.GBP,
        usdjpy: r.JPY,
        usdinr: r.INR,
      };
      fx.forEach((q) => {
        const v = values[q.id];
        if (Number.isFinite(v)) {
          q.value = fmt(v, q.id === "usdinr" || q.id === "usdjpy" ? 2 : 4);
          q.status = "daily";
          q.updated = data.time_last_update_utc;
        }
      });
      fxUpdated = data.time_last_update_utc;
      fxStatus = "connected";
    }
  } catch {
    fxStatus = "unavailable";
  }

  try {
    const data = await getJson<CoinGecko>(
      "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true",
    );
    const map: Record<string, string> = { btc: "bitcoin", eth: "ethereum" };
    crypto.forEach((q) => {
      const row = data[map[q.id]];
      if (row && Number.isFinite(row.usd)) {
        q.value = `$${row.usd.toLocaleString("en-US", { maximumFractionDigits: row.usd >= 1000 ? 0 : 2 })}`;
        q.change = typeof row.usd_24h_change === "number" ? row.usd_24h_change : undefined;
        q.status = "delayed";
        q.updated = row.last_updated_at ? new Date(row.last_updated_at * 1000).toISOString() : "";
        cryptoUpdated = q.updated;
      }
    });
    cryptoStatus = crypto.some((q) => q.status === "delayed") ? "connected" : "unavailable";
  } catch {
    cryptoStatus = "unavailable";
  }

  const data: QuoteBundle = { fx, crypto, fxUpdated, cryptoUpdated, fxStatus, cryptoStatus };
  quoteCache = { at: Date.now(), data };
  return data;
}

/* ------------------------------------------------------------------ */
/* Historical economy — World Bank                                     */
/* ------------------------------------------------------------------ */

export type WbPoint = { year: number; value: number; obs?: string };

export type WbSeries = {
  status: "connected" | "unavailable";
  indicator: string;
  name: string;
  points: WbPoint[];
  available: boolean;
  lastUpdated: string;
  fetchedAt: string;
  source: string;
};

export type WbBundle = {
  status: "connected" | "unavailable";
  country: string;
  source: string;
  fetchedAt: string;
  lastUpdated: string;
  failed: number;
  series: Record<string, WbSeries>;
};

export type WbCountry = {
  iso3: string;
  iso2: string;
  name: string;
  region: string;
  income: string;
  capital: string;
  lat: number | null;
  lon: number | null;
};

export type WbCountryList = {
  status: "connected" | "unavailable";
  fetchedAt: string;
  source: string;
  countries: WbCountry[];
};

export type WbMap = {
  status: "connected" | "unavailable";
  indicator: string;
  year: number;
  values: Record<string, number>;
  observed: Record<string, number>;
  lastUpdated: string;
  fetchedAt: string;
  source: string;
};

const wbBundleCache = new Map<string, WbBundle>();
const wbMapCache = new Map<string, WbMap>();
let wbCountryCache: { at: number; data: WbCountryList } | null = null;

async function apiJsonLong<T>(path: string, ms = 26000): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(path, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`API ${res.status}`);
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function loadWbCountries(): Promise<WbCountryList> {
  if (wbCountryCache && Date.now() - wbCountryCache.at < 6 * 3600_000) return wbCountryCache.data;
  const data = await apiJsonLong<WbCountryList>("/api/wb?meta=countries");
  wbCountryCache = { at: Date.now(), data };
  return data;
}

export async function loadWbBundle(iso3: string, force = false): Promise<WbBundle> {
  const cached = wbBundleCache.get(iso3);
  if (!force && cached) return cached;
  const data = await apiJsonLong<WbBundle>(`/api/wb?country=${encodeURIComponent(iso3)}&bundle=1`);
  wbBundleCache.set(iso3, data);
  return data;
}

export async function loadWbSeries(iso3: string, indicator: string): Promise<WbSeries> {
  const data = await apiJsonLong<WbSeries>(
    `/api/wb?country=${encodeURIComponent(iso3)}&indicator=${encodeURIComponent(indicator)}`,
  );
  return data;
}

export async function loadWbMap(indicator: string, year: number): Promise<WbMap> {
  const key = `${indicator}|${year}`;
  const hit = wbMapCache.get(key);
  if (hit) return hit;
  const data = await apiJsonLong<WbMap>(
    `/api/wb?indicator=${encodeURIComponent(indicator)}&year=${year}&map=1`,
  );
  wbMapCache.set(key, data);
  return data;
}

export function peekWbBundle(iso3: string): WbBundle | undefined {
  return wbBundleCache.get(iso3);
}
