import type { Candle } from "./market";

export function sma(values: number[], len: number): number[] {
  const out: number[] = new Array(values.length).fill(NaN);
  if (len <= 0) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= len) sum -= values[i - len];
    if (i >= len - 1) out[i] = sum / len;
  }
  return out;
}

export function ema(values: number[], len: number): number[] {
  const out: number[] = new Array(values.length).fill(NaN);
  if (len <= 0 || values.length === 0) return out;
  const k = 2 / (len + 1);
  let prev = values[0];
  out[0] = prev;
  for (let i = 1; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  // mask the warm-up region so the line does not start before enough data
  for (let i = 0; i < Math.min(len - 1, out.length); i++) out[i] = NaN;
  return out;
}

export function rsi(values: number[], len = 14): number[] {
  const out: number[] = new Array(values.length).fill(NaN);
  if (values.length <= len) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= len; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= len;
  loss /= len;
  out[len] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = len + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (len - 1) + Math.max(d, 0)) / len;
    loss = (loss * (len - 1) + Math.max(-d, 0)) / len;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

export interface MacdResult {
  macd: number[];
  signal: number[];
  hist: number[];
}

export function macd(values: number[], fast = 12, slow = 26, signalLen = 9): MacdResult {
  const f = ema(values, fast);
  const s = ema(values, slow);
  const line = values.map((_, i) => f[i] - s[i]);
  const sig = ema(line, signalLen);
  const hist = line.map((v, i) => v - sig[i]);
  return { macd: line, signal: sig, hist };
}

export function atr(candles: Candle[], len = 14): number[] {
  const out: number[] = new Array(candles.length).fill(NaN);
  if (candles.length < 2) return out;
  const tr: number[] = [candles[0].h - candles[0].l];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const p = candles[i - 1].c;
    tr.push(Math.max(c.h - c.l, Math.abs(c.h - p), Math.abs(c.l - p)));
  }
  let sum = 0;
  for (let i = 0; i < Math.min(len, tr.length); i++) sum += tr[i];
  if (tr.length >= len) {
    out[len - 1] = sum / len;
    for (let i = len; i < tr.length; i++) out[i] = (out[i - 1] * (len - 1) + tr[i]) / len;
  }
  return out;
}

export function changePct(candles: Candle[], lookbackMs: number): number {
  if (candles.length < 2) return 0;
  const last = candles[candles.length - 1];
  let ref = candles[0];
  for (let i = candles.length - 1; i >= 0; i--) {
    if (last.t - candles[i].t >= lookbackMs) {
      ref = candles[i];
      break;
    }
  }
  if (!ref || ref.c === 0) return 0;
  return ((last.c - ref.c) / ref.c) * 100;
}

/** Aggregates candles into larger buckets, used when a provider lacks a timeframe. */
export function aggregate(candles: Candle[], targetMs: number): Candle[] {
  const out: Candle[] = [];
  for (const c of candles) {
    const bucket = Math.floor(c.t / targetMs) * targetMs;
    const last = out[out.length - 1];
    if (last && last.t === bucket) {
      last.h = Math.max(last.h, c.h);
      last.l = Math.min(last.l, c.l);
      last.c = c.c;
      last.v += c.v;
    } else {
      out.push({ ...c, t: bucket });
    }
  }
  return out;
}

export function fmtPrice(n: number, symbol = ""): string {
  if (!Number.isFinite(n)) return "—";
  const digits = symbol === "XAUUSD" ? 2 : n >= 1000 ? 2 : n >= 10 ? 3 : 5;
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return n.toFixed(2);
}

export function fmtTime(t: number, timeframe: string): string {
  const d = new Date(t);
  if (timeframe === "1d") {
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  }
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}
