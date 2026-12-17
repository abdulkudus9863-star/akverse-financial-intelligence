import "./hero.css";
import { HERO_MAP_COUNTRIES, HERO_MAP_H, HERO_MAP_W } from "./heroMap";
import { MarketChart } from "./chart";
import { getFeed, STATE_LABEL, type MarketSnapshot, type Timeframe } from "./market";
import {
  loadCalendar,
  loadGdpGrowth,
  loadIndices,
  loadNews,
  loadQuotes,
  type CalendarBundle,
  type IndexBundle,
  type NewsBundle,
  type QuoteBundle,
} from "./providers";

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

/* ------------------------------------------------------------------ */
/* Hero markup                                                         */
/* ------------------------------------------------------------------ */

const ICONS = {
  insights: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19V9M10 19V5M15 19v-7M20 19V8"/><path d="M3 21h18"/></svg>`,
  journal: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M12 3h5.5A2.5 2.5 0 0 1 20 5.5v16a2.5 2.5 0 0 0-2.5-2.5H12z"/></svg>`,
  lab: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/></svg>`,
  globe: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3.5 9h17M3.5 15h17"/></svg>`,
  studio: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4M6 11l3-3 2.5 2.5L15 7l3 3"/></svg>`,
};

const HUBS = [
  { id: "ny", label: "NY", lon: -74, lat: 40.7 },
  { id: "ldn", label: "LDN", lon: -0.1, lat: 51.5 },
  { id: "fra", label: "FRA", lon: 8.7, lat: 50.1 },
  { id: "dxb", label: "DXB", lon: 55.3, lat: 25.2 },
  { id: "bom", label: "BOM", lon: 72.9, lat: 19.1 },
  { id: "sin", label: "SIN", lon: 103.8, lat: 1.35 },
  { id: "sha", label: "SHA", lon: 121.5, lat: 31.2 },
  { id: "tyo", label: "TYO", lon: 139.7, lat: 35.7 },
  { id: "syd", label: "SYD", lon: 151.2, lat: -33.9 },
  { id: "sao", label: "SAO", lon: -46.6, lat: -23.5 },
  { id: "jnb", label: "JNB", lon: 28.0, lat: -26.2 },
] as const;

const LANES: [string, string, "export" | "import"][] = [
  ["sha", "ldn", "export"],
  ["sha", "ny", "export"],
  ["bom", "dxb", "export"],
  ["bom", "ldn", "import"],
  ["sin", "syd", "export"],
  ["tyo", "sha", "export"],
  ["fra", "ny", "import"],
  ["sao", "ldn", "export"],
  ["jnb", "bom", "export"],
  ["dxb", "sin", "export"],
  ["ldn", "ny", "import"],
  ["syd", "tyo", "export"],
];

const HIGHLIGHT = new Set([
  "USA", "CAN", "MEX", "BRA", "ARG", "GBR", "FRA", "DEU", "ESP", "ITA", "NLD", "CHE", "IND", "CHN", "JPN", "KOR",
  "SGP", "IDN", "AUS", "ZAF", "SAU", "ARE", "TUR", "NGA", "RUS",
]);

function project(lon: number, lat: number): [number, number] {
  return [((lon + 180) / 360) * HERO_MAP_W, ((84 - lat) / 142) * HERO_MAP_H];
}

function worldMapMarkup(): string {
  const hub = new Map<string, (typeof HUBS)[number]>(HUBS.map((h) => [h.id, h]));
  const paths = HERO_MAP_COUNTRIES.map(
    (c) => `<path d="${c.d}"${HIGHLIGHT.has(c.id) ? ' class="ak-map-hi"' : ""}/>`,
  ).join("");
  const lanes = LANES.map(([from, to, dir]) => {
    const a = hub.get(from);
    const b = hub.get(to);
    if (!a || !b) return "";
    const [x1, y1] = project(a.lon, a.lat);
    const [x2, y2] = project(b.lon, b.lat);
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2 - dist * 0.2;
    return `<path class="ak-lane ak-lane-${dir}" d="M${x1.toFixed(1)} ${y1.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}" marker-end="url(#ak-arrow-${dir === "export" ? "g" : "s"})"/>`;
  }).join("");
  const points = HUBS.map((h) => {
    const [x, y] = project(h.lon, h.lat);
    return `<g class="ak-hub"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2"/><circle class="ak-hub-pulse" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"/><text x="${(x + 8).toFixed(1)}" y="${(y - 6).toFixed(1)}">${h.label}</text></g>`;
  }).join("");
  return `<svg class="ak-worldmap" viewBox="0 0 ${HERO_MAP_W} ${HERO_MAP_H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Illustrative world map showing country divisions, financial hubs and international trade lanes.">
    <defs>
      <radialGradient id="ak-ocean" cx="50%" cy="42%" r="72%"><stop offset="0%" stop-color="#10201e"/><stop offset="100%" stop-color="#050909"/></radialGradient>
      <pattern id="ak-grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="rgba(191,197,202,0.055)" stroke-width="0.7"/></pattern>
      <marker id="ak-arrow-g" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#00e676"/></marker>
      <marker id="ak-arrow-s" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#bfc5ca"/></marker>
    </defs>
    <rect width="${HERO_MAP_W}" height="${HERO_MAP_H}" fill="url(#ak-ocean)"/>
    <rect width="${HERO_MAP_W}" height="${HERO_MAP_H}" fill="url(#ak-grid)"/>
    <g class="ak-map-countries">${paths}</g>
    <g class="ak-map-lanes">${lanes}</g>
    <g class="ak-map-hubs">${points}</g>
  </svg>`;
}

function watchRow(label: string, key: string): string {
  return `<div class="ak-wrow" data-wrow="${key}"><span class="ak-wsym">${label}</span><span class="ak-wprice">—</span><span class="ak-wchg flat">…</span></div>`;
}

function tickerSet(hidden = false): string {
  const items: [string, string][] = [
    ["spx", "S&amp;P 500"],
    ["ndx", "NASDAQ"],
    ["dji", "DOW JONES"],
    ["eurusd", "EUR/USD"],
    ["gbpusd", "GBP/USD"],
    ["btc", "BTC/USD"],
  ];
  return `<div class="ak-ticker-set"${hidden ? ' aria-hidden="true"' : ""}>${items
    .map(
      ([key, label]) =>
        `<div class="ak-tick" data-tick="${key}"><span class="ak-tick-name">${label}</span><span class="ak-tick-val">—</span><span class="ak-tick-chg flat">…</span></div>`,
    )
    .join("")}</div>`;
}

export function heroSectionMarkup(): string {
  return `
  <section class="section ak-hero" id="home" data-idx="0" aria-labelledby="home-title">
    <div class="ak-hero-main">
      <div class="ak-hero-art" aria-hidden="true">
        <picture class="ak-art-desktop">
          <source media="(max-width: 1023px)" srcset="/hero/room-monitors-960.webp" />
          <img src="/hero/room-monitors.webp" alt="" width="1392" height="752" decoding="async" fetchpriority="high" />
        </picture>
        <picture class="ak-art-mobile">
          <img src="/hero/room-base.webp" alt="" width="1200" height="648" decoding="async" />
        </picture>
        <div class="ak-wallsign ak-wallsign--desktop">
          <img src="/hero/akverse-logo.png" alt="" />
          <div><b>AKVERSE</b><span>TRADING</span></div>
        </div>
        <div class="ak-wallsign ak-wallsign--mobile">
          <img src="/hero/akverse-logo.png" alt="" />
          <div><b>AKVERSE</b><span>TRADING</span></div>
        </div>
        <div class="ak-deskmat"><span>AKVERSE</span> TRADING</div>
        <div class="ak-mug">
          <span class="ak-mug-handle"></span>
          <span class="ak-mug-body"><img src="/hero/akverse-logo.png" alt="" /><b>AKVERSE</b></span>
        </div>
        <div class="ak-chairbrand ak-chairbrand--desktop">
          <img src="/hero/akverse-logo.png" alt="" />
          <span>AKVERSE</span>
        </div>
        <div class="ak-chairbrand ak-chairbrand--mobile">
          <img src="/hero/akverse-logo.png" alt="" />
          <span>AKVERSE</span>
        </div>
      </div>

      <div class="ak-hero-content">
        <div class="ak-eyebrow" style="--i:0"><span>LEARN</span><i>•</i><span>ANALYSE</span><i>•</i><span>TRADE</span><i>•</i><span>GROW</span></div>
        <h1 class="ak-hero-title" id="home-title" style="--i:1">
          <span class="ak-h1-line ak-h1-silver">AKVERSE</span>
          <span class="ak-h1-line ak-h1-green">TRADING</span>
        </h1>
        <p class="ak-tagline" style="--i:2">Beyond the Charts. <em>Building the Edge.</em></p>
        <p class="ak-desc" style="--i:3">A complete trading ecosystem for learners, analysts and disciplined traders.</p>

        <nav class="ak-shortcuts" aria-label="Ecosystem shortcuts" style="--i:4">
          <a href="#market">${ICONS.insights}<span>Market <br />Insights</span></a>
          <a href="#journal">${ICONS.journal}<span>Research <br />Journal</span></a>
          <a href="#strategy">${ICONS.lab}<span>Trading <br />Lab</span></a>
          <a href="#global">${ICONS.globe}<span>Global <br />Markets</span></a>
        </nav>

        <div class="ak-ctas" style="--i:5">
          <a class="ak-btn ak-btn-primary" href="#journey">Explore Portfolio <span aria-hidden="true">→</span></a>
          <a class="ak-btn ak-btn-secondary" href="#market">${ICONS.studio}<span>Launch Market Studio</span></a>
        </div>
      </div>

      <div class="ak-workstation">
        <!-- MONITOR 1 -->
        <div class="ak-mon ak-mon-left" role="group" aria-label="Left monitor: charting and technical analysis">
          <div class="ak-mon-label">LEFT MONITOR · CHARTING AND TECHNICAL ANALYSIS</div>
          <div class="ak-screen ak-screen-chart">
            <div class="ak-chart-top">
              <span class="ak-tv-mark">AK <b>CHART</b></span>
              <span class="ak-sym">BTCUSDT</span>
              <span class="ak-tf-label">· 1H</span>
              <span class="ak-chart-state" data-chart-state>CONNECTING</span>
            </div>
            <div class="ak-chart-tools">
              <div class="ak-tf-btns" role="group" aria-label="Chart timeframe">
                <button type="button" data-hero-tf="15m" aria-pressed="false">15m</button>
                <button type="button" data-hero-tf="1h" aria-pressed="true">1H</button>
                <button type="button" data-hero-tf="4h" aria-pressed="false">4H</button>
                <button type="button" data-hero-tf="1d" aria-pressed="false">1D</button>
              </div>
              <span class="ak-chart-indi">Indicators · EMA</span>
            </div>
            <div class="ak-chart-body">
              <div class="ak-chart-host" data-chart-host></div>
              <div class="ak-axis ak-axis-price" aria-hidden="true"><span data-axis-high>—</span><span data-axis-mid>—</span><span data-axis-low>—</span></div>
              <div class="ak-axis ak-axis-time" aria-hidden="true"><span data-axis-t0>—</span><span data-axis-t1>—</span><span data-axis-t2>—</span></div>
              <div class="ak-anno ak-anno-ema20">EMA 20</div>
              <div class="ak-anno ak-anno-ema50">EMA 50</div>
              <div class="ak-anno ak-anno-res">Resistance</div>
              <div class="ak-anno ak-anno-sup">Support</div>
              <div class="ak-anno ak-anno-vol">Volume</div>
            </div>
            <div class="ak-chart-foot"><span data-chart-src>WAITING FOR A REAL FEED</span><span>ILLUSTRATIVE LEVELS</span></div>
          </div>
        </div>

        <!-- MONITOR 2 -->
        <div class="ak-mon ak-mon-centre" role="group" aria-label="Centre monitor: AKVERSE GLOBAL world economy, trade and tariffs">
          <div class="ak-mon-label">CENTRE MONITOR · GLOBAL ECONOMIC INTELLIGENCE</div>
          <div class="ak-screen ak-screen-global">
            <div class="ak-g-head">
              <div class="ak-g-brand"><span class="ak-g-dot"></span><b>AKVERSE GLOBAL</b><i>WORLD ECONOMIC INTELLIGENCE</i></div>
              <span class="ak-g-chip">ILLUSTRATIVE MAP</span>
            </div>
            <div class="ak-g-body">
              <div class="ak-g-mapwrap">
                ${worldMapMarkup()}
                <div class="ak-g-legend">
                  <span><i class="exp"></i>EXPORT FLOW</span><span><i class="imp"></i>IMPORT FLOW</span><span><i class="hub"></i>FINANCIAL HUB</span>
                </div>
              </div>
              <aside class="ak-g-panel" aria-label="Selected country panel">
                <div class="ak-g-country"><span>SELECTED COUNTRY</span><b>INDIA</b><i>South Asia · Asia-Pacific trade lane</i></div>
                <div class="ak-g-metrics">
                  <div><span>IMPORTS</span><b data-ind="imports">…</b></div>
                  <div><span>EXPORTS</span><b data-ind="exports">…</b></div>
                  <div><span>TRADE BALANCE</span><b data-ind="balance">…</b></div>
                  <div><span>TARIFF · MFN AVG</span><b data-ind="tariff">…</b></div>
                  <div><span>GDP GROWTH</span><b data-ind="gdp">…</b></div>
                </div>
                <div class="ak-g-status" data-ind-status>LOADING VERIFIED DATA…</div>
              </aside>
            </div>
            <div class="ak-g-strip"><span>TRADE HUBS</span> NEW YORK · LONDON · FRANKFURT · DUBAI · MUMBAI · SINGAPORE · SHANGHAI · TOKYO · SYDNEY</div>
          </div>
        </div>

        <!-- MONITOR 3 -->
        <div class="ak-mon ak-mon-right" role="group" aria-label="Right monitor: market watchlist, financial news and economic calendar">
          <div class="ak-mon-label">RIGHT MONITOR · FINANCIAL MARKETS AND NEWS</div>
          <div class="ak-screen ak-screen-market">
            <div class="ak-mi-head"><b>MARKET INTELLIGENCE</b><span class="ak-mi-state" data-mi-state>CONNECTING</span></div>
            <div class="ak-mi-body">
              <section class="ak-watch" aria-label="Market watchlist">
                <h4>MARKET WATCHLIST</h4>
                <div class="ak-watchlist">
                  ${watchRow("BTC/USD", "btc")}${watchRow("ETH/USD", "eth")}${watchRow("XAU/USD", "xau")}${watchRow("EUR/USD", "eurusd")}${watchRow("GBP/USD", "gbpusd")}${watchRow("NASDAQ", "ndx")}${watchRow("S&amp;P 500", "spx")}
                </div>
                <div class="ak-watch-note">QUOTES DELAYED OR DAILY · NO DEMO VALUES</div>
              </section>
              <section class="ak-news" aria-label="Financial news">
                <h4>FINANCIAL NEWS</h4>
                <div class="ak-news-list" data-mi-news><p class="ak-empty">LOADING HEADLINES…</p></div>
              </section>
              <section class="ak-cal" aria-label="Economic calendar">
                <h4>ECONOMIC CALENDAR</h4>
                <div class="ak-cal-list" data-mi-cal><p class="ak-empty">LOADING EVENTS…</p></div>
              </section>
            </div>
            <div class="ak-mi-foot" data-mi-foot>CONNECTING TO PUBLIC MARKET SOURCES…</div>
          </div>
        </div>
      </div>
    </div>

    <div class="ak-ticker" aria-label="Financial market ticker">
      <div class="ak-ticker-viewport">
        <div class="ak-ticker-track" data-ticker>
          ${tickerSet(false)}
          ${tickerSet(true)}
        </div>
      </div>
    </div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* Hero mounting                                                       */
/* ------------------------------------------------------------------ */

function fmtQuote(n: number, digits = 2): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function fmtPct(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
}

function fmtUsdCompact(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  if (abs >= 1e12) return `${v < 0 ? "-" : ""}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${v < 0 ? "-" : ""}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${v < 0 ? "-" : ""}$${(abs / 1e6).toFixed(2)}M`;
  return `${v < 0 ? "-" : ""}$${abs.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function shortRel(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "time n/a";
  const diff = Date.now() - t;
  if (diff < 90_000) return "just now";
  if (diff < 3_600_000) return `${Math.max(1, Math.round(diff / 60_000))}m ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)}h ago`;
  return `${Math.round(diff / 86_400_000)}d ago`;
}

function eventTime(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "time n/a";
  try {
    return new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(t));
  } catch {
    return "time n/a";
  }
}

function tone(n: number | null | undefined): "up" | "down" | "flat" {
  if (n === null || n === undefined || !Number.isFinite(n) || n === 0) return "flat";
  return n > 0 ? "up" : "down";
}

type Row = { price: string; chg: string; tone: "up" | "down" | "flat" };

export function mountHero(root: ParentNode): void {
  const section = root.querySelector<HTMLElement>("#home");
  if (!section) return;
  const $ = <T extends Element>(sel: string) => section.querySelector<T>(sel);
  const $$ = <T extends Element>(sel: string) => Array.from(section.querySelectorAll<T>(sel));

  /* ---------------- left monitor: chart ---------------- */
  const chartHost = $<HTMLElement>("[data-chart-host]");
  const chart = chartHost ? new MarketChart(chartHost, { mini: true, hideStamp: true }) : null;
  const chartState = $<HTMLElement>("[data-chart-state]");
  const chartSrc = $<HTMLElement>("[data-chart-src]");
  const btcFeed = getFeed("BTCUSDT");
  const xauFeed = getFeed("XAUUSD");

  let btcSnap: MarketSnapshot | null = null;
  let xauSnap: MarketSnapshot | null = null;
  let indices: IndexBundle | null = null;
  let quotes: QuoteBundle | null = null;

  const axisNodes = {
    high: $<HTMLElement>("[data-axis-high]"),
    mid: $<HTMLElement>("[data-axis-mid]"),
    low: $<HTMLElement>("[data-axis-low]"),
    t0: $<HTMLElement>("[data-axis-t0]"),
    t1: $<HTMLElement>("[data-axis-t1]"),
    t2: $<HTMLElement>("[data-axis-t2]"),
  };
  const paintAxis = (snap: MarketSnapshot) => {
    const candles = snap.candles;
    if (!axisNodes.high || !axisNodes.mid || !axisNodes.low || !candles.length) return;
    const vis = candles.slice(-70);
    let hi = -Infinity;
    let lo = Infinity;
    for (const c of vis) {
      hi = Math.max(hi, c.h);
      lo = Math.min(lo, c.l);
    }
    axisNodes.high.textContent = fmtQuote(hi, snap.symbol === "XAUUSD" ? 1 : 0);
    axisNodes.mid.textContent = fmtQuote((hi + lo) / 2, snap.symbol === "XAUUSD" ? 1 : 0);
    axisNodes.low.textContent = fmtQuote(lo, snap.symbol === "XAUUSD" ? 1 : 0);
    const fmtT = (t: number) => {
      try {
        return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(t));
      } catch {
        return "—";
      }
    };
    const at = (frac: number) => vis[Math.min(vis.length - 1, Math.max(0, Math.round((vis.length - 1) * frac)))];
    if (axisNodes.t0) axisNodes.t0.textContent = fmtT(at(0.05).t);
    if (axisNodes.t1) axisNodes.t1.textContent = fmtT(at(0.5).t);
    if (axisNodes.t2) axisNodes.t2.textContent = fmtT(at(0.95).t);
  };

  const onBtc = (snap: MarketSnapshot) => {
    btcSnap = snap;
    chart?.setSnapshot(snap);
    paintAxis(snap);
    if (chartState) {
      chartState.textContent = snap.state === "simulated" ? "DEMO · NOT LIVE" : STATE_LABEL[snap.state];
      chartState.dataset.state = snap.state;
    }
    if (chartSrc) {
      chartSrc.textContent =
        snap.state === "simulated"
          ? "NO REAL FEED · ILLUSTRATIVE DEMO CANDLES"
          : `${snap.symbol} · ${snap.timeframe.toUpperCase()} · SOURCE: ${snap.source}`;
    }
    renderWatch();
    renderTicker();
  };
  btcFeed.on(onBtc);
  xauFeed.on((snap) => {
    xauSnap = snap;
    renderWatch();
  });

  $$<HTMLButtonElement>("[data-hero-tf]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tf = btn.dataset.heroTf as Timeframe | undefined;
      if (!tf) return;
      $$<HTMLButtonElement>("[data-hero-tf]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      btcFeed.setTimeframe(tf);
    });
  });

  /* ---------------- watchlist + ticker ---------------- */
  function feedRow(snap: MarketSnapshot | null, digits: number): Row {
    if (!snap || !snap.updated || snap.state === "simulated" || snap.state === "disconnected") {
      return { price: "—", chg: snap?.state === "simulated" ? "DEMO OFF" : "UNAVAILABLE", tone: "flat" };
    }
    const chg = fmtPct(snap.changePct);
    return { price: fmtQuote(snap.price, digits), chg: chg || (snap.state === "live" ? "LIVE" : "HISTORICAL"), tone: tone(snap.changePct) };
  }

  function quoteRow(q: QuoteBundle | null, id: string): Row {
    const row = q?.fx.find((x) => x.id === id);
    if (!row || row.status === "unavailable" || row.value === "—") return { price: "—", chg: "UNAVAILABLE", tone: "flat" };
    return { price: row.value, chg: "DAILY", tone: "flat" };
  }

  function cryptoRow(q: QuoteBundle | null, id: string): Row {
    const row = q?.crypto.find((x) => x.id === id);
    if (!row || row.status === "unavailable" || row.value === "—") return { price: "—", chg: "UNAVAILABLE", tone: "flat" };
    return { price: row.value, chg: fmtPct(row.change) || "DELAYED", tone: tone(row.change) };
  }

  function indexRow(id: string): Row {
    const q = indices?.quotes.find((x) => x.id === id);
    if (!q || q.status === "unavailable" || q.value === null) return { price: "—", chg: "UNAVAILABLE", tone: "flat" };
    return { price: fmtQuote(q.value, 2), chg: fmtPct(q.changePct) || "DELAYED", tone: tone(q.changePct) };
  }

  function rows(): Record<string, Row> {
    return {
      btc: cryptoRow(quotes, "btc"),
      eth: cryptoRow(quotes, "eth"),
      xau: feedRow(xauSnap, 2),
      eurusd: quoteRow(quotes, "eurusd"),
      gbpusd: quoteRow(quotes, "gbpusd"),
      ndx: indexRow("ndx"),
      spx: indexRow("spx"),
      dji: indexRow("dji"),
    };
  }

  function renderWatch(): void {
    const map = rows();
    $$<HTMLElement>("[data-wrow]").forEach((row) => {
      const data = map[row.dataset.wrow ?? ""];
      if (!data) return;
      const p = row.querySelector<HTMLElement>(".ak-wprice");
      const c = row.querySelector<HTMLElement>(".ak-wchg");
      if (p) p.textContent = data.price;
      if (c) {
        c.textContent = data.chg;
        c.className = `ak-wchg ${data.tone}`;
      }
    });
  }

  function renderTicker(): void {
    const map = rows();
    $$<HTMLElement>("[data-tick]").forEach((item) => {
      const data = map[item.dataset.tick ?? ""];
      if (!data) return;
      const v = item.querySelector<HTMLElement>(".ak-tick-val");
      const c = item.querySelector<HTMLElement>(".ak-tick-chg");
      if (v) v.textContent = data.price;
      if (c) {
        c.textContent = data.chg;
        c.className = `ak-tick-chg ${data.tone}`;
      }
    });
  }

  renderWatch();
  renderTicker();

  /* ---------------- live public providers ---------------- */
  const miState = $<HTMLElement>("[data-mi-state]");
  const miFoot = $<HTMLElement>("[data-mi-foot]");
  const miNews = $<HTMLElement>("[data-mi-news]");
  const miCal = $<HTMLElement>("[data-mi-cal]");
  let newsOk = false;
  let calOk = false;
  let quotesSettled = false;

  function paintMiState(): void {
    const anyLive = Boolean(
      (btcSnap && btcSnap.updated && btcSnap.state !== "simulated") ||
        indices?.status === "connected" ||
        quotes?.fxStatus === "connected" ||
        quotes?.cryptoStatus === "connected" ||
        newsOk ||
        calOk,
    );
    if (miState) {
      miState.textContent = anyLive ? "DATA CONNECTED" : quotesSettled ? "DATA UNAVAILABLE" : "CONNECTING";
      miState.className = `ak-mi-state ${anyLive ? "ok" : quotesSettled ? "off" : ""}`;
    }
    if (miFoot) {
      const bits: string[] = [];
      bits.push(indices?.status === "connected" ? "INDICES VIA YAHOO (DELAYED)" : "INDICES UNAVAILABLE");
      bits.push(quotes?.fxStatus === "connected" ? "FX DAILY FIX" : "FX UNAVAILABLE");
      bits.push(quotes?.cryptoStatus === "connected" ? "CRYPTO VIA COINGECKO (DELAYED)" : "CRYPTO UNAVAILABLE");
      bits.push(newsOk ? "NEWS RSS" : "NEWS UNAVAILABLE");
      bits.push(calOk ? "CALENDAR FEED" : "CALENDAR UNAVAILABLE");
      miFoot.textContent = bits.join(" · ");
    }
  }

  void (async () => {
    try {
      indices = await loadIndices();
    } catch {
      indices = null;
    }
    renderWatch();
    renderTicker();
    paintMiState();
  })();

  void (async () => {
    try {
      quotes = await loadQuotes();
    } catch {
      quotes = null;
    }
    quotesSettled = true;
    renderWatch();
    renderTicker();
    paintMiState();
  })();

  const paintNews = (bundle: NewsBundle | null, failed = false) => {
    if (!miNews) return;
    if (!bundle || bundle.status !== "connected" || !bundle.items.length) {
      miNews.innerHTML = `<p class="ak-empty">${failed ? "NEWS FEED UNAVAILABLE." : "NO HEADLINES RETURNED."}<br />No headlines are invented.</p>`;
      return;
    }
    miNews.innerHTML = bundle.items
      .slice(0, 3)
      .map(
        (n) => `<a class="ak-news-item" href="${esc(n.link)}" target="_blank" rel="noopener noreferrer"><span class="ak-news-cat">${esc(n.category.replace("-", " ").toUpperCase())}</span><b>${esc(n.title)}</b><span class="ak-news-meta">${esc(n.publisher)} · ${esc(shortRel(n.published))}</span></a>`,
      )
      .join("");
  };

  void (async () => {
    try {
      const bundle = await loadNews();
      newsOk = bundle.status === "connected" && bundle.items.length > 0;
      paintNews(bundle);
    } catch {
      newsOk = false;
      paintNews(null, true);
    }
    paintMiState();
  })();

  const paintCalendar = (bundle: CalendarBundle | null, failed = false) => {
    if (!miCal) return;
    if (!bundle || bundle.status !== "connected" || !bundle.events.length) {
      miCal.innerHTML = `<p class="ak-empty">${failed ? "CALENDAR FEED UNAVAILABLE." : "NO EVENTS RETURNED."}<br />No schedule is invented.</p>`;
      return;
    }
    const upcoming = [...bundle.events]
      .filter((e) => Number.isFinite(Date.parse(e.date)))
      .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
      .slice(0, 3);
    if (!upcoming.length) {
      miCal.innerHTML = `<p class="ak-empty">NO DATED EVENTS RETURNED.<br />No schedule is invented.</p>`;
      return;
    }
    miCal.innerHTML = upcoming
      .map((e) => {
        const imp = e.impact.toLowerCase();
        return `<div class="ak-cal-item"><i class="ak-cal-imp ${esc(imp)}" title="${esc(e.impact)} importance"></i><div><b>${esc(e.title)}</b><span>${esc(e.currency || "—")} · ${esc(eventTime(e.date))}</span></div></div>`;
      })
      .join("");
  };

  void (async () => {
    try {
      const bundle = await loadCalendar();
      calOk = bundle.status === "connected" && bundle.events.length > 0;
      paintCalendar(bundle);
    } catch {
      calOk = false;
      paintCalendar(null, true);
    }
    paintMiState();
  })();

  /* ---------------- centre monitor: verified India panel ---------------- */
  const setInd = (key: string, value: string) => {
    const el = section.querySelector<HTMLElement>(`[data-ind="${key}"]`);
    if (el) el.textContent = value;
  };
  const indStatus = $<HTMLElement>("[data-ind-status]");
  void (async () => {
    let got = false;
    try {
      const res = await fetch("/api/tariff?view=country&iso=IND&year=2021", { headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as {
        trade?: { exports?: { value?: number | null }; imports?: { value?: number | null }; balance?: number | null } | null;
        tariff?: { value?: number; observedYear?: number } | null;
      };
      if (j.trade) {
        setInd("imports", fmtUsdCompact(j.trade.imports?.value));
        setInd("exports", fmtUsdCompact(j.trade.exports?.value));
        const bal = j.trade.balance;
        setInd("balance", bal === null || bal === undefined ? "—" : `${bal < 0 ? "−" : "+"}${fmtUsdCompact(Math.abs(bal))}`);
        got = true;
      }
      if (j.tariff && typeof j.tariff.value === "number") {
        setInd("tariff", `${j.tariff.value.toFixed(1)}% (${j.tariff.observedYear ?? 2021})`);
        got = true;
      }
    } catch {
      /* stay honest below */
    }
    try {
      const gdp = await loadGdpGrowth("IND");
      setInd("gdp", gdp === null || gdp === undefined ? "—" : `${gdp.toFixed(1)}%`);
    } catch {
      setInd("gdp", "—");
    }
    if (indStatus) {
      indStatus.textContent = got
        ? "VERIFIED · UN COMTRADE / WORLD BANK · INDIA 2021"
        : "VERIFIED DATA UNAVAILABLE";
    }
    if (!got) {
      ["imports", "exports", "balance", "tariff"].forEach((k) => setInd(k, "—"));
    }
  })();

  /* ---------------- hero view state, header, parallax ---------------- */
  const topbar = document.getElementById("topbar");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const desktop = window.matchMedia("(min-width: 1024px)");
  let raf = 0;
  const paintScroll = () => {
    raf = 0;
    const top = window.scrollY || window.pageYOffset || 0;
    const rect = section.getBoundingClientRect();
    const heroMostlyVisible = rect.bottom > window.innerHeight * 0.45;
    document.body.classList.toggle("is-hero-view", heroMostlyVisible);
    topbar?.classList.toggle("is-scrolled", top > 24);
    if (desktop.matches && !reduceMotion.matches) {
      const p = Math.max(-18, Math.min(0, -top * 0.035));
      section.style.setProperty("--hero-parallax", `${p.toFixed(2)}px`);
    } else {
      section.style.setProperty("--hero-parallax", "0px");
    }
  };
  const onScroll = () => {
    if (raf) return;
    raf = requestAnimationFrame(paintScroll);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  paintScroll();

  /* Pause the old fixed WebGL studio while the opaque hero covers it. */
  const io = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      if (!entry) return;
      document.body.classList.toggle("is-hero-view", entry.intersectionRatio > 0.45);
    },
    { threshold: [0, 0.45, 0.6, 1] },
  );
  io.observe(section);

  void chart;
}
