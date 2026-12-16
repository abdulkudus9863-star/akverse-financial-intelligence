/**
 * Market data engine.
 *
 * Ground rules:
 *  - A price is only shown as LIVE when it came from a genuine current feed.
 *  - Real candles loaded without a live stream are HISTORICAL.
 *  - Generated demo candles are SIMULATED and labelled as such everywhere.
 *  - Gold spot comes from a separate gold source, never from a crypto feed.
 */

export type SymbolId = "BTCUSDT" | "ETHUSDT" | "XAUUSD";
export type Timeframe = "15m" | "1h" | "4h" | "1d";
export type MarketState = "live" | "historical" | "simulated" | "disconnected";

export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface MarketSnapshot {
  symbol: SymbolId;
  timeframe: Timeframe;
  candles: Candle[];
  price: number;
  changePct: number;
  state: MarketState;
  source: string;
  updated: number;
  error?: string;
}

type Listener = (snap: MarketSnapshot) => void;

const TF_MS: Record<Timeframe, number> = {
  "15m": 900_000,
  "1h": 3_600_000,
  "4h": 14_400_000,
  "1d": 86_400_000,
};
const BINANCE_TF: Record<Timeframe, string> = { "15m": "15m", "1h": "1h", "4h": "4h", "1d": "1d" };
const OKX_TF: Record<Timeframe, string> = { "15m": "15m", "1h": "1H", "4h": "4H", "1d": "1D" };
const COINBASE_TF: Record<Timeframe, number> = { "15m": 900, "1h": 3600, "4h": 3600, "1d": 86400 };

const SYMBOL_LABEL: Record<SymbolId, string> = {
  BTCUSDT: "BTCUSDT",
  ETHUSDT: "ETHUSDT",
  XAUUSD: "XAUUSD",
};

export const SYMBOL_LABELS = SYMBOL_LABEL;

function num(v: unknown): number {
  const n = typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : NaN;
}

function validCandle(c: Candle): boolean {
  return (
    Number.isFinite(c.t) &&
    c.t > 0 &&
    Number.isFinite(c.o) &&
    Number.isFinite(c.h) &&
    Number.isFinite(c.l) &&
    Number.isFinite(c.c) &&
    c.o > 0 &&
    c.h > 0 &&
    c.l > 0 &&
    c.c > 0 &&
    Number.isFinite(c.v) &&
    c.h >= Math.max(c.o, c.c) &&
    c.l <= Math.min(c.o, c.c) &&
    c.h >= c.l
  );
}

function sanitize(list: Candle[]): Candle[] {
  const seen = new Set<number>();
  const clean = list
    .filter(validCandle)
    .filter((c) => {
      if (seen.has(c.t)) return false;
      seen.add(c.t);
      return true;
    })
    .sort((a, b) => a.t - b.t);
  return clean;
}

/** Deterministic demo series. Never presented as real market data. */
function generateSeries(base: number, count: number, stepMs: number, seed: number): Candle[] {
  let s = seed;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  const out: Candle[] = [];
  let price = base;
  const now = Date.now();
  const start = now - count * stepMs;
  for (let i = 0; i < count; i++) {
    const o = price;
    const drift = (rnd() - 0.48) * base * 0.004;
    const c = Math.max(base * 0.4, o + drift);
    const wick = base * (0.0008 + rnd() * 0.002);
    out.push({
      t: start + i * stepMs,
      o,
      h: Math.max(o, c) + wick * rnd(),
      l: Math.min(o, c) - wick * rnd(),
      c,
      v: 20 + rnd() * 180,
    });
    price = c;
  }
  return sanitize(out);
}

interface Provider {
  name: string;
  candles: (symbol: SymbolId, tf: Timeframe) => Promise<Candle[]>;
}

const withTimeout = async (url: string, ms = 9000): Promise<Response> => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
};

const binanceCom: Provider = {
  name: "Binance",
  candles: async (symbol, tf) => {
    const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${BINANCE_TF[tf]}&limit=300`;
    const res = await withTimeout(url);
    if (!res.ok) throw new Error(`Binance HTTP ${res.status}`);
    const raw = (await res.json()) as unknown[][];
    if (!Array.isArray(raw) || raw.length < 2) throw new Error("Binance: empty response");
    return sanitize(
      raw.map((r) => ({
        t: num(r[0]),
        o: num(r[1]),
        h: num(r[2]),
        l: num(r[3]),
        c: num(r[4]),
        v: num(r[5]),
      })),
    );
  },
};

const binanceUs: Provider = {
  name: "Binance US",
  candles: async (symbol, tf) => {
    const url = `https://api.binance.us/api/v3/klines?symbol=${symbol}&interval=${BINANCE_TF[tf]}&limit=300`;
    const res = await withTimeout(url);
    if (!res.ok) throw new Error(`Binance US HTTP ${res.status}`);
    const raw = (await res.json()) as unknown[][];
    if (!Array.isArray(raw) || raw.length < 2) throw new Error("Binance US: empty response");
    return sanitize(
      raw.map((r) => ({
        t: num(r[0]),
        o: num(r[1]),
        h: num(r[2]),
        l: num(r[3]),
        c: num(r[4]),
        v: num(r[5]),
      })),
    );
  },
};

const okx: Provider = {
  name: "OKX",
  candles: async (symbol, tf) => {
    const inst = symbol.replace("USDT", "-USDT");
    const url = `https://www.okx.com/api/v5/market/candles?instId=${inst}&bar=${OKX_TF[tf]}&limit=300`;
    const res = await withTimeout(url);
    if (!res.ok) throw new Error(`OKX HTTP ${res.status}`);
    const json = (await res.json()) as { code?: string; data?: string[][] };
    if (json.code !== "0" || !Array.isArray(json.data) || json.data.length < 2) {
      throw new Error("OKX: empty response");
    }
    const list = json.data
      .map((r) => ({
        t: Number(r[0]),
        o: Number(r[1]),
        h: Number(r[2]),
        l: Number(r[3]),
        c: Number(r[4]),
        v: Number(r[5]),
      }))
      .reverse();
    return sanitize(list);
  },
};

const coinbase: Provider = {
  name: "Coinbase",
  candles: async (symbol, tf) => {
    const product = symbol.replace("USDT", "-USD");
    const url = `https://api.exchange.coinbase.com/products/${product}/candles?granularity=${COINBASE_TF[tf]}`;
    const res = await withTimeout(url);
    if (!res.ok) throw new Error(`Coinbase HTTP ${res.status}`);
    const raw = (await res.json()) as number[][];
    if (!Array.isArray(raw) || raw.length < 2) throw new Error("Coinbase: empty response");
    const list = raw
      .map((r) => ({ t: r[0] * 1000, l: r[1], h: r[2], o: r[3], c: r[4], v: r[5] }))
      .reverse();
    return sanitize(list);
  },
};

const CRYPTO_PROVIDERS = [binanceCom, binanceUs, okx, coinbase];

export class MarketFeed {
  readonly symbol: SymbolId;
  private tf: Timeframe;
  private listeners = new Set<Listener>();
  private candles: Candle[] = [];
  private state: MarketState = "disconnected";
  private source = "—";
  private price = 0;
  private updated = 0;
  private error = "";
  private ws: WebSocket | null = null;
  private wsUrlIndex = 0;
  private retry = 0;
  private timers: number[] = [];
  private stopped = false;
  private emitTimer = 0;
  private providerIdx = 0;
  private fetchFailures = 0;
  private failovers = 0;

  constructor(symbol: SymbolId, tf: Timeframe = "1h") {
    this.symbol = symbol;
    this.tf = tf;
  }

  get snapshot(): MarketSnapshot {
    return {
      symbol: this.symbol,
      timeframe: this.tf,
      candles: this.candles,
      price: this.price,
      changePct: this.changePct(),
      state: this.state,
      source: this.source,
      updated: this.updated,
      error: this.error,
    };
  }

  on(cb: Listener): () => void {
    this.listeners.add(cb);
    cb(this.snapshot);
    return () => this.listeners.delete(cb);
  }

  get label(): string {
    return SYMBOL_LABEL[this.symbol];
  }

  async start(): Promise<void> {
    this.stopped = false;
    if (this.symbol === "XAUUSD") {
      this.candles = [];
      this.state = "disconnected";
      this.emit();
      this.pollGoldSpot();
      this.timers.push(window.setInterval(() => this.pollGoldSpot(), 20_000));
    } else {
      await this.loadHistory();
      this.connectStream();
      this.timers.push(
        window.setInterval(() => {
          if (!this.ws || this.ws.readyState > 1) this.pollCandles();
        }, 12_000),
      );
      this.timers.push(
        window.setInterval(() => {
          if (this.state === "live" && Date.now() - this.updated > 35_000) {
            this.state = "historical";
            this.emit();
          }
        }, 8_000),
      );
    }
  }

  setTimeframe(tf: Timeframe): void {
    if (tf === this.tf) return;
    this.tf = tf;
    this.closeStream();
    if (this.symbol === "XAUUSD") {
      this.candles = this.candles.length ? this.candles : [];
      this.emit();
      return;
    }
    this.candles = [];
    this.state = "disconnected";
    this.emit();
    void this.loadHistory().then(() => this.connectStream());
  }

  /** Ask the feed to try the real sources again right now (REST + stream). */
  retryNow(): void {
    if (this.stopped) return;
    if (this.symbol === "XAUUSD") {
      void this.pollGoldSpot();
      return;
    }
    if (!this.ws) {
      this.wsUrlIndex = 0;
      this.connectStream();
    }
    void this.pollCandles();
  }

  stop(): void {
    this.stopped = true;
    this.closeStream();
    this.timers.forEach((t) => window.clearInterval(t));
    this.timers = [];
    if (this.emitTimer) window.clearTimeout(this.emitTimer);
    this.listeners.clear();
  }

  /* ---------------- history ---------------- */

  private async loadHistory(): Promise<void> {
    // race the providers so a blocked region does not delay the first paint
    const attempts = CRYPTO_PROVIDERS.map(async (provider) => {
      const list = await provider.candles(this.symbol, this.tf);
      if (list.length < 5) throw new Error(`${provider.name}: too few candles`);
      return { provider, list };
    });
    try {
      const { provider, list } = await Promise.any(attempts);
      this.candles = list;
      this.source = `${provider.name} · REST`;
      this.price = list[list.length - 1].c;
      this.updated = Date.now();
      this.state = "historical";
      this.error = "";
      this.providerIdx = Math.max(0, CRYPTO_PROVIDERS.indexOf(provider));
      this.fetchFailures = 0;
      this.emit();
      return;
    } catch (err) {
      const agg = err as { errors?: unknown[] };
      this.error = agg.errors?.map((e) => (e as Error).message).join(" | ") ?? String(err);
    }
    this.fetchFailures++;
    if (this.candles.length >= 5) {
      // keep what we had, but never call it live
      this.state = this.state === "simulated" ? "simulated" : "disconnected";
      this.emit();
      return;
    }
    // Nothing reachable: show clearly labelled demo data so the UI stays usable.
    const base = this.symbol === "BTCUSDT" ? 46000 : 2400;
    this.candles = generateSeries(base, 180, TF_MS[this.tf], this.symbol === "BTCUSDT" ? 7 : 11);
    this.price = this.candles[this.candles.length - 1].c;
    this.updated = Date.now();
    this.state = "simulated";
    this.source = "Internal demo generator";
    this.emit();
  }

  /* ---------------- live stream ---------------- */

  private wsUrls(): string[] {
    const pair = this.symbol.toLowerCase();
    const tf = BINANCE_TF[this.tf];
    return [
      `wss://stream.binance.com:9443/ws/${pair}@kline_${tf}`,
      `wss://stream.binance.us:9443/ws/${pair}@kline_${tf}`,
    ];
  }

  private connectStream(): void {
    if (this.stopped || typeof WebSocket === "undefined") {
      this.startPollingFallback();
      return;
    }
    this.closeStream(false);
    const urls = this.wsUrls();
    const url = urls[this.wsUrlIndex % urls.length];
    let ws: WebSocket;
    try {
      ws = new WebSocket(url as string);
    } catch {
      this.startPollingFallback();
      return;
    }
    this.ws = ws;
    const openedAt = Date.now();

    ws.onmessage = (ev: MessageEvent) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          k?: { t: number; o: string; h: string; l: string; c: string; v: string; x: boolean };
        };
        const k = msg.k;
        if (!k) return;
        const candle: Candle = {
          t: Number(k.t),
          o: Number(k.o),
          h: Number(k.h),
          l: Number(k.l),
          c: Number(k.c),
          v: Number(k.v),
        };
        if (!validCandle(candle)) return;
        this.applyTick(candle, k.x);
      } catch {
        /* ignore malformed frame */
      }
    };

    ws.onopen = () => {
      this.retry = 0;
      this.failovers = 0;
      this.state = "live";
      this.source = url.includes("binance.us") ? "Binance US · WebSocket" : "Binance · WebSocket";
      this.updated = Date.now();
      this.error = "";
      this.emit();
    };

    ws.onerror = () => {
      /* handled by onclose */
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.stopped) return;
      if (Date.now() - openedAt < 1500) this.wsUrlIndex++;
      if (this.wsUrlIndex < this.wsUrls().length) {
        window.setTimeout(() => this.connectStream(), 600);
      } else {
        // both streams failed: fall back to REST polling
        this.state = this.candles.length ? "historical" : "disconnected";
        this.emit();
        this.startPollingFallback();
      }
    };
  }

  private startPollingFallback(): void {
    if (this.stopped) return;
    this.pollCandles();
    this.retry = Math.min(this.retry + 1, 5);
    const delay = Math.min(30_000, 4000 * 2 ** (this.retry - 1));
    window.setTimeout(() => {
      if (this.stopped) return;
      if (!this.ws) this.pollCandles();
      if (this.state === "disconnected" || this.state === "historical") {
        this.failovers++;
        if (this.failovers % 4 === 0) this.wsUrlIndex = 0;
        this.startPollingFallback();
      }
    }, delay);
  }

  private async pollCandles(): Promise<void> {
    if (this.symbol === "XAUUSD") return;
    try {
      let list: Candle[] | null = null;
      for (let i = 0; i < CRYPTO_PROVIDERS.length && !list; i++) {
        const p = CRYPTO_PROVIDERS[(this.providerIdx + i) % CRYPTO_PROVIDERS.length];
        try {
          const res = await p.candles(this.symbol, this.tf);
          if (res.length) list = res;
        } catch {
          /* try next provider */
        }
      }
      if (!list) throw new Error("all providers failed");
      this.candles = list;
      this.price = list[list.length - 1].c;
      this.updated = Date.now();
      this.state = this.ws ? "live" : "historical";
      this.source = this.source.includes("WebSocket") ? this.source : "REST poll · Binance / OKX / Coinbase";
      this.error = "";
      this.fetchFailures = 0;
      this.emit();
    } catch (err) {
      this.fetchFailures++;
      this.error = (err as Error).message;
      if (this.fetchFailures >= 3 && !this.ws) {
        this.state = this.candles.length >= 5 ? "disconnected" : "simulated";
        this.emit();
      }
    }
  }

  private applyTick(c: Candle, closed: boolean): void {
    const last = this.candles[this.candles.length - 1];
    if (!last) {
      this.candles.push(c);
    } else if (c.t === last.t) {
      this.candles[this.candles.length - 1] = c;
    } else if (c.t > last.t) {
      this.candles.push(c);
      if (this.candles.length > 500) this.candles.shift();
    } else {
      return;
    }
    this.price = c.c;
    this.updated = Date.now();
    this.state = "live";
    if (closed) this.source = this.source.replace(" · live", "");
    this.emit();
  }

  /* ---------------- gold ---------------- */

  private goldTicks: { t: number; p: number }[] = [];

  private async pollGoldSpot(): Promise<void> {
    try {
      const res = await withTimeout("https://api.gold-api.com/price/XAU", 9000);
      if (!res.ok) throw new Error(`Gold source HTTP ${res.status}`);
      const json = (await res.json()) as { price?: number; updatedAt?: string };
      const p = num(json.price);
      if (!Number.isFinite(p) || p <= 0) throw new Error("Gold source: invalid price");
      this.price = p;
      this.updated = Date.now();
      this.state = "live";
      this.source = "gold-api · XAU spot";
      this.error = "";
      this.goldTicks.push({ t: Date.now(), p });
      if (this.goldTicks.length > 400) this.goldTicks.shift();
      this.candles = this.goldCandles();
      this.emit();
    } catch (err) {
      this.error = (err as Error).message;
      if (Date.now() - this.updated > 60_000) this.state = "disconnected";
      this.emit();
    }
  }

  /** Builds candles from genuinely observed gold spot ticks in this session. */
  private goldCandles(): Candle[] {
    const step = Math.min(TF_MS[this.tf], 60_000);
    const buckets = new Map<number, Candle>();
    for (const tick of this.goldTicks) {
      const t = Math.floor(tick.t / step) * step;
      const cur = buckets.get(t);
      if (!cur) buckets.set(t, { t, o: tick.p, h: tick.p, l: tick.p, c: tick.p, v: 1 });
      else {
        cur.h = Math.max(cur.h, tick.p);
        cur.l = Math.min(cur.l, tick.p);
        cur.c = tick.p;
        cur.v += 1;
      }
    }
    return [...buckets.values()].sort((a, b) => a.t - b.t);
  }

  /* ---------------- helpers ---------------- */

  private closeStream(close = true): void {
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      if (close) {
        try {
          ws.close();
        } catch {
          /* noop */
        }
      }
    }
  }

  private changePct(): number {
    if (this.candles.length < 2) return 0;
    const last = this.candles[this.candles.length - 1];
    if (this.symbol === "XAUUSD") {
      const ref = this.goldTicks.length > 1 ? this.goldTicks[0].p : last.c;
      return ref ? ((last.c - ref) / ref) * 100 : 0;
    }
    const cutoff = last.t - 86_400_000;
    let ref = this.candles[0];
    for (let i = this.candles.length - 1; i >= 0; i--) {
      if (this.candles[i].t <= cutoff) {
        ref = this.candles[i];
        break;
      }
    }
    return ref.c ? ((last.c - ref.c) / ref.c) * 100 : 0;
  }

  private emit(): void {
    if (this.emitTimer) return;
    this.emitTimer = window.setTimeout(() => {
      this.emitTimer = 0;
      const snap = this.snapshot;
      this.listeners.forEach((cb) => cb(snap));
    }, 160);
  }
}

/* Registry so monitors, studio and charts share one connection per symbol. */
const feeds = new Map<string, MarketFeed>();

export function getFeed(symbol: SymbolId, tf: Timeframe = "1h"): MarketFeed {
  let f = feeds.get(symbol);
  if (!f) {
    f = new MarketFeed(symbol, tf);
    feeds.set(symbol, f);
    void f.start();
  }
  return f;
}

export const STATE_LABEL: Record<MarketState, string> = {
  live: "LIVE",
  historical: "HISTORICAL",
  simulated: "SIMULATED",
  disconnected: "DISCONNECTED",
};

export const STATE_NOTE: Record<MarketState, string> = {
  live: "Genuine current market data from the named source.",
  historical: "Real candles loaded, but no current stream. Values are not live.",
  simulated: "Demonstration data from an internal generator. Not market data.",
  disconnected: "No current data connection. Last known values may be stale.",
};
