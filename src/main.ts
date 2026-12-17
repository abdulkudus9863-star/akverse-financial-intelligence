import "./styles.css";
import type { StudioHandles } from "./scene";
import { buildUI, getMonitorClick, handleZoneClick } from "./ui";
import { getFeed } from "./market";

const preloader = document.getElementById("preloader");
const preloaderFill = document.getElementById("preloader-fill");
const preloaderLabel = document.getElementById("preloader-label");
const preloaderPct = document.getElementById("pre-pct");
const preloaderClock = document.getElementById("pre-clock");
const preloaderTitle = document.getElementById("pre-title-state");
const continueBtn = document.getElementById("pre-continue") as HTMLButtonElement | null;
const stage = document.getElementById("stage");
const fallback = document.getElementById("webgl-fallback");

const started = performance.now();
const MIN_INTRO = 2600;
let ready = false;
let stopChart: () => void = () => {};
let clockTimer = 0;

type ModuleName = "system" | "market" | "chart" | "strategy" | "workstation";

const moduleNodes = new Map<string, HTMLElement>();
document.querySelectorAll<HTMLElement>("#pre-modules [data-mod]").forEach((el) => {
  moduleNodes.set(el.dataset.mod ?? "", el);
});

function setModule(name: ModuleName, state: "wait" | "ok" | "fail", note?: string): void {
  const el = moduleNodes.get(name);
  if (!el) return;
  el.dataset.state = state;
  const b = el.querySelector("b");
  if (b) b.textContent = note ?? (state === "ok" ? "OK" : state === "fail" ? "FAIL" : "WAIT");
}

function progress(pct: number, label: string): void {
  const value = Math.min(100, Math.max(0, pct));
  if (preloaderFill) preloaderFill.style.width = `${value}%`;
  if (preloaderLabel) preloaderLabel.textContent = label;
  if (preloaderPct) preloaderPct.textContent = `${Math.round(value)}%`;
}

function finish(): void {
  if (ready) return;
  ready = true;
  progress(100, "WORKSTATION READY");
  if (preloaderTitle) preloaderTitle.textContent = "INITIALIZED";
  setModule("workstation", "ok");
  const wait = Math.max(0, MIN_INTRO - (performance.now() - started));
  window.setTimeout(() => {
    stopChart();
    window.clearInterval(clockTimer);
    preloader?.classList.add("done");
    document.body.classList.add("is-ready");
  }, wait + 300);
}

function fail(message: string): void {
  if (ready) return;
  if (preloaderLabel) preloaderLabel.textContent = message;
  if (preloaderTitle) preloaderTitle.textContent = "STANDBY";
  preloader?.classList.add("error");
  if (continueBtn) continueBtn.hidden = false;
}

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      canvas.getContext("webgl2") || canvas.getContext("webgl") || canvas.getContext("experimental-webgl"),
    );
  } catch {
    return false;
  }
}

function showFallback(): void {
  // The hero uses a static room visual and the interactive sections work flat,
  // so WebGL failure never shows an error or leaves an empty hero.
  document.body.classList.add("no-webgl");
  if (fallback) fallback.hidden = true;
  const hud = document.getElementById("hud");
  if (hud) hud.style.display = "none";
}

/* Decorative chart: an illustration, never market data. */
function startChart(): () => void {
  const canvas = document.getElementById("pre-chart") as HTMLCanvasElement | null;
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return () => {};

  const W = canvas.width;
  const H = canvas.height;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let seed = 17;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const candles: { o: number; c: number; h: number; l: number }[] = [];
  let price = 0.45;
  for (let i = 0; i < 44; i++) {
    const o = price;
    price = Math.max(0.15, Math.min(0.85, price + (rnd() - 0.47) * 0.08));
    const c = price;
    candles.push({ o, c, h: Math.max(o, c) + rnd() * 0.03, l: Math.min(o, c) - rnd() * 0.03 });
  }

  const y = (v: number) => H - 34 - v * (H - 74);
  const cw = W / 50;

  const draw = (count: number) => {
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(0,230,118,0.08)";
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (H / 8) * i);
      ctx.lineTo(W, (H / 8) * i);
      ctx.stroke();
    }
    for (let i = 1; i < 10; i++) {
      ctx.beginPath();
      ctx.moveTo((W / 10) * i, 0);
      ctx.lineTo((W / 10) * i, H);
      ctx.stroke();
    }
    for (let i = 0; i < count; i++) {
      const c = candles[i];
      const x = 18 + i * cw;
      const up = c.c >= c.o;
      ctx.strokeStyle = up ? "rgba(0,230,118,0.7)" : "rgba(255,92,92,0.65)";
      ctx.beginPath();
      ctx.moveTo(x + cw / 2, y(c.h));
      ctx.lineTo(x + cw / 2, y(c.l));
      ctx.stroke();
      ctx.fillStyle = up ? "#00e676" : "#ff5c5c";
      const top = y(Math.max(c.o, c.c));
      ctx.fillRect(x + 2, top, Math.max(2, cw - 4), Math.max(2, Math.abs(y(c.o) - y(c.c))));
    }
    if (count > 1) {
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = 18 + i * cw + cw / 2;
        if (i === 0) ctx.moveTo(x, y(candles[i].c));
        else ctx.lineTo(x, y(candles[i].c));
      }
      ctx.stroke();
    }
  };

  if (reduce) {
    draw(candles.length);
    return () => {};
  }

  let raf = 0;
  const t0 = performance.now();
  const tick = (now: number) => {
    const t = Math.min(1, (now - t0) / 2400);
    draw(Math.max(1, Math.floor(t * candles.length)));
    if (t < 1) raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

async function boot(): Promise<void> {
  stopChart = startChart();
  const stamp = () => {
    if (preloaderClock) preloaderClock.textContent = new Date().toLocaleTimeString("en-GB");
  };
  stamp();
  clockTimer = window.setInterval(stamp, 1000);

  progress(4, "SYSTEM INITIALIZATION");
  setModule("system", "wait");

  if (document.fonts?.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => window.setTimeout(r, 1800))]);
  }
  setModule("system", "ok");
  progress(16, "SYSTEM READY");

  if (!stage || !hasWebGL()) {
    showFallback();
    setModule("chart", "fail", "FLAT");
    setModule("market", "fail", "OFFLINE");
    progress(46, "LOADING FLAT LAYOUT");
    buildUI(null);
    setModule("strategy", "ok");
    progress(74, "FLAT LAYOUT READY");
    finish();
    return;
  }

  let studio: StudioHandles | null = null;
  progress(28, "LOADING 3D STUDIO");
  setModule("chart", "wait");
  try {
    // Load the heavy 3D module only when it is needed, so the page and the
    // loader can paint before Three.js is parsed.
    const { createStudio } = await import("./scene");
    progress(34, "INITIALIZING MARKET ENGINE");
    studio = createStudio(stage, {
      onMonitorClick: (id) => getMonitorClick()(id),
      onZoneClick: (action) => {
        handleZoneClick(action);
      },
    });
    setModule("chart", "ok");
    progress(44, "CHART ENGINE READY");
  } catch (err) {
    console.error("3D studio failed to start:", err);
    showFallback();
    setModule("chart", "fail", "FAIL");
  }

  progress(56, "INITIALIZING STRATEGY MODULES");
  try {
    buildUI(studio);
    setModule("strategy", "ok");
    progress(68, "STRATEGY MODULES READY");
  } catch (err) {
    console.error("Interface failed to mount:", err);
    showFallback();
    buildUI(null);
    setModule("strategy", "fail", "FAIL");
  }

  if (studio) {
    const s = studio;
    progress(78, "CONNECTING TO MARKET DATA");
    setModule("market", "wait");

    const feed = getFeed("BTCUSDT");
    let marketOk = false;
    let liveState = "";
    let attempts = 0;

    let lastSync = 0;
    feed.on((snap) => {
      // Only genuine data counts: live stream, or real REST candles.
      // Generated demo candles never mark the market as ready.
      const real =
        snap.updated > 0 &&
        snap.candles.length >= 5 &&
        (snap.state === "live" || snap.state === "historical");
      if (real && !marketOk) {
        marketOk = true;
        liveState = snap.state === "live" ? "LIVE" : "HISTORICAL";
        setModule("market", "ok", liveState);
      }
      const now = Date.now();
      if (now - lastSync < 1200) return;
      lastSync = now;
      s.setCandles(snap.candles);
    });

    // Keep retrying the real sources for a while before calling it offline.
    const deadline = Date.now() + 18_000;
    while (!marketOk && Date.now() < deadline) {
      await new Promise((resolve) => window.setTimeout(resolve, 3000));
      if (marketOk || Date.now() >= deadline) break;
      attempts++;
      progress(78, `CONNECTING TO MARKET DATA · RETRY ${attempts}`);
      setModule("market", "wait", `RETRY ${attempts}`);
      feed.retryNow();
    }

    if (!marketOk) setModule("market", "fail", "OFFLINE");
    progress(
      90,
      marketOk
        ? liveState === "LIVE"
          ? "MARKET DATA LIVE"
          : "MARKET DATA HISTORICAL"
        : "MARKET DATA UNAVAILABLE",
    );
  }

  setModule("workstation", "ok");
  progress(100, "WORKSTATION READY");
  finish();
}

continueBtn?.addEventListener("click", () => finish());

/* Safety net: never trap the user behind the loader. */
window.setTimeout(() => {
  if (!ready) finish();
}, 26000);

window.addEventListener("error", (event) => {
  console.error("Runtime error:", event.message);
  if (!ready) fail("LOAD ERROR · CONTINUE TO SITE");
});

void boot();
