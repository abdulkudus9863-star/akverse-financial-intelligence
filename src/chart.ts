import type { Candle, MarketSnapshot, SymbolId, Timeframe } from "./market";
import { ema, rsi, macd, atr, fmtPrice, fmtTime, fmtCompact } from "./indicators";

export type SubPanel = "none" | "rsi" | "macd" | "atr";

export interface ChartOpts {
  mini?: boolean;
  /** Hide the built-in mini status stamp when the host draws its own header. */
  hideStamp?: boolean;
  sub?: SubPanel;
  showAxis?: boolean;
  /** brighter text and grid for the large inspection view */
  contrast?: boolean;
  onHover?: (c: Candle | null) => void;
}

interface View {
  count: number;
  offset: number;
}

const C = {
  bg: "#070909",
  grid: "rgba(191,197,202,0.07)",
  gridStrong: "rgba(191,197,202,0.14)",
  text: "#6d7478",
  up: "#00e676",
  down: "#ff5c5c",
  ema21: "#00e676",
  ema55: "#bfc5ca",
  ema200: "#4b5a52",
  cross: "rgba(191,197,202,0.35)",
};

export class MarketChart {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tip: HTMLDivElement | null = null;
  private snap: MarketSnapshot | null = null;
  private view: View = { count: 90, offset: 0 };
  private dpr = 1;
  private w = 0;
  private h = 0;
  private ro: ResizeObserver;
  private hoverIndex = -1;
  private dragging = false;
  private dragX = 0;
  private dragOffset = 0;
  private opts: ChartOpts;
  private destroyed = false;
  private layout = { priceTop: 0, priceBottom: 0, volTop: 0, volBottom: 0, subTop: 0, subBottom: 0, left: 0, right: 0 };

  constructor(private host: HTMLElement, opts: ChartOpts = {}) {
    this.opts = { mini: false, sub: "none", showAxis: true, ...opts };
    this.canvas = document.createElement("canvas");
    this.canvas.className = "chart-canvas";
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.display = "block";
    host.appendChild(this.canvas);
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");
    this.ctx = ctx;
    if (!this.opts.mini) {
      this.tip = document.createElement("div");
      this.tip.className = "chart-tip";
      host.appendChild(this.tip);
    }
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    if (!this.opts.mini) this.bind();
  }

  setSub(sub: SubPanel): void {
    this.opts.sub = sub;
    this.draw();
  }

  setSnapshot(snap: MarketSnapshot): void {
    this.snap = snap;
    if (this.view.offset > 0) this.view.offset = Math.min(this.view.offset, Math.max(0, snap.candles.length - 10));
    this.draw();
  }

  destroy(): void {
    this.destroyed = true;
    this.ro.disconnect();
    this.canvas.remove();
    this.tip?.remove();
    this.host.removeEventListener("wheel", this.onWheel);
  }

  private resize(): void {
    if (this.destroyed) return;
    const rect = this.host.getBoundingClientRect();
    // clientWidth ignores the CSS3D transform applied to in-world monitors
    const cw = this.host.clientWidth || rect.width;
    const ch = this.host.clientHeight || rect.height;
    if (cw < 10) return;
    this.w = cw;
    this.h = ch || (this.opts.mini ? 240 : 420);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.height = `${this.h}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.draw();
  }

  private bind(): void {
    this.canvas.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      this.dragX = e.clientX;
      this.dragOffset = this.view.offset;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener("pointermove", (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (this.dragging && this.snap) {
        const candleW = (this.layout.right - this.layout.left) / Math.max(1, this.visible().length);
        const shift = Math.round((e.clientX - this.dragX) / Math.max(4, candleW));
        const maxOffset = Math.max(0, this.snap.candles.length - this.view.count);
        this.view.offset = Math.max(0, Math.min(maxOffset, this.dragOffset + shift));
        this.draw();
        return;
      }
      this.updateHover(x, y);
    });
    const end = () => {
      this.dragging = false;
    };
    this.canvas.addEventListener("pointerup", end);
    this.canvas.addEventListener("pointercancel", end);
    this.canvas.addEventListener("pointerleave", () => {
      this.dragging = false;
      if (this.hoverIndex !== -1) {
        this.hoverIndex = -1;
        this.opts.onHover?.(null);
        if (this.tip) this.tip.style.display = "none";
        this.draw();
      }
    });
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = Math.round(this.view.count * (dir > 0 ? 1.16 : 0.86));
    this.view.count = Math.max(20, Math.min(300, next));
    this.view.offset = Math.min(this.view.offset, Math.max(0, (this.snap?.candles.length ?? 0) - this.view.count));
    this.draw();
  };

  private visible(): Candle[] {
    if (!this.snap) return [];
    const all = this.snap.candles;
    const end = Math.max(0, all.length - this.view.offset);
    const start = Math.max(0, end - this.view.count);
    return all.slice(start, end);
  }

  private updateHover(x: number, y: number): void {
    if (!this.snap) return;
    const vis = this.visible();
    if (!vis.length) return;
    const { left, right } = this.layout;
    if (x < left || x > right || y < this.layout.priceTop || y > this.layout.volBottom) {
      this.hoverIndex = -1;
      if (this.tip) this.tip.style.display = "none";
      this.draw();
      return;
    }
    const step = (right - left) / vis.length;
    const idx = Math.max(0, Math.min(vis.length - 1, Math.floor((x - left) / step)));
    this.hoverIndex = idx;
    const c = vis[idx];
    this.opts.onHover?.(c);
    if (this.tip) {
      const prev = vis[idx - 1];
      const chg = prev ? ((c.c - prev.c) / prev.c) * 100 : 0;
      this.tip.style.display = "block";
      this.tip.textContent =
        `${fmtTime(c.t, this.snap.timeframe)}   ` +
        `O ${fmtPrice(c.o, this.snap.symbol)}  H ${fmtPrice(c.h, this.snap.symbol)}\n` +
        `L ${fmtPrice(c.l, this.snap.symbol)}  C ${fmtPrice(c.c, this.snap.symbol)}  ` +
        `${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%\nVOL ${fmtCompact(c.v)}`;
      const tw = 190;
      this.tip.style.left = `${Math.min(this.w - tw - 8, Math.max(8, x + 14))}px`;
      this.tip.style.top = `${Math.max(8, y - 62)}px`;
    }
    this.draw();
  }

  private draw(): void {
    if (this.destroyed) return;
    const ctx = this.ctx;
    const { w, h } = this;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, w, h);
    if (!this.w) return;

    const mini = this.opts.mini;
    const axisW = mini ? 0 : this.opts.showAxis ? 64 : 0;
    const padL = mini ? 6 : 10;
    const padR = axisW + 8;
    const left = padL;
    const right = w - padR;
    const top = mini ? 6 : 8;
    const hasSub = !mini && this.opts.sub !== "none";
    const volH = Math.max(28, h * (mini ? 0.22 : 0.14));
    const subH = hasSub ? Math.max(48, h * 0.18) : 0;
    const gap = 6;
    const priceBottom = h - volH - subH - gap * (hasSub ? 2 : 1) - (mini ? 6 : 22);
    this.layout = {
      left,
      right,
      priceTop: top,
      priceBottom,
      volTop: priceBottom + gap,
      volBottom: priceBottom + gap + volH,
      subTop: priceBottom + gap + volH + gap,
      subBottom: priceBottom + gap + volH + gap + subH,
    };

    const snap = this.snap;
    const vis = this.visible();

    const axisText = this.opts.contrast ? "#aeb8b4" : C.text;
    const axisFont = this.opts.contrast ? '11px "JetBrains Mono", monospace' : '10px "JetBrains Mono", monospace';

    // grid
    ctx.strokeStyle = this.opts.contrast ? "rgba(191,197,202,0.13)" : C.grid;
    ctx.lineWidth = 1;
    const rows = 4;
    for (let i = 0; i <= rows; i++) {
      const y = top + ((priceBottom - top) * i) / rows;
      ctx.beginPath();
      ctx.moveTo(left, Math.round(y) + 0.5);
      ctx.lineTo(right, Math.round(y) + 0.5);
      ctx.stroke();
    }

    if (!snap || vis.length === 0) {
      ctx.fillStyle = this.opts.contrast ? "#c3ccc8" : "#5f6669";
      ctx.font = `${mini ? 11 : 12}px "JetBrains Mono", monospace`;
      ctx.textAlign = "center";
      const msg = snap?.symbol === "XAUUSD" ? "WAITING FOR GOLD SPOT TICKS" : "LOADING MARKET DATA";
      ctx.fillText(msg, (left + right) / 2, (top + priceBottom) / 2);
      return;
    }

    const step = (right - left) / vis.length;
    const bodyW = Math.max(1, Math.min(14, step * 0.66));
    let hi = -Infinity;
    let lo = Infinity;
    for (const c of vis) {
      hi = Math.max(hi, c.h);
      lo = Math.min(lo, c.l);
    }
    const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.001 || 1;
    hi += pad;
    lo -= pad;
    const yOf = (p: number) => top + ((hi - p) / (hi - lo)) * (priceBottom - top);
    const xOf = (i: number) => left + step * (i + 0.5);

    // candles
    const all = snap.candles;
    const end = all.length - this.view.offset;
    const startIdx = Math.max(0, end - vis.length);
    for (let i = 0; i < vis.length; i++) {
      const c = vis[i];
      const up = c.c >= c.o;
      const col = up ? C.up : C.down;
      const x = xOf(i);
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, yOf(c.h));
      ctx.lineTo(Math.round(x) + 0.5, yOf(c.l));
      ctx.stroke();
      const yO = yOf(c.o);
      const yC = yOf(c.c);
      const bodyTop = Math.min(yO, yC);
      const bodyH = Math.max(1, Math.abs(yC - yO));
      if (up) {
        ctx.globalAlpha = 0.9;
        ctx.fillRect(x - bodyW / 2, bodyTop, bodyW, bodyH);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillRect(x - bodyW / 2, bodyTop, bodyW, bodyH);
      }
    }

    // EMA overlays
    const closes = all.map((c) => c.c);
    const drawLine = (values: number[], color: string, width: number) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      let started = false;
      for (let i = 0; i < vis.length; i++) {
        const gi = startIdx + i;
        const v = values[gi];
        if (!Number.isFinite(v)) {
          started = false;
          continue;
        }
        const x = xOf(i);
        const y = yOf(v);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    if (!mini) {
      drawLine(ema(closes, 21), C.ema21, 1.2);
      drawLine(ema(closes, 55), C.ema55, 1);
      drawLine(ema(closes, 200), C.ema200, 1);
    } else {
      drawLine(ema(closes, 21), C.ema21, 1);
    }

    // volume
    let maxVol = 0;
    for (const c of vis) maxVol = Math.max(maxVol, c.v);
    const volScale = this.layout.volBottom - this.layout.volTop;
    for (let i = 0; i < vis.length; i++) {
      const c = vis[i];
      const up = c.c >= c.o;
      const bh = maxVol ? (c.v / maxVol) * volScale : 0;
      ctx.fillStyle = up ? "rgba(0,230,118,0.35)" : "rgba(255,92,92,0.35)";
      ctx.fillRect(xOf(i) - bodyW / 2, this.layout.volBottom - bh, Math.max(1, bodyW), bh);
    }

    // sub panel
    if (hasSub) this.drawSubPanel(ctx, vis, all, startIdx, snap.timeframe);

    // last price line
    const last = all[all.length - 1];
    const lastY = yOf(last.c);
    if (lastY > top && lastY < priceBottom) {
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = "rgba(0,230,118,0.45)";
      ctx.beginPath();
      ctx.moveTo(left, lastY);
      ctx.lineTo(right, lastY);
      ctx.stroke();
      ctx.setLineDash([]);
      if (!mini) {
        ctx.fillStyle = "#00e676";
        ctx.fillRect(right + 2, lastY - 9, axisW - 4, 18);
        ctx.fillStyle = "#04140c";
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = "left";
        ctx.fillText(fmtPrice(last.c, snap.symbol), right + 6, lastY + 3.5);
      }
    }

    // axes
    if (!mini) {
      ctx.font = axisFont;
      ctx.fillStyle = axisText;
      ctx.textAlign = "left";
      for (let i = 0; i <= rows; i++) {
        const p = hi - ((hi - lo) * i) / rows;
        const y = top + ((priceBottom - top) * i) / rows;
        ctx.fillText(fmtPrice(p, snap.symbol), right + 6, y + 3.5);
      }
      ctx.textAlign = "center";
      const ticks = Math.min(6, vis.length);
      for (let i = 0; i < ticks; i++) {
        const idx = Math.floor((vis.length / ticks) * i + 2);
        if (idx >= vis.length) continue;
        const x = xOf(idx);
        if (x > right - 10) continue;
        ctx.fillText(fmtTime(vis[idx].t, snap.timeframe), x, h - 6);
      }
    }

    // crosshair
    if (this.hoverIndex >= 0 && this.hoverIndex < vis.length) {
      const c = vis[this.hoverIndex];
      const x = xOf(this.hoverIndex);
      const y = yOf(c.c);
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = C.cross;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, this.layout.volBottom);
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (!mini) {
        ctx.fillStyle = "#1a1f21";
        ctx.fillRect(right + 2, y - 8, axisW - 4, 16);
        ctx.fillStyle = "#fff";
        ctx.font = axisFont;
        ctx.textAlign = "left";
        ctx.fillText(fmtPrice(c.c, snap.symbol), right + 6, y + 3.5);
      }
    }

    // status stamp top-right for mini
    if (mini && !this.opts.hideStamp) {
      ctx.textAlign = "right";
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillStyle = snap.state === "live" ? "rgba(0,230,118,0.85)" : "rgba(255,183,77,0.85)";
      const label = snap.state === "live" ? "LIVE" : snap.state.toUpperCase();
      ctx.fillText(`${snap.symbol} · ${label}`, right - 6, top + 10);
    }
  }

  private drawSubPanel(
    ctx: CanvasRenderingContext2D,
    vis: Candle[],
    all: Candle[],
    startIdx: number,
    timeframe: Timeframe,
  ): void {
    const { left, right, subTop, subBottom } = this.layout;
    const closes = all.map((c) => c.c);
    const step = (right - left) / vis.length;
    const sub = this.opts.sub;
    ctx.strokeStyle = "rgba(191,197,202,0.1)";
    ctx.beginPath();
    ctx.moveTo(left, subTop);
    ctx.lineTo(right, subTop);
    ctx.stroke();
    ctx.font = this.opts.contrast ? '10px "JetBrains Mono", monospace' : '9px "JetBrains Mono", monospace';
    ctx.fillStyle = this.opts.contrast ? "#b6c0bc" : "#5f6669";
    ctx.textAlign = "left";

    if (sub === "rsi") {
      const series = rsi(closes, 14);
      const plot = (v: number) => subBottom - ((v - 0) / 100) * (subBottom - subTop);
      [30, 50, 70].forEach((lvl) => {
        ctx.strokeStyle = lvl === 50 ? "rgba(191,197,202,0.1)" : "rgba(255,183,77,0.18)";
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.moveTo(left, plot(lvl));
        ctx.lineTo(right, plot(lvl));
        ctx.stroke();
        ctx.setLineDash([]);
      });
      ctx.strokeStyle = "#00e676";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < vis.length; i++) {
        const v = series[startIdx + i];
        if (!Number.isFinite(v)) continue;
        const x = left + step * (i + 0.5);
        const y = plot(v);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      const lastV = series[all.length - 1];
      ctx.fillStyle = this.opts.contrast ? "#d2dad6" : "#8b9498";
      ctx.fillText(`RSI 14  ${Number.isFinite(lastV) ? lastV.toFixed(1) : "—"}`, left + 4, subTop + 11);
    } else if (sub === "macd") {
      const m = macd(closes);
      let maxAbs = 0;
      for (let i = startIdx; i < all.length; i++) maxAbs = Math.max(maxAbs, Math.abs(m.hist[i] || 0), Math.abs(m.macd[i] || 0));
      maxAbs = maxAbs || 1;
      const yOf = (v: number) => (subTop + subBottom) / 2 - (v / maxAbs) * ((subBottom - subTop) / 2 - 2);
      for (let i = 0; i < vis.length; i++) {
        const gi = startIdx + i;
        const v = m.hist[gi];
        if (!Number.isFinite(v)) continue;
        const x = left + step * (i + 0.5);
        const y = yOf(v);
        ctx.fillStyle = v >= 0 ? "rgba(0,230,118,0.45)" : "rgba(255,92,92,0.45)";
        const mid = yOf(0);
        ctx.fillRect(x - Math.max(1, step * 0.3), Math.min(y, mid), Math.max(1, step * 0.6), Math.abs(y - mid) || 1);
      }
      const line = (vals: number[], color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < vis.length; i++) {
          const v = vals[startIdx + i];
          if (!Number.isFinite(v)) continue;
          const x = left + step * (i + 0.5);
          const y = yOf(v);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      line(m.macd, "#00e676");
      line(m.signal, "#bfc5ca");
      ctx.fillStyle = this.opts.contrast ? "#d2dad6" : "#8b9498";
      ctx.fillText("MACD 12 26 9", left + 4, subTop + 11);
    } else if (sub === "atr") {
      const series = atr(all, 14);
      let hi = 0;
      for (let i = startIdx; i < all.length; i++) hi = Math.max(hi, series[i] || 0);
      hi = hi || 1;
      ctx.strokeStyle = "#8ed4ff";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < vis.length; i++) {
        const v = series[startIdx + i];
        if (!Number.isFinite(v)) continue;
        const x = left + step * (i + 0.5);
        const y = subBottom - (v / hi) * (subBottom - subTop - 4) - 2;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      const lastA = series[all.length - 1];
      ctx.fillStyle = this.opts.contrast ? "#d2dad6" : "#8b9498";
      ctx.fillText(`ATR 14  ${Number.isFinite(lastA) ? lastA.toFixed(2) : "—"}`, left + 4, subTop + 11);
    }
    ctx.fillStyle = this.opts.contrast ? "#9aa5a0" : "#5f6669";
    ctx.textAlign = "right";
    ctx.fillText(timeframe, right - 4, subBottom - 2);
  }
}

export function mountChart(host: HTMLElement, symbol: SymbolId, opts: ChartOpts = {}): MarketChart {
  return new MarketChart(host, { ...opts, symbol } as ChartOpts);
}
