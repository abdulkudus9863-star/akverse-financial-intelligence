/**
 * AKVERSE GLOBAL — reference data and market-session logic.
 *
 * Everything here is static reference material except the clock. No price,
 * return or event is generated: the data layer exposes a provider object with
 * status "not-connected" until a real backend is added.
 */

export type Centre = {
  id: string;
  city: string;
  region: string;
  lat: number;
  lon: number;
  exchanges: string[];
  currencies: string[];
  instruments: string[];
  note?: string;
};

export const CENTRES: Centre[] = [
  {
    id: "new-york",
    city: "New York",
    region: "North America",
    lat: 40.7128,
    lon: -74.006,
    exchanges: ["NYSE", "NASDAQ"],
    currencies: ["USD"],
    instruments: ["S&P 500", "NASDAQ 100", "Dow Jones"],
  },
  {
    id: "chicago",
    city: "Chicago",
    region: "North America",
    lat: 41.8781,
    lon: -87.6298,
    exchanges: ["CME Group", "Cboe"],
    currencies: ["USD"],
    instruments: ["S&P 500 futures", "US Treasury futures", "VIX"],
  },
  {
    id: "toronto",
    city: "Toronto",
    region: "North America",
    lat: 43.6532,
    lon: -79.3832,
    exchanges: ["Toronto Stock Exchange"],
    currencies: ["CAD"],
    instruments: ["S&P/TSX Composite"],
  },
  {
    id: "london",
    city: "London",
    region: "Europe",
    lat: 51.5074,
    lon: -0.1278,
    exchanges: ["London Stock Exchange"],
    currencies: ["GBP"],
    instruments: ["FTSE 100", "GBP/USD"],
  },
  {
    id: "frankfurt",
    city: "Frankfurt",
    region: "Europe",
    lat: 50.1109,
    lon: 8.6821,
    exchanges: ["Xetra", "Eurex"],
    currencies: ["EUR"],
    instruments: ["DAX", "EURO STOXX 50"],
  },
  {
    id: "zurich",
    city: "Zurich",
    region: "Europe",
    lat: 47.3769,
    lon: 8.5417,
    exchanges: ["SIX Swiss Exchange"],
    currencies: ["CHF"],
    instruments: ["SMI", "USD/CHF"],
  },
  {
    id: "paris",
    city: "Paris",
    region: "Europe",
    lat: 48.8566,
    lon: 2.3522,
    exchanges: ["Euronext Paris"],
    currencies: ["EUR"],
    instruments: ["CAC 40"],
  },
  {
    id: "tokyo",
    city: "Tokyo",
    region: "Asia",
    lat: 35.6762,
    lon: 139.6503,
    exchanges: ["Tokyo Stock Exchange"],
    currencies: ["JPY"],
    instruments: ["Nikkei 225", "TOPIX", "USD/JPY"],
  },
  {
    id: "hong-kong",
    city: "Hong Kong",
    region: "Asia",
    lat: 22.3193,
    lon: 114.1694,
    exchanges: ["Hong Kong Exchanges"],
    currencies: ["HKD"],
    instruments: ["Hang Seng Index"],
  },
  {
    id: "singapore",
    city: "Singapore",
    region: "Asia",
    lat: 1.3521,
    lon: 103.8198,
    exchanges: ["Singapore Exchange"],
    currencies: ["SGD"],
    instruments: ["Straits Times Index", "regional financial markets"],
  },
  {
    id: "mumbai",
    city: "Mumbai",
    region: "Asia",
    lat: 19.076,
    lon: 72.8777,
    exchanges: ["NSE", "BSE"],
    currencies: ["INR"],
    instruments: ["NIFTY 50", "SENSEX"],
  },
  {
    id: "seoul",
    city: "Seoul",
    region: "Asia",
    lat: 37.5665,
    lon: 126.978,
    exchanges: ["Korea Exchange"],
    currencies: ["KRW"],
    instruments: ["KOSPI", "KOSDAQ"],
  },
  {
    id: "dubai",
    city: "Dubai",
    region: "Middle East",
    lat: 25.2048,
    lon: 55.2708,
    exchanges: ["Dubai Financial Market", "Nasdaq Dubai"],
    currencies: ["AED"],
    instruments: ["regional equities", "gold and currency markets"],
  },
  {
    id: "sydney",
    city: "Sydney",
    region: "Australia",
    lat: -33.8688,
    lon: 151.2093,
    exchanges: ["Australian Securities Exchange"],
    currencies: ["AUD"],
    instruments: ["S&P/ASX 200", "AUD/USD"],
  },
];

export type SessionDef = {
  id: string;
  city: string;
  centreId?: string;
  timeZone: string;
  /** local minutes from midnight, exchange regular hours */
  open: number;
  close: number;
  note: string;
};

/**
 * Regular weekday hours in each exchange's local zone. Public holidays are not
 * modelled: add an exception list here before claiming holiday accuracy.
 */
export const SESSIONS: SessionDef[] = [
  {
    id: "sydney",
    city: "Sydney",
    centreId: "sydney",
    timeZone: "Australia/Sydney",
    open: 10 * 60,
    close: 16 * 60,
    note: "ASX regular hours · 10:00–16:00 local",
  },
  {
    id: "tokyo",
    city: "Tokyo",
    centreId: "tokyo",
    timeZone: "Asia/Tokyo",
    open: 9 * 60,
    close: 15 * 60,
    note: "TSE regular hours · 09:00–15:00 local",
  },
  {
    id: "london",
    city: "London",
    centreId: "london",
    timeZone: "Europe/London",
    open: 8 * 60,
    close: 16 * 60 + 30,
    note: "LSE regular hours · 08:00–16:30 local",
  },
  {
    id: "new-york",
    city: "New York",
    centreId: "new-york",
    timeZone: "America/New_York",
    open: 9 * 60 + 30,
    close: 16 * 60,
    note: "NYSE / NASDAQ · 09:30–16:00 local",
  },
];

export type SessionState = "OPEN" | "CLOSED" | "PRE-MARKET";

export type SessionNow = {
  def: SessionDef;
  localTime: string;
  weekday: boolean;
  state: SessionState;
  minutesToChange: number;
  overlapping: boolean;
  abbreviation: string;
};

const WEEKDAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

type LocalParts = { day: number; minutes: number; label: string; abbr: string };

function localParts(date: Date, timeZone: string): LocalParts {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  });
  const parts = fmt.formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const h = Number(get("hour")) % 24;
  const m = Number(get("minute"));
  return {
    day: WEEKDAY[get("weekday")] ?? 1,
    minutes: h * 60 + m,
    label: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
    abbr: get("timeZoneName"),
  };
}

export function describeSessions(now: Date, defs: SessionDef[] = SESSIONS): SessionNow[] {
  const raw = defs.map((def) => {
    const p = localParts(now, def.timeZone);
    const weekday = p.day >= 1 && p.day <= 5;
    const open = def.open;
    const close = def.close;
    let state: SessionState = "CLOSED";
    let minutesToChange = 0;
    if (!weekday) {
      state = "CLOSED";
      minutesToChange = 24 * 60 - p.minutes + open;
    } else if (p.minutes >= open && p.minutes < close) {
      state = "OPEN";
      minutesToChange = close - p.minutes;
    } else if (p.minutes < open) {
      state = p.minutes >= open - 60 ? "PRE-MARKET" : "CLOSED";
      minutesToChange = open - p.minutes;
    } else {
      state = "CLOSED";
      minutesToChange = 24 * 60 - p.minutes + open;
    }
    return {
      def,
      localTime: p.label,
      weekday,
      state,
      minutesToChange,
      overlapping: false,
      abbreviation: p.abbr,
    } satisfies SessionNow;
  });

  const openCount = raw.filter((s) => s.state === "OPEN").length;
  return raw.map((s) => ({ ...s, overlapping: openCount > 1 && s.state === "OPEN" }));
}

export function formatRemaining(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m >= 60) return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
  return `${m}m`;
}

/* ------------------------------------------------------------------ */
/* Market data provider slot                                           */
/* ------------------------------------------------------------------ */

export type QuoteState = "live" | "delayed" | "historical" | "unavailable";

export type Quote = {
  label: string;
  value?: string;
  change?: number;
  state: QuoteState;
  source?: string;
  updated?: string;
};

export type MarketGroup = { id: string; title: string; symbols: string[] };

export const MARKET_GROUPS: MarketGroup[] = [
  { id: "indices", title: "Indices", symbols: ["S&P 500", "NASDAQ 100", "Dow Jones", "FTSE 100", "DAX", "Nikkei 225", "Hang Seng", "NIFTY 50", "SENSEX"] },
  { id: "crypto", title: "Crypto", symbols: ["BTC", "ETH"] },
  { id: "commodities", title: "Commodities", symbols: ["Gold", "Silver", "Crude oil"] },
  { id: "forex", title: "Forex", symbols: ["EUR/USD", "GBP/USD", "USD/JPY", "USD/INR"] },
];

/** The only provider that ships today. A real one can replace it. */
export const MARKET_PROVIDER = {
  id: "none",
  status: "DATA SOURCE NOT CONNECTED" as const,
  detail: "No market-data provider is configured for AKVERSE GLOBAL. Prices are intentionally blank.",
};

export type GlobalEvent = {
  title: string;
  region: string;
  scheduled: string;
  importance: "High" | "Medium" | "Low";
  source: string;
  updated: string;
  kind: "scheduled" | "published";
};

/** Empty until a real calendar provider is connected. */
export const EVENTS: GlobalEvent[] = [];

/* ------------------------------------------------------------------ */
/* Countries — geographic anchors for country-level intelligence       */
/* ------------------------------------------------------------------ */

export type Country = {
  id: string;
  name: string;
  flag: string;
  iso3: string;
  lat: number;
  lon: number;
  region: string;
  currency: string;
  exchanges: string[];
  institutions: string[];
  indices: string[];
  centralBank: { name: string; short: string; url: string };
  newsUrl: string;
  rateNote: string;
};

export const COUNTRIES: Country[] = [
  {
    id: "us", name: "United States", flag: "🇺🇸", iso3: "USA", lat: 39.8, lon: -98.6, region: "North America",
    currency: "USD", exchanges: ["NYSE", "NASDAQ", "CME"], institutions: ["Federal Reserve", "SEC", "U.S. Treasury"],
    indices: ["S&P 500", "NASDAQ 100", "Dow Jones"],
    centralBank: { name: "Federal Reserve", short: "FED", url: "https://www.federalreserve.gov/newsevents/pressreleases.htm" },
    newsUrl: "https://www.federalreserve.gov/newsevents.htm", rateNote: "FOMC decisions are published on federalreserve.gov.",
  },
  {
    id: "in", name: "India", flag: "🇮🇳", iso3: "IND", lat: 22.0, lon: 79.0, region: "Asia",
    currency: "INR", exchanges: ["NSE", "BSE"], institutions: ["Reserve Bank of India", "SEBI"],
    indices: ["NIFTY 50", "SENSEX"],
    centralBank: { name: "Reserve Bank of India", short: "RBI", url: "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx" },
    newsUrl: "https://www.rbi.org.in", rateNote: "RBI monetary policy statements are published by the RBI.",
  },
  {
    id: "gb", name: "United Kingdom", flag: "🇬🇧", iso3: "GBR", lat: 54.0, lon: -2.0, region: "Europe",
    currency: "GBP", exchanges: ["London Stock Exchange"], institutions: ["Bank of England", "FCA"],
    indices: ["FTSE 100", "FTSE 250"],
    centralBank: { name: "Bank of England", short: "BoE", url: "https://www.bankofengland.co.uk/news" },
    newsUrl: "https://www.bankofengland.co.uk/news", rateNote: "Bank Rate decisions are published by the Bank of England.",
  },
  {
    id: "jp", name: "Japan", flag: "🇯🇵", iso3: "JPN", lat: 36.2, lon: 138.2, region: "Asia",
    currency: "JPY", exchanges: ["Tokyo Stock Exchange"], institutions: ["Bank of Japan", "JFSA"],
    indices: ["Nikkei 225", "TOPIX"],
    centralBank: { name: "Bank of Japan", short: "BoJ", url: "https://www.boj.or.jp/en/" },
    newsUrl: "https://www.boj.or.jp/en/", rateNote: "Policy statements are published by the Bank of Japan.",
  },
  {
    id: "cn", name: "China", flag: "🇨🇳", iso3: "CHN", lat: 35.9, lon: 104.2, region: "Asia",
    currency: "CNY", exchanges: ["Shanghai Stock Exchange", "Shenzhen Stock Exchange"], institutions: ["People's Bank of China", "CSRC"],
    indices: ["SSE Composite", "CSI 300"],
    centralBank: { name: "People's Bank of China", short: "PBoC", url: "http://www.pbc.gov.cn/en/3688110/index.html" },
    newsUrl: "http://www.pbc.gov.cn/en/", rateNote: "PBoC announcements are published by the PBoC.",
  },
  {
    id: "de", name: "Germany", flag: "🇩🇪", iso3: "DEU", lat: 51.2, lon: 10.4, region: "Europe",
    currency: "EUR", exchanges: ["Xetra", "Eurex", "Frankfurt Stock Exchange"], institutions: ["Deutsche Bundesbank", "BaFin"],
    indices: ["DAX", "MDAX"],
    centralBank: { name: "European Central Bank", short: "ECB", url: "https://www.ecb.europa.eu/press/html/index.en.html" },
    newsUrl: "https://www.bundesbank.de/en/press", rateNote: "Euro-area policy rates are set by the ECB.",
  },
  {
    id: "fr", name: "France", flag: "🇫🇷", iso3: "FRA", lat: 46.2, lon: 2.2, region: "Europe",
    currency: "EUR", exchanges: ["Euronext Paris"], institutions: ["Banque de France", "AMF"],
    indices: ["CAC 40"],
    centralBank: { name: "European Central Bank", short: "ECB", url: "https://www.ecb.europa.eu/press/html/index.en.html" },
    newsUrl: "https://www.banque-france.fr/en", rateNote: "Euro-area policy rates are set by the ECB.",
  },
  {
    id: "sg", name: "Singapore", flag: "🇸🇬", iso3: "SGP", lat: 1.35, lon: 103.8, region: "Asia",
    currency: "SGD", exchanges: ["Singapore Exchange"], institutions: ["Monetary Authority of Singapore"],
    indices: ["Straits Times Index"],
    centralBank: { name: "Monetary Authority of Singapore", short: "MAS", url: "https://www.mas.gov.sg/news" },
    newsUrl: "https://www.mas.gov.sg/news", rateNote: "MAS uses an exchange-rate policy band, not a policy rate.",
  },
  {
    id: "ch", name: "Switzerland", flag: "🇨🇭", iso3: "CHE", lat: 46.8, lon: 8.2, region: "Europe",
    currency: "CHF", exchanges: ["SIX Swiss Exchange"], institutions: ["Swiss National Bank", "FINMA"],
    indices: ["SMI"],
    centralBank: { name: "Swiss National Bank", short: "SNB", url: "https://www.snb.ch/en/publications/communication" },
    newsUrl: "https://www.snb.ch/en", rateNote: "SNB policy assessments are published by the SNB.",
  },
  {
    id: "au", name: "Australia", flag: "🇦🇺", iso3: "AUS", lat: -25.3, lon: 133.8, region: "Australia",
    currency: "AUD", exchanges: ["Australian Securities Exchange"], institutions: ["Reserve Bank of Australia", "APRA"],
    indices: ["S&P/ASX 200"],
    centralBank: { name: "Reserve Bank of Australia", short: "RBA", url: "https://www.rba.gov.au/media-releases/" },
    newsUrl: "https://www.rba.gov.au/media-releases/", rateNote: "RBA cash-rate decisions are published by the RBA.",
  },
  {
    id: "ca", name: "Canada", flag: "🇨🇦", iso3: "CAN", lat: 56.1, lon: -106.3, region: "North America",
    currency: "CAD", exchanges: ["Toronto Stock Exchange", "TSX Venture"], institutions: ["Bank of Canada", "OSC"],
    indices: ["S&P/TSX Composite"],
    centralBank: { name: "Bank of Canada", short: "BoC", url: "https://www.bankofcanada.ca/press/" },
    newsUrl: "https://www.bankofcanada.ca/press/", rateNote: "Policy-rate announcements are published by the Bank of Canada.",
  },
  {
    id: "kr", name: "South Korea", flag: "🇰🇷", iso3: "KOR", lat: 36.5, lon: 127.9, region: "Asia",
    currency: "KRW", exchanges: ["Korea Exchange"], institutions: ["Bank of Korea", "FSC"],
    indices: ["KOSPI", "KOSDAQ"],
    centralBank: { name: "Bank of Korea", short: "BOK", url: "https://www.bok.or.kr/eng/main/main.do" },
    newsUrl: "https://www.bok.or.kr/eng", rateNote: "Base-rate decisions are published by the Bank of Korea.",
  },
  {
    id: "ae", name: "United Arab Emirates", flag: "🇦🇪", iso3: "ARE", lat: 24.0, lon: 54.0, region: "Middle East",
    currency: "AED", exchanges: ["Dubai Financial Market", "Nasdaq Dubai", "ADX"], institutions: ["Central Bank of the UAE", "DFSA"],
    indices: ["DFM General Index"],
    centralBank: { name: "Central Bank of the UAE", short: "CBUAE", url: "https://www.centralbank.ae/en/" },
    newsUrl: "https://www.centralbank.ae/en/", rateNote: "CBUAE announcements are published by the central bank.",
  },
  {
    id: "hk", name: "Hong Kong", flag: "🇭🇰", iso3: "HKG", lat: 22.3, lon: 114.2, region: "Asia",
    currency: "HKD", exchanges: ["Hong Kong Exchanges"], institutions: ["Hong Kong Monetary Authority", "SFC"],
    indices: ["Hang Seng Index"],
    centralBank: { name: "Hong Kong Monetary Authority", short: "HKMA", url: "https://www.hkma.gov.hk/eng/news-and-media/" },
    newsUrl: "https://www.hkma.gov.hk/eng/news-and-media/", rateNote: "HKMA follows the Fed's target range under the linked exchange rate system.",
  },
];

/* ------------------------------------------------------------------ */
/* Instrument catalogue with provider mapping                          */
/* ------------------------------------------------------------------ */

export type Instrument = {
  id: string;
  label: string;
  group: "indices" | "crypto" | "commodities" | "forex";
  provider: "none" | "fx" | "crypto";
};

export const INSTRUMENTS: Instrument[] = [
  { id: "spx", label: "S&P 500", group: "indices", provider: "none" },
  { id: "ndx", label: "NASDAQ 100", group: "indices", provider: "none" },
  { id: "dji", label: "Dow Jones", group: "indices", provider: "none" },
  { id: "ftse", label: "FTSE 100", group: "indices", provider: "none" },
  { id: "dax", label: "DAX", group: "indices", provider: "none" },
  { id: "nkx", label: "Nikkei 225", group: "indices", provider: "none" },
  { id: "hsi", label: "Hang Seng", group: "indices", provider: "none" },
  { id: "nifty", label: "NIFTY 50", group: "indices", provider: "none" },
  { id: "sensex", label: "SENSEX", group: "indices", provider: "none" },
  { id: "btc", label: "BTC", group: "crypto", provider: "crypto" },
  { id: "eth", label: "ETH", group: "crypto", provider: "crypto" },
  { id: "gold", label: "Gold", group: "commodities", provider: "none" },
  { id: "silver", label: "Silver", group: "commodities", provider: "none" },
  { id: "oil", label: "Crude oil", group: "commodities", provider: "none" },
  { id: "gas", label: "Natural gas", group: "commodities", provider: "none" },
  { id: "eurusd", label: "EUR/USD", group: "forex", provider: "fx" },
  { id: "gbpusd", label: "GBP/USD", group: "forex", provider: "fx" },
  { id: "usdjpy", label: "USD/JPY", group: "forex", provider: "fx" },
  { id: "usdinr", label: "USD/INR", group: "forex", provider: "fx" },
];

export type ModeId =
  | "markets"
  | "countries"
  | "heat"
  | "history"
  | "ipo"
  | "commodities"
  | "news"
  | "calendar"
  | "sessions"
  | "centres";

export const MODES: { id: ModeId; label: string; short: string }[] = [
  { id: "history", label: "HISTORICAL ECONOMY", short: "HISTORY" },
  { id: "ipo", label: "GLOBAL IPO TRACKER", short: "IPO" },
  { id: "markets", label: "GLOBAL MARKETS", short: "MARKETS" },
  { id: "commodities", label: "COMMODITIES", short: "COMMODITIES" },
  { id: "heat", label: "ECONOMIC ACTIVITY", short: "ECONOMY" },
  { id: "news", label: "FINANCIAL NEWS", short: "NEWS" },
  { id: "calendar", label: "ECONOMIC CALENDAR", short: "CALENDAR" },
  { id: "sessions", label: "TRADING SESSIONS", short: "SESSIONS" },
  { id: "centres", label: "FINANCIAL CENTRES", short: "CENTRES" },
  { id: "countries", label: "COUNTRIES", short: "COUNTRIES" },
];

/* ------------------------------------------------------------------ */
/* Commodities — instruments and physical market centres               */
/* ------------------------------------------------------------------ */

export type Commodity = {
  id: string;
  label: string;
  name: string;
  symbol: string;
  spot?: string;
  unit: string;
  quoteUnit: string;
  exchange: string;
  kind: "futures" | "spot";
  note: string;
};

export const COMMODITIES: Commodity[] = [
  {
    id: "gold", label: "GOLD", name: "Gold", symbol: "GC=F", spot: "XAU", unit: "USD / troy ounce",
    quoteUnit: "$/oz", exchange: "COMEX · GC futures", kind: "futures",
    note: "COMEX gold futures. Spot XAU is shown separately when the spot provider answers.",
  },
  {
    id: "silver", label: "SILVER", name: "Silver", symbol: "SI=F", spot: "XAG", unit: "USD / troy ounce",
    quoteUnit: "$/oz", exchange: "COMEX · SI futures", kind: "futures",
    note: "COMEX silver futures. Spot XAG is shown separately when the spot provider answers.",
  },
  {
    id: "wti", label: "WTI CRUDE", name: "WTI Crude Oil", symbol: "CL=F", unit: "USD / barrel",
    quoteUnit: "$/bbl", exchange: "NYMEX · CL futures", kind: "futures",
    note: "West Texas Intermediate futures, delivery point Cushing, Oklahoma.",
  },
  {
    id: "brent", label: "BRENT CRUDE", name: "Brent Crude Oil", symbol: "BZ=F", unit: "USD / barrel",
    quoteUnit: "$/bbl", exchange: "ICE · BZ futures", kind: "futures",
    note: "Brent futures. Not the same instrument as WTI and not the same delivery point.",
  },
  {
    id: "gas", label: "NATURAL GAS", name: "Natural Gas", symbol: "NG=F", unit: "USD / MMBtu",
    quoteUnit: "$/MMBtu", exchange: "NYMEX · NG futures", kind: "futures",
    note: "Henry Hub natural gas futures.",
  },
  {
    id: "copper", label: "COPPER", name: "Copper", symbol: "HG=F", unit: "USD / pound",
    quoteUnit: "$/lb", exchange: "COMEX · HG futures", kind: "futures",
    note: "COMEX copper futures, a US benchmark. LME copper is a separate contract.",
  },
  {
    id: "platinum", label: "PLATINUM", name: "Platinum", symbol: "PL=F", unit: "USD / troy ounce",
    quoteUnit: "$/oz", exchange: "NYMEX · PL futures", kind: "futures",
    note: "NYMEX platinum futures.",
  },
];

export type CommoditySite = {
  commodity: string;
  name: string;
  role: string;
  lat: number;
  lon: number;
};

export const COMMODITY_SITES: CommoditySite[] = [
  { commodity: "gold", name: "London", role: "LBMA spot trading and price benchmarks", lat: 51.5074, lon: -0.1278 },
  { commodity: "gold", name: "New York", role: "COMEX gold futures", lat: 40.7128, lon: -74.006 },
  { commodity: "gold", name: "Zurich", role: "Swiss refining and bullion vaults", lat: 47.3769, lon: 8.5417 },
  { commodity: "gold", name: "Shanghai", role: "Shanghai Gold Exchange", lat: 31.2304, lon: 121.4737 },
  { commodity: "gold", name: "Dubai", role: "Regional gold and currency trade", lat: 25.2048, lon: 55.2708 },
  { commodity: "silver", name: "London", role: "LBMA silver benchmarks", lat: 51.5074, lon: -0.1278 },
  { commodity: "silver", name: "Mexico City", role: "Largest silver producing country", lat: 19.4326, lon: -99.1332 },
  { commodity: "wti", name: "Cushing", role: "WTI delivery point, Oklahoma", lat: 35.9851, lon: -96.7675 },
  { commodity: "wti", name: "Houston", role: "US crude trading and refining", lat: 29.7604, lon: -95.3698 },
  { commodity: "brent", name: "London", role: "ICE Brent futures", lat: 51.5074, lon: -0.1278 },
  { commodity: "brent", name: "Rotterdam", role: "North Sea refining and storage hub", lat: 51.9244, lon: 4.4777 },
  { commodity: "gas", name: "Henry Hub", role: "US natural gas benchmark, Louisiana", lat: 29.95, lon: -92.28 },
  { commodity: "gas", name: "Doha", role: "LNG export centre", lat: 25.2854, lon: 51.531 },
  { commodity: "copper", name: "Santiago", role: "Chilean copper production", lat: -33.4489, lon: -70.6693 },
  { commodity: "copper", name: "Shanghai", role: "Shanghai Futures Exchange copper", lat: 31.2304, lon: 121.4737 },
  { commodity: "platinum", name: "Johannesburg", role: "South African platinum production", lat: -26.2041, lon: 28.0473 },
];

export const NEWS_CATEGORIES: { id: string; label: string }[] = [
  { id: "all", label: "ALL" },
  { id: "markets", label: "MARKETS" },
  { id: "crypto", label: "CRYPTO" },
  { id: "commodities", label: "COMMODITIES" },
  { id: "forex", label: "FOREX" },
  { id: "central-banks", label: "CENTRAL BANKS" },
];

/** Calendar currency -> country profile id. Unlisted currencies stay unlinked. */
export const CURRENCY_COUNTRY: Record<string, string> = {
  USD: "us", EUR: "de", GBP: "gb", JPY: "jp", CNY: "cn", INR: "in", AUD: "au",
  CAD: "ca", CHF: "ch", SGD: "sg", KRW: "kr", HKD: "hk", AED: "ae", NZD: "",
};

export const OFFICIAL_NEWSROOMS = [
  { name: "Federal Reserve", url: "https://www.federalreserve.gov/newsevents.htm" },
  { name: "European Central Bank", url: "https://www.ecb.europa.eu/press/html/index.en.html" },
  { name: "Bank of England", url: "https://www.bankofengland.co.uk/news" },
  { name: "Bank of Japan", url: "https://www.boj.or.jp/en/" },
  { name: "Reserve Bank of India", url: "https://www.rbi.org.in" },
  { name: "People's Bank of China", url: "http://www.pbc.gov.cn/en/" },
  { name: "Reserve Bank of Australia", url: "https://www.rba.gov.au/media-releases/" },
];
