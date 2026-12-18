import "./styles.css";
import { buildUI } from "./ui";
import "./glass.css";

const preloader = document.getElementById("preloader");
const preloaderFill = document.getElementById("preloader-fill");
const preloaderLabel = document.getElementById("preloader-label");
const preloaderPct = document.getElementById("pre-pct");
const preloaderClock = document.getElementById("pre-clock");
const preloaderTitle = document.getElementById("pre-title-state");
const continueBtn = document.getElementById("pre-continue") as HTMLButtonElement | null;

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

  setModule("market", "ok");
  progress(28, "LOADING INTERFACE");
  setModule("chart", "ok");
  progress(44, "CHART ENGINE READY");

  progress(56, "INITIALIZING STRATEGY MODULES");
  try {
    buildUI(null);
    setModule("strategy", "ok");
    progress(72, "STRATEGY MODULES READY");
  } catch (err) {
    console.error("Interface failed to mount:", err);
    setModule("strategy", "fail", "FAIL");
  }

  // The dotted world map shows only outside the hero, so the hero stays unchanged.
  const hero = document.getElementById("home");
  if (hero && "IntersectionObserver" in window) {
    const worldIo = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) document.body.classList.toggle("world-bg-on", entry.intersectionRatio === 0);
      },
      { threshold: [0, 0.01] },
    );
    worldIo.observe(hero);
  } else {
    document.body.classList.add("world-bg-on");
  }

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
