/**
 * Independent synchronization jobs. Each job is a small unit that can run alone
 * on its own schedule, with its own state, lock and concurrency group.
 */
export const JOBS = {
  "ipo-calendar": {
    module: "ipo",
    kind: "db-sync",
    stage: "calendar",
    title: "Global IPO calendar (Nasdaq, stored in D1)",
    sources: ["Nasdaq IPO calendar"],
  },
  "ipo-india": {
    module: "ipo",
    kind: "db-sync",
    stage: "india",
    title: "India open and forthcoming IPO issues (NSE, stored in D1)",
    sources: ["NSE India"],
  },
  "ipo-news": {
    module: "ipo",
    kind: "db-sync",
    stage: "news",
    title: "IPO headlines (official feeds first, media feeds second, stored in D1)",
    sources: ["SEC", "Nasdaq", "Google News", "Bing News", "WSJ", "BBC", "Investing.com"],
  },
  "economic-calendar": {
    module: "economic",
    kind: "cache-warm",
    path: "/api/calendar",
    title: "Global Economic Intelligence calendar (edge cache)",
    sources: ["TradingView economic calendar", "ForexFactory feed"],
  },
  markets: {
    module: "markets",
    kind: "cache-warm",
    path: "/api/market?symbols=^GSPC,^IXIC,^DJI,^FTSE,^GDAXI,^N225,^HSI,^NSEI,EURUSD=X,GBPUSD=X,JPY=X,INR=X",
    title: "Global markets snapshot (edge cache)",
    sources: ["Yahoo Finance chart API"],
  },
  news: {
    module: "news",
    kind: "cache-warm",
    path: "/api/news",
    title: "Global financial news (edge cache)",
    sources: ["BBC", "WSJ", "Cointelegraph", "OilPrice", "Investing.com", "central banks"],
  },
};

export const JOB_NAMES = Object.keys(JOBS);
