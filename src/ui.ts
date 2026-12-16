import {
  ABOUT,
  FOOTER_NOTE,
  HERO,
  INDICATORS,
  JOURNEY,
  JOURNAL,
  SECTIONS,
  SNIPER_BACKTEST,
  STRATEGY,
  STRATEGY_CODE,
  type IndicatorStatus,
  type SniperBacktest,
} from "./content";
import { MarketChart, type SubPanel } from "./chart";
import { globalSectionMarkup, mountGlobalSection } from "./global";
import {
  getFeed,
  STATE_LABEL,
  STATE_NOTE,
  type MarketSnapshot,
  type SymbolId,
  type Timeframe,
} from "./market";
import { atr, ema, fmtCompact, fmtPrice, rsi } from "./indicators";
import type { MonitorId, StudioHandles } from "./scene";

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function qs<T extends Element>(root: ParentNode, sel: string): T {
  const node = root.querySelector(sel);
  if (!node) throw new Error(`Missing element: ${sel}`);
  return node as T;
}

function qsa(root: ParentNode, sel: string): Element[] {
  return Array.from(root.querySelectorAll(sel));
}

let toastTimer = 0;
export function toast(message: string): void {
  const node = document.getElementById("toast");
  if (!node) return;
  node.textContent = message;
  node.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node.classList.remove("show"), 2600);
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast("CODE COPIED TO CLIPBOARD");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast("CODE COPIED TO CLIPBOARD");
    } catch {
      toast("COPY FAILED — SELECT THE CODE MANUALLY");
    }
    ta.remove();
  }
}

/* ------------------------------------------------------------------ */
/* syntax highlighting (small, dependency free)                        */
/* ------------------------------------------------------------------ */

const KEYWORDS =
  "strategy|indicator|input|plot|plotshape|plotchar|bgcolor|hline|if|else|for|var|and|or|not|true|false|na|ta|request|syminfo|barmerge|lookahead|float|int|bool|color|close|open|high|low|volume|alertcondition";

function highlight(source: string): string {
  const re = new RegExp(
    `(\\/\\/[^\\n]*)|("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')|\\b(${KEYWORDS})\\b|\\b(\\d+(?:\\.\\d+)?)\\b`,
    "g",
  );
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    out += esc(source.slice(last, m.index));
    if (m[1]) out += `<span class="tok-cm">${esc(m[1])}</span>`;
    else if (m[2]) out += `<span class="tok-str">${esc(m[2])}</span>`;
    else if (m[3]) out += `<span class="tok-key">${esc(m[3])}</span>`;
    else out += `<span class="tok-num">${esc(m[4])}</span>`;
    last = m.index + m[0].length;
  }
  out += esc(source.slice(last));
  return out;
}

/* ------------------------------------------------------------------ */
/* modal                                                               */
/* ------------------------------------------------------------------ */

let closeActiveModal: (() => void) | null = null;

export function openModal(o: {
  title: string;
  kicker?: string;
  body: string | HTMLElement;
  wide?: boolean;
  onClose?: () => void;
}): void {
  const root = document.getElementById("modal-root");
  if (!root) return;
  closeActiveModal?.();
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", o.title);
  const panel = document.createElement("div");
  panel.className = `modal-panel${o.wide ? " wide" : ""}`;
  panel.innerHTML = `
    <div class="modal-head">
      <div>
        ${o.kicker ? `<div class="label">${esc(o.kicker)}</div>` : ""}
        <h3>${esc(o.title)}</h3>
      </div>
      <button class="modal-close" type="button" aria-label="Close">×</button>
    </div>
    <div class="modal-body"></div>`;
  const body = qs(panel, ".modal-body");
  if (typeof o.body === "string") body.innerHTML = o.body;
  else body.appendChild(o.body);
  modal.appendChild(panel);
  root.appendChild(modal);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    modal.classList.remove("open");
    o.onClose?.();
    window.setTimeout(() => modal.remove(), 320);
    document.body.classList.remove("is-locked");
    document.removeEventListener("keydown", onKey);
    closeActiveModal = null;
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  closeActiveModal = close;
  document.body.classList.add("is-locked");
  document.addEventListener("keydown", onKey);
  qs(panel, ".modal-close").addEventListener("click", close);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) close();
  });
  requestAnimationFrame(() => {
    modal.classList.add("open");
    (qs(panel, ".modal-close") as HTMLElement).focus();
  });
}

/* ------------------------------------------------------------------ */
/* code block markup                                                   */
/* ------------------------------------------------------------------ */

function codeBlock(code: string, title: string, withCopy = true): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "code-box";
  wrap.innerHTML = `
    <div class="code-head">
      <span class="dots"><i></i><i></i><i></i></span>
      <span>${esc(title)}</span>
      ${withCopy ? `<button class="btn small" type="button" data-copy>COPY</button>` : "<span></span>"}
    </div>
    <pre class="code"><code>${highlight(code)}</code></pre>`;
  wrap.querySelector("[data-copy]")?.addEventListener("click", () => void copyText(code));
  return wrap;
}

/* ------------------------------------------------------------------ */
/* AK Trend Sniper profile                                             */
/* ------------------------------------------------------------------ */

const SNIPER_IMAGE = "/ak-trend-sniper.jpg";
const SNIPER_CAPTION = "ILLUSTRATIVE STRATEGY PREVIEW — NOT LIVE MARKET DATA";

type SniperTrade = { date: string; side: "long" | "short"; pnl: number; r: number | null };

function sniperCodeEditor(code: string): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "sniper-editor";
  const lines = code.split("\n");
  wrap.innerHTML = `
    <div class="sniper-code-bar">
      <span>AK - TREND SNIPER · PINE SCRIPT V5 · ${lines.length} LINES</span>
      <button class="btn small primary" type="button" data-copy>COPY FULL CODE</button>
    </div>
    <div class="sniper-code-scroll" tabindex="0" aria-label="AK Trend Sniper source code">
      <pre class="sniper-gutter" aria-hidden="true">${lines.map((_, i) => i + 1).join("\n")}</pre>
      <pre class="sniper-code"><code>${lines.map((l) => highlight(l)).join("\n")}</code></pre>
    </div>`;
  wrap.querySelector("[data-copy]")?.addEventListener("click", () => void copyText(code));
  return wrap;
}

function parseSniperTrades(
  text: string,
  filename: string,
): { ok: true; trades: SniperTrade[]; meta: Record<string, unknown> } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: "The file is empty." };
  const isJson = /\.[jJ][sS][oO][nN]$/.test(filename) || trimmed.startsWith("[") || trimmed.startsWith("{");
  const trades: SniperTrade[] = [];
  let meta: Record<string, unknown> = {};

  const take = (row: Record<string, unknown>, i: number): string | null => {
    const date = String(row.date ?? "").trim();
    const side = String(row.side ?? "").trim().toLowerCase();
    const pnlRaw = row.pnl;
    const pnl = typeof pnlRaw === "number" ? pnlRaw : Number(String(pnlRaw ?? "").replace(/[$,]/g, ""));
    const rRaw = row.r;
    const r = rRaw === undefined || rRaw === null || rRaw === "" ? null : Number(rRaw);
    if (!date) return `Row ${i + 1}: missing date.`;
    if (side !== "long" && side !== "short") return `Row ${i + 1}: side must be long or short.`;
    if (!Number.isFinite(pnl)) return `Row ${i + 1}: pnl is not a number.`;
    if (r !== null && !Number.isFinite(r)) return `Row ${i + 1}: r is not a number.`;
    trades.push({ date, side, pnl, r });
    return null;
  };

  if (isJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { ok: false, error: "JSON could not be parsed." };
    }
    const root = parsed as Record<string, unknown> | unknown[];
    const list = Array.isArray(root) ? root : (root as Record<string, unknown>).trades;
    if (!Array.isArray(list) || list.length === 0) {
      return { ok: false, error: "JSON needs a non-empty trades array." };
    }
    if (!Array.isArray(root) && root && typeof root.meta === "object" && root.meta) {
      meta = root.meta as Record<string, unknown>;
    }
    if (list.length > 5000) return { ok: false, error: "Too many rows. Maximum is 5000." };
    for (let i = 0; i < list.length; i++) {
      const row = list[i];
      if (!row || typeof row !== "object") return { ok: false, error: `Row ${i + 1}: not an object.` };
      const err = take(row as Record<string, unknown>, i);
      if (err) return { ok: false, error: err };
    }
    return { ok: true, trades, meta };
  }

  const rows = parseCsv(trimmed);
  if (rows.length < 2) return { ok: false, error: "The CSV is empty or has no data rows." };
  const headers = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  if (!["date", "side", "pnl"].every((h) => headers.includes(h))) {
    return { ok: false, error: "CSV needs the headers date,side,pnl and an optional r column." };
  }
  const di = headers.indexOf("date");
  const si = headers.indexOf("side");
  const pi = headers.indexOf("pnl");
  const ri = headers.indexOf("r");
  const body = rows.slice(1);
  if (body.length > 5000) return { ok: false, error: "Too many rows. Maximum is 5000." };
  for (let i = 0; i < body.length; i++) {
    const row = body[i];
    const err = take(
      { date: row[di], side: row[si], pnl: row[pi], r: ri >= 0 ? row[ri] : undefined },
      i,
    );
    if (err) return { ok: false, error: err };
  }
  if (!trades.length) return { ok: false, error: "No valid trade rows found." };
  return { ok: true, trades, meta };
}

function sniperBacktestMarkup(bt: SniperBacktest): string {
  const tone = (t?: string) => (t ? ` class="${t}"` : "");
  return `
    <div class="sniper-bt-status">
      ${[
        ["SOURCE", bt.source],
        ["INSTRUMENT", bt.instrument],
        ["TIMEFRAME", bt.timeframe],
        ["EXECUTION", bt.execution],
      ]
        .map(
          ([k, v]) =>
            `<div><span class="label">${esc(k)}</span><b${k === "EXECUTION" ? ' class="warn"' : ""}>${esc(v)}</b></div>`,
        )
        .join("")}
    </div>
    <div class="sniper-bt-hero">
      ${bt.headline
        .map(
          (h) =>
            `<div class="sniper-bt-card"><span class="label">${esc(h.label)}</span><b${tone(h.tone)}>${esc(h.value)}</b></div>`,
        )
        .join("")}
    </div>
    <div class="sniper-bt-groups">
      ${bt.groups
        .map(
          (g) => `
        <div class="sniper-bt-group">
          <div class="sniper-bt-group-head">${esc(g.title)}</div>
          ${g.items
            .map(
              (i) =>
                `<div class="sniper-bt-row"><span>${esc(i.label)}</span><b${tone(i.tone)}>${esc(i.value)}</b></div>`,
            )
            .join("")}
        </div>`,
        )
        .join("")}
    </div>
    <div class="sniper-bt-group sniper-bt-compare">
      <div class="sniper-bt-group-head">Strategy vs BTC buy-and-hold</div>
      ${bt.comparison
        .map(
          (c) => `<div class="sniper-bt-row"><span>${esc(c.label)}</span><b${tone(c.tone)}>${esc(c.value)}</b></div>`,
        )
        .join("")}
    </div>
    <div class="sniper-bt-note">
      <span class="label">DATA VALIDATION</span>
      <p>${esc(bt.validation)}</p>
    </div>
    <div class="sniper-bt-note amber">
      <span class="label">WHAT THIS REPORT DOES NOT INCLUDE</span>
      <ul>${bt.limits.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
    </div>`;
}

function openTrendSniperDetail(): void {
  const ind = INDICATORS.find((i) => i.id === "ak-trend-sniper");
  if (!ind) return;
  const code = ind.code ?? "";

  const body = document.createElement("div");
  body.className = "sniper";
  body.innerHTML = `
    <div class="sniper-head">
      <div class="sniper-title">
        <div class="label">Indicator lab / ${esc(ind.category ?? "Research")}</div>
        <h3>${esc(ind.name)} <span class="green">${esc(ind.version)}</span></h3>
        <div class="meta-row" style="margin-top:10px">
          <span class="tag green">RESEARCH</span>
          <span class="tag">SOURCE AVAILABLE</span>
          <span class="tag">PINE SCRIPT V5</span>
          <span class="tag">BACKTESTED · DEEEPR AI</span>
        </div>
      </div>
      <div class="sniper-thumb">
        <img src="${SNIPER_IMAGE}" alt="AK Trend Sniper indicator chart screenshot" />
        <span class="sniper-preview-tag">SCREENSHOT PREVIEW</span>
      </div>
    </div>
    <div class="sniper-tabs" role="tablist" aria-label="Indicator sections">
      <button class="sniper-tab" type="button" role="tab" data-tab="overview" aria-selected="true">OVERVIEW</button>
      <button class="sniper-tab" type="button" role="tab" data-tab="source" aria-selected="false">SOURCE CODE</button>
      <button class="sniper-tab" type="button" role="tab" data-tab="performance" aria-selected="false">PERFORMANCE</button>
    </div>
    <div class="sniper-panes">
      <section class="sniper-pane" data-pane="overview" role="tabpanel">
        <figure class="sniper-figure">
          <div class="sniper-figure-frame">
            <img src="${SNIPER_IMAGE}" alt="AK Trend Sniper running on a TradingView candlestick chart" loading="lazy" />
            <span class="sniper-preview-tag">SCREENSHOT PREVIEW</span>
          </div>
          <figcaption>${SNIPER_CAPTION}</figcaption>
        </figure>

        <div class="sniper-block">
          <div class="sniper-block-head"><span class="sniper-letter">A</span><h4>Overview</h4></div>
          <p>AK Trend Sniper is an EMA-based trend-following indicator. It combines an EMA stack, ATR risk levels, ADX trend strength and multi-timeframe alignment without repainting the setup labels. The tracked position and its levels exist inside the indicator only.</p>
          <p class="sniper-muted">Research indicator on TradingView. It does not place orders, connect to a broker or run unattended.</p>
        </div>

        <div class="sniper-block">
          <div class="sniper-block-head"><span class="sniper-letter">B</span><h4>Strategy logic</h4></div>
          <p>The five EMAs are offsets from one base EMA. The base is 20 by default, so the stack runs from 20 to 40. ATR and ADX use the chart timeframe.</p>
          <div class="sniper-settings">
            ${[
              ["EMA 1", "Base EMA · default 20"],
              ["EMA 2", "Base EMA + 5 · default 25"],
              ["EMA 3", "Base EMA + 10 · default 30"],
              ["EMA 4", "Base EMA + 15 · default 35"],
              ["EMA 5", "Base EMA + 20 · default 40"],
              ["ATR length", "14"],
              ["ATR multiplier", "1.5"],
              ["ADX / DI", "14 / 14"],
              ["Higher timeframes", "15m · 1H · 4H · 1D"],
            ]
              .map(([k, v]) => `<div class="sniper-setting"><span>${esc(k)}</span><b>${esc(v)}</b></div>`)
              .join("")}
          </div>
        </div>

        <div class="sniper-block">
          <div class="sniper-block-head"><span class="sniper-letter">C</span><h4>Entry conditions</h4></div>
          <div class="sniper-entry-grid">
            <div class="sniper-entry buy"><span class="sniper-entry-side">BUY</span><p>Price crosses above EMA 1 and closes above EMA 5. No tracked position may be active.</p></div>
            <div class="sniper-entry sell"><span class="sniper-entry-side">SELL</span><p>Price crosses below EMA 1 and closes below EMA 5. No tracked position may be active.</p></div>
          </div>
        </div>

        <div class="sniper-block">
          <div class="sniper-block-head"><span class="sniper-letter">D</span><h4>Risk management</h4></div>
          <p>On a long setup the stop sits below the entry bar low by 1.5 ATR. On a short setup it sits above the entry bar high by 1.5 ATR. Targets step out by whole ATR units from the entry price.</p>
          <div class="sniper-levels">
            <div><span>STOP-LOSS</span><b>${esc("low - ATR × 1.5 (long) · high + ATR × 1.5 (short)")}</b></div>
            <div><span>TP1</span><b>entry ± 1 ATR</b></div>
            <div><span>TP2</span><b>entry ± 2 ATR</b></div>
            <div><span>TP3</span><b>entry ± 3 ATR</b></div>
            <div><span>TP4</span><b>entry ± 4 ATR</b></div>
          </div>
          <p class="sniper-warn">These are indicator-defined price levels. They are not guaranteed exits, and they are not proof of a profitable target.</p>
        </div>

        <div class="sniper-block">
          <div class="sniper-block-head"><span class="sniper-letter">E</span><h4>Multi-timeframe dashboard</h4></div>
          <p>The script requests the trend state on 15m, 1H, 4H and 1D. It counts bull and bear readings and labels alignment as LEANING UP, LEANING DOWN or MIXED. ADX is labelled STRONG, TRENDING or BUILDING, and a note flags chop or a trend conflict.</p>
          <div class="sniper-mtf">
            ${["15M", "1H", "4H", "1D"]
              .map((tf) => `<div><span>${tf}</span><b>▲ BULL · ▼ BEAR · FLAT</b></div>`)
              .join("")}
            <div class="wide"><span>NOTE</span><b>Readings are shown on the chart by Pine. This page is not attached to that chart, so no live reading is shown.</b></div>
          </div>
        </div>

        <div class="sniper-block">
          <div class="sniper-block-head"><span class="sniper-letter">F</span><h4>Trade monitoring</h4></div>
          <p>The indicator tracks one simulated position. It shows state, entry, stop, target progress, bars held and open profit or loss in R units. R is price distance divided by the initial risk.</p>
          <div class="sniper-monitor">
            ${[
              ["STATE", "WAITING"],
              ["ENTRY", "—"],
              ["STOP", "—"],
              ["TARGETS", "— of 4"],
              ["BARS HELD", "—"],
              ["OPEN P/L", "— R"],
            ]
              .map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`)
              .join("")}
          </div>
          <p class="sniper-muted">Placeholder states, not live values. The indicator's internal simulation is not a broker-connected position.</p>
        </div>

        <div class="sniper-block sniper-notes">
          <div class="sniper-block-head"><span class="sniper-letter">!</span><h4>Research notes and limitations</h4></div>
          <ul>
            <li>This is a research project, not a validated product.</li>
            <li>The source is a TradingView Pine Script indicator, not an automated execution bot.</li>
            <li>Trade tracking is simulated inside the indicator, not a broker position.</li>
            <li>Open P/L is shown in R units, not account currency.</li>
            <li>Higher-timeframe readings can change before their candles close.</li>
            <li>Historical chart signals do not guarantee future performance.</li>
            <li>Backtest figures come from a Deeepr AI report on BTCUSDT 15m. They are historical, platform-reported and not independently verified.</li>
          </ul>
        </div>
      </section>

      <section class="sniper-pane" data-pane="source" role="tabpanel" hidden>
        <div data-editor></div>
        <p class="src-note">Complete source as supplied by the author. Line numbers are for reading only. Copy is exact, without truncation.</p>
      </section>

      <section class="sniper-pane" data-pane="performance" role="tabpanel" hidden>
        <div class="sniper-perf">
          <div class="sniper-perf-head">
            <div>
              <div class="label">Performance research</div>
              <h4 data-perf-title>BACKTESTED · HISTORICAL RESULTS</h4>
            </div>
            <div class="sniper-perf-tags">
              <span class="tag green" data-perf-kind>BACKTESTED</span>
              <span class="tag">HISTORICAL RESULTS</span>
              <span class="tag amber">NOT LIVE</span>
            </div>
          </div>
          <p class="sniper-p" data-perf-explain>Historical backtest output from Deeepr AI. Not live trading data. Not independently verified.</p>
          <div class="sniper-config" data-perf-config>
            ${[
              ["symbol", "TRADING SYMBOL"],
              ["timeframe", "TIMEFRAME"],
              ["range", "DATE RANGE"],
              ["capital", "INITIAL CAPITAL"],
              ["costs", "COMMISSION / SLIPPAGE"],
              ["sizing", "POSITION SIZING"],
            ]
              .map(([k, l]) => `<div><span class="label">${l}</span><b data-config="${k}">—</b></div>`)
              .join("")}
          </div>
          <div data-perf-default>${sniperBacktestMarkup(SNIPER_BACKTEST)}</div>
          <div class="sniper-import">
            <label class="btn small primary sniper-file">IMPORT CSV / JSON
              <input type="file" accept=".csv,.json,application/json,text/csv" data-perf-file hidden />
            </label>
            <select class="sniper-select" data-perf-category aria-label="Report category">
              <option value="BACKTESTED">Backtested performance</option>
              <option value="PAPER">Paper-trading performance</option>
              <option value="LIVE VERIFIED">Live verified performance</option>
            </select>
            <button class="btn small" type="button" data-perf-clear hidden>REMOVE REPORT</button>
          </div>
          <p class="import-msg" data-perf-msg></p>
          <div data-perf-results hidden>
            <div class="sniper-kv" data-perf-metrics></div>
            <div class="sniper-perf-split" data-perf-sides></div>
            <div class="equity-wrap sniper-equity"><canvas data-perf-equity></canvas></div>
            <div class="sniper-table-wrap">
              <table class="sniper-table">
                <thead><tr><th>#</th><th>DATE</th><th>SIDE</th><th>P&amp;L</th><th>R</th></tr></thead>
                <tbody data-perf-rows></tbody>
              </table>
            </div>
            <p class="src-note" data-perf-note></p>
          </div>
          <p class="src-note">CSV headers: date,side,pnl with an optional r column. JSON: an array of trade objects, or an object with a trades array and an optional meta object. Categories are stored one at a time and are never combined.</p>
        </div>
      </section>
    </div>`;

  qs(body, "[data-editor]").appendChild(sniperCodeEditor(code));

  const tabs = qsa(body, "[data-tab]");
  const panes = qsa(body, "[data-pane]");
  const selectTab = (name: string) => {
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.getAttribute("data-tab") === name)));
    panes.forEach((p) => {
      (p as HTMLElement).hidden = p.getAttribute("data-pane") !== name;
    });
  };
  tabs.forEach((t) => t.addEventListener("click", () => selectTab(t.getAttribute("data-tab") ?? "overview")));

  /* ---- performance import ---- */
  const fileInput = qs<HTMLInputElement>(body, "[data-perf-file]");
  const kindSelect = qs<HTMLSelectElement>(body, "[data-perf-category]");
  const msg = qs<HTMLElement>(body, "[data-perf-msg]");
  const results = qs<HTMLElement>(body, "[data-perf-results]");
  const clearBtn = qs<HTMLButtonElement>(body, "[data-perf-clear]");
  const title = qs<HTMLElement>(body, "[data-perf-title]");
  const kindBadge = qs<HTMLElement>(body, "[data-perf-kind]");
  const explain = qs<HTMLElement>(body, "[data-perf-explain]");

  const configValue = (key: string, fallback: string) => {
    const node = body.querySelector(`[data-config="${key}"]`);
    if (node) node.textContent = fallback;
  };

  const defaultNode = qs<HTMLElement>(body, "[data-perf-default]");
  const defaultExplain =
    "Historical backtest output from Deeepr AI. Not live trading data. Not independently verified.";
  const defaultConfig: Record<string, string> = {
    symbol: SNIPER_BACKTEST.instrument,
    timeframe: SNIPER_BACKTEST.timeframe,
    range: "Not supplied in report",
    capital: "$10,000",
    costs: "Not supplied in report",
    sizing: "Not supplied in report",
  };
  const showDefaultReport = () => {
    results.hidden = true;
    defaultNode.hidden = false;
    clearBtn.hidden = true;
    title.textContent = "BACKTESTED · HISTORICAL RESULTS";
    kindBadge.textContent = "BACKTESTED";
    explain.textContent = defaultExplain;
    Object.entries(defaultConfig).forEach(([k, v]) => configValue(k, v));
  };
  showDefaultReport();

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 2_000_000) {
      msg.className = "import-msg err";
      msg.textContent = "REPORT REJECTED · maximum file size is 2 MB.";
      return;
    }
    const parsed = parseSniperTrades(await file.text(), file.name);
    if (!parsed.ok) {
      msg.className = "import-msg err";
      msg.textContent = `REPORT REJECTED · ${parsed.error}`;
      return;
    }
    const trades = parsed.trades;
    const n = trades.length;
    let net = 0;
    let gp = 0;
    let gl = 0;
    let wins = 0;
    let longs = 0;
    let shorts = 0;
    let longNet = 0;
    let shortNet = 0;
    let rSum = 0;
    let rCount = 0;
    const curve: number[] = [];
    let peak = 0;
    let maxDd = 0;
    for (const t of trades) {
      net += t.pnl;
      curve.push(net);
      if (t.pnl > 0) {
        wins++;
        gp += t.pnl;
      } else if (t.pnl < 0) gl += Math.abs(t.pnl);
      if (t.side === "long") {
        longs++;
        longNet += t.pnl;
      } else {
        shorts++;
        shortNet += t.pnl;
      }
      if (t.r !== null) {
        rSum += t.r;
        rCount++;
      }
      peak = Math.max(peak, net);
      maxDd = Math.max(maxDd, peak - net);
    }
    const pf = gl ? gp / gl : gp > 0 ? Infinity : 0;
    const avgR = rCount === n ? rSum / n : null;
    const metrics = [
      ["NET PROFIT", net.toFixed(2)],
      ["WIN RATE", `${((wins / n) * 100).toFixed(1)}%`],
      ["PROFIT FACTOR", Number.isFinite(pf) ? pf.toFixed(2) : "∞"],
      ["MAX DRAWDOWN", maxDd.toFixed(2)],
      ["TOTAL TRADES", String(n)],
      ["AVG R / TRADE", avgR === null ? "—" : avgR.toFixed(2)],
      ["LONG", `${longs} · ${longNet.toFixed(2)}`],
      ["SHORT", `${shorts} · ${shortNet.toFixed(2)}`],
    ];
    qs<HTMLElement>(body, "[data-perf-metrics]").innerHTML = metrics
      .map(([label, value]) => `<div class="kv-cell"><span class="label">${label}</span><b>${value}</b></div>`)
      .join("");
    qs<HTMLElement>(body, "[data-perf-sides]").innerHTML = `
      <div><span class="label">LONG PERFORMANCE</span><b>${longs} trades · ${longNet.toFixed(2)} P&amp;L</b></div>
      <div><span class="label">SHORT PERFORMANCE</span><b>${shorts} trades · ${shortNet.toFixed(2)} P&amp;L</b></div>`;
    qs<HTMLElement>(body, "[data-perf-rows]").innerHTML = trades
      .slice(0, 100)
      .map(
        (t, i) =>
          `<tr><td>${i + 1}</td><td>${esc(t.date)}</td><td class="${t.side}">${t.side.toUpperCase()}</td><td class="${t.pnl >= 0 ? "up" : "down"}">${t.pnl.toFixed(2)}</td><td>${t.r === null ? "—" : t.r.toFixed(2)}</td></tr>`,
      )
      .join("");

    const meta = parsed.meta;
    const metaText = (key: string) => {
      const v = meta[key];
      return v === undefined || v === null || v === "" ? "—" : String(v);
    };
    configValue("symbol", metaText("symbol"));
    configValue("timeframe", metaText("timeframe"));
    const from = metaText("from");
    const to = metaText("to");
    configValue("range", from === "—" && to === "—" ? "—" : `${from} → ${to}`);
    configValue("capital", metaText("capital"));
    configValue(
      "costs",
      metaText("commission") === "—" && metaText("slippage") === "—"
        ? "—"
        : `${metaText("commission")} / ${metaText("slippage")}`,
    );
    configValue("sizing", metaText("sizing"));

    const kind = kindSelect.value;
    title.textContent = `IMPORTED REPORT · ${kind}`;
    kindBadge.textContent = kind;
    explain.textContent = `File-provided figures from ${file.name}. This is ${kind.toLowerCase()} data only. It is not combined with any other category and is not a live signal.`;
    qs<HTMLElement>(body, "[data-perf-note]").textContent =
      `SOURCE: ${file.name} · ${n} file-provided trades · ${kind} · no values estimated.`;
    results.hidden = false;
    defaultNode.hidden = true;
    clearBtn.hidden = false;
    msg.className = "import-msg ok";
    msg.textContent = `REPORT ACCEPTED · ${n} trades · ${kind}`;
    drawSeries(qs<HTMLCanvasElement>(body, "[data-perf-equity]"), curve, "#00e676", false);
    fileInput.value = "";
  });

  clearBtn.addEventListener("click", () => {
    showDefaultReport();
    msg.textContent = "IMPORTED REPORT REMOVED · SHOWING THE PUBLISHED DEEEPR AI BACKTEST";
    msg.className = "import-msg";
    fileInput.value = "";
  });

  openModal({
    title: "AK Trend Sniper — v0.9",
    kicker: "Indicator lab / complete profile",
    wide: true,
    body,
  });
}

/* ------------------------------------------------------------------ */
/* data state chip                                                     */
/* ------------------------------------------------------------------ */

function paintState(node: HTMLElement, snap: MarketSnapshot): void {
  node.className = `data-state ${snap.state}`;
  node.innerHTML = `<i></i>${STATE_LABEL[snap.state]}`;
  node.title = STATE_NOTE[snap.state];
}

function stateNote(snap: MarketSnapshot): string {
  if (snap.symbol === "XAUUSD") {
    return snap.state === "live"
      ? "Gold spot is live from gold-api. Candle history needs a licensed gold feed: the chart only uses ticks observed in this session."
      : "No gold feed reachable. XAUUSD is left empty rather than filled with crypto prices.";
  }
  if (snap.state === "simulated") {
    return "No market provider was reachable. The chart shows SIMULATED demo candles from an internal generator — not market data.";
  }
  if (snap.state === "disconnected") {
    return "Data connection lost. Last known candles are kept for context. No live price is claimed.";
  }
  if (snap.state === "historical") {
    return "Real candles loaded from the provider. No live stream is attached, so prices are not current.";
  }
  return "Genuine current market data from the named provider.";
}

/* ------------------------------------------------------------------ */
/* monitor contents                                                    */
/* ------------------------------------------------------------------ */

function marketMonitor(host: HTMLElement): () => void {
  host.innerHTML = `
    <div class="m-top">
      <div><span class="m-title">MARKET TERMINAL</span> <span style="color:#5c6662">/ BTCUSDT · 1H</span></div>
      <div class="live"><i></i><span data-state>CONNECTING</span></div>
    </div>
    <div class="m-body">
      <div class="m-chart-label">BTCUSDT</div>
      <div class="m-chart-sub">EMA 21 / 55 / 200 · VOLUME · MARKET STRUCTURE</div>
    </div>
    <div class="m-ticker">
      <span>PRICE <b data-price>—</b></span>
      <span>CHANGE <b data-chg>—</b></span>
      <span>SOURCE <b data-src>—</b></span>
      <span>TF <b>1H</b></span>
    </div>`;
  const chart = new MarketChart(qs(host, ".m-body"), { mini: true });
  const stateNode = qs<HTMLElement>(host, "[data-state]");
  const priceNode = qs<HTMLElement>(host, "[data-price]");
  const chgNode = qs<HTMLElement>(host, "[data-chg]");
  const srcNode = qs<HTMLElement>(host, "[data-src]");
  const feed = getFeed("BTCUSDT");
  const unsub = feed.on((snap) => {
    chart.setSnapshot(snap);
    priceNode.textContent = snap.updated ? fmtPrice(snap.price, snap.symbol) : "—";
    chgNode.textContent = snap.updated ? `${snap.changePct >= 0 ? "+" : ""}${snap.changePct.toFixed(2)}%` : "—";
    srcNode.textContent = snap.source;
    if (snap.state === "live") stateNode.textContent = "LIVE";
    else stateNode.textContent = STATE_LABEL[snap.state];
  });
  return () => {
    unsub();
    chart.destroy();
  };
}

function strategyMonitor(host: HTMLElement): () => void {
  host.innerHTML = `
    <div class="m-top">
      <div><span class="m-title">AK TREND SNIPER</span> <span style="color:#5c6662">/ v0.9 · PINE V5</span></div>
      <div class="m-badge">SCREENSHOT PREVIEW</div>
    </div>
    <div class="m-shot">
      <img src="${SNIPER_IMAGE}" alt="AK Trend Sniper indicator running on a TradingView chart" />
      <span class="m-shot-reflection" aria-hidden="true"></span>
    </div>
    <div class="m-stats">
      <span>SOURCE <b>TRADINGVIEW</b></span>
      <span>STATE <b>SCREENSHOT PREVIEW</b></span>
      <span>LANG <b>PINE V5</b></span>
    </div>`;
  return () => undefined;
}

function researchMonitor(host: HTMLElement): () => void {
  host.innerHTML = `
    <div class="m-top">
      <div><span class="m-title">QUANTITATIVE RESEARCH</span> <span style="color:#5c6662">/ BACKTEST WORKSPACE</span></div>
      <div style="color:#5c6662;font-size:12px">EMPTY STATE</div>
    </div>
    <div class="m-body"><canvas data-canvas width="1280" height="600"></canvas></div>
    <div class="m-stats">
      <span>VERIFIED REPORT <b style="color:#ffb74d">NONE</b></span>
      <span>EQUITY CURVE <b>—</b></span>
      <span>DRAWDOWN <b>—</b></span>
    </div>`;
  const canvas = qs<HTMLCanvasElement>(host, "[data-canvas]");
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#060808";
    ctx.fillRect(0, 0, 1280, 600);
    ctx.strokeStyle = "rgba(191,197,202,0.08)";
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(40, (600 / 8) * i);
      ctx.lineTo(1240, (600 / 8) * i);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo((1280 / 8) * i, 40);
      ctx.lineTo((1280 / 8) * i, 560);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(191,197,202,0.18)";
    ctx.setLineDash([5, 7]);
    ctx.strokeRect(40, 40, 1200, 520);
    ctx.setLineDash([]);
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 46px 'Space Grotesk', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("AWAITING VERIFIED BACKTEST", 640, 290);
    ctx.fillStyle = "#7d868a";
    ctx.font = "400 22px 'JetBrains Mono', monospace";
    ctx.fillText("NO CURVE IS DRAWN WITHOUT AN IMPORTED REPORT", 640, 336);
    ctx.fillStyle = "#00e676";
    ctx.font = "500 18px 'JetBrains Mono', monospace";
    ctx.fillText("PERFORMANCE LAB · CSV IMPORT READY", 640, 500);
    ctx.textAlign = "left";
  }
  return () => undefined;
}

/* ------------------------------------------------------------------ */
/* monitor inspection                                                  */
/* ------------------------------------------------------------------ */

type InspectBuild = { node: HTMLElement; cleanup: () => void };

let closeActiveInspection: (() => void) | null = null;

const INSPECT_SPECS: Record<MonitorId, { kicker: string; title: string; note: string }> = {
  market: {
    kicker: "Monitor 01 / Market terminal",
    title: "BTCUSDT market terminal",
    note: "Candlesticks, EMA overlays and live price levels.",
  },
  strategy: {
    kicker: "Monitor 02 / Indicator screen",
    title: "AK Trend Sniper — screen preview",
    note: "Real TradingView screenshot. Not live market data.",
  },
  research: {
    kicker: "Monitor 03 / Quantitative research",
    title: "Market analytics",
    note: "Current market metrics and indicator panels. No performance is claimed.",
  },
};

/** Real market statistics only. Nothing here is a strategy performance claim. */
function paintInspectMetrics(snap: MarketSnapshot, kv: HTMLElement): void {
  const candles = snap.candles;
  const last = candles[candles.length - 1];
  const recent = candles.slice(-30);
  let hi = NaN;
  let lo = NaN;
  if (recent.length) {
    hi = Math.max(...recent.map((c) => c.h));
    lo = Math.min(...recent.map((c) => c.l));
  }
  const rsiSeries = rsi(candles.map((c) => c.c), 14);
  const atrSeries = atr(candles, 14);
  const lastRsi = rsiSeries[rsiSeries.length - 1];
  const lastAtr = atrSeries[atrSeries.length - 1];
  const change =
    candles.length > 24 && snap.updated
      ? (snap.price / candles[candles.length - 25].c - 1) * 100
      : snap.changePct;
  const cells: { label: string; value: string; cls?: string }[] = [
    { label: "HIGH · 30 BAR", value: Number.isFinite(hi) ? fmtPrice(hi, snap.symbol) : "—" },
    { label: "LOW · 30 BAR", value: Number.isFinite(lo) ? fmtPrice(lo, snap.symbol) : "—" },
    {
      label: "RANGE · 30 BAR",
      value: Number.isFinite(hi) && Number.isFinite(lo) && lo ? `${(((hi - lo) / lo) * 100).toFixed(2)}%` : "—",
    },
    { label: "ATR · 14", value: Number.isFinite(lastAtr) ? fmtPrice(lastAtr, snap.symbol) : "—" },
    { label: "RSI · 14", value: Number.isFinite(lastRsi) ? lastRsi.toFixed(1) : "—" },
    { label: "VOLUME · LAST", value: last ? fmtCompact(last.v) : "—" },
    {
      label: "CHANGE · 24 BAR",
      value: snap.updated ? `${change >= 0 ? "+" : ""}${change.toFixed(2)}%` : "—",
      cls: snap.updated ? (change >= 0 ? "up" : "down") : undefined,
    },
  ];
  kv.innerHTML = cells
    .map(
      (c) =>
        `<div class="kv-cell"><span class="label">${esc(c.label)}</span><b class="${c.cls ?? ""}">${esc(c.value)}</b></div>`,
    )
    .join("");
}

function marketInspection(): InspectBuild {
  const wrap = document.createElement("div");
  wrap.className = "inspect-content";
  wrap.innerHTML = `
    <div class="inspect-row">
      <div>
        <div class="label">Working instrument</div>
        <div class="inspect-symbol" data-title>BTCUSDT · 1H</div>
        <div class="meta-row" style="margin-top:10px">
          <span class="tag green">EMA 21 / 55 / 200</span>
          <span class="tag">VOLUME</span>
          <span class="tag">MARKET STRUCTURE</span>
        </div>
      </div>
      <div class="price-block">
        <div class="price-now" data-price>—</div>
        <div class="price-chg" data-chg>—</div>
        <div class="data-state disconnected" data-state style="margin-top:8px"><i></i>CONNECTING</div>
      </div>
    </div>
    <div class="inspect-chart-block">
      <div class="inspect-legend">
        <span class="lg up">EMA 21</span><span class="lg">EMA 55</span>
        <span class="lg dim">EMA 200</span><span class="lg up">LAST PRICE</span>
      </div>
      <div class="chart-wrap inspect-chart" data-chart></div>
    </div>
    <div class="inspect-row inspect-row-end">
      <div class="chips" data-tf>
        <button class="chip" type="button" data-tf-btn="15m" aria-pressed="false">15M</button>
        <button class="chip" type="button" data-tf-btn="1h" aria-pressed="true">1H</button>
        <button class="chip" type="button" data-tf-btn="4h" aria-pressed="false">4H</button>
        <button class="chip" type="button" data-tf-btn="1d" aria-pressed="false">1D</button>
      </div>
      <span class="inspect-hint">SCROLL INSIDE THE CHART TO SHOW MORE CANDLES</span>
    </div>
    <div class="inspect-kv" data-kv></div>
    <p class="src-note" data-src></p>`;
  const chart = new MarketChart(qs<HTMLElement>(wrap, "[data-chart]"), { contrast: true });
  const title = qs<HTMLElement>(wrap, "[data-title]");
  const price = qs<HTMLElement>(wrap, "[data-price]");
  const chg = qs<HTMLElement>(wrap, "[data-chg]");
  const state = qs<HTMLElement>(wrap, "[data-state]");
  const kv = qs<HTMLElement>(wrap, "[data-kv]");
  const src = qs<HTMLElement>(wrap, "[data-src]");
  const feed = getFeed("BTCUSDT");
  const unsub = feed.on((snap) => {
    chart.setSnapshot(snap);
    title.textContent = `${snap.symbol} · ${snap.timeframe.toUpperCase()}`;
    price.textContent = snap.updated ? fmtPrice(snap.price, snap.symbol) : "—";
    chg.textContent = snap.updated
      ? `${snap.changePct >= 0 ? "+" : ""}${snap.changePct.toFixed(2)}%`
      : "—";
    chg.className = `price-chg ${snap.changePct >= 0 ? "up" : "down"}`;
    paintState(state, snap);
    paintInspectMetrics(snap, kv);
    src.textContent = `SOURCE: ${snap.source} · ${stateNote(snap)}`;
  });
  qsa(wrap, "[data-tf] [data-tf-btn]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const tf = chip.getAttribute("data-tf-btn") as Timeframe | null;
      if (!tf) return;
      qsa(wrap, "[data-tf-btn]").forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      feed.setTimeframe(tf);
    });
  });
  return { node: wrap, cleanup: () => { unsub(); chart.destroy(); } };
}

function strategyInspection(): InspectBuild {
  const wrap = document.createElement("div");
  wrap.className = "inspect-content";
  wrap.innerHTML = `
    <div class="inspect-row">
      <div>
        <div class="label">Monitor 02 / Indicator screen</div>
        <div class="inspect-symbol">AK TREND SNIPER <span class="green">v0.9</span></div>
        <div class="meta-row" style="margin-top:10px">
          <span class="tag green">RESEARCH</span><span class="tag">PINE SCRIPT V5</span>
          <span class="tag amber">SCREENSHOT PREVIEW</span>
        </div>
      </div>
      <button class="btn small primary" type="button" data-profile>OPEN INDICATOR PROFILE</button>
    </div>
    <div class="sniper-figure-frame inspect-shot">
      <img src="${SNIPER_IMAGE}" alt="AK Trend Sniper indicator running on a TradingView chart" />
      <span class="sniper-preview-tag">SCREENSHOT PREVIEW</span>
    </div>
    <p class="sniper-caption">${SNIPER_CAPTION}</p>
    <p class="src-note">Actual TradingView screenshot supplied by the author. It is not live market data and not a verified backtest.</p>`;
  qs(wrap, "[data-profile]").addEventListener("click", () => {
    closeActiveInspection?.();
    window.setTimeout(() => openTrendSniperDetail(), 160);
  });
  return { node: wrap, cleanup: () => undefined };
}

function researchInspection(): InspectBuild {
  const wrap = document.createElement("div");
  wrap.className = "inspect-content";
  wrap.innerHTML = `
    <div class="inspect-row">
      <div>
        <div class="label">Backtest workspace / analytics</div>
        <div class="inspect-symbol" data-title>BTCUSDT · MARKET ANALYTICS</div>
        <div class="meta-row" style="margin-top:10px">
          <span class="tag green">REAL MARKET DATA</span><span class="tag">INDICATORS</span>
        </div>
      </div>
      <div class="price-block">
        <div class="price-now" data-price>—</div>
        <div class="data-state disconnected" data-state style="margin-top:8px"><i></i>CONNECTING</div>
      </div>
    </div>
    <div class="inspect-kv" data-kv></div>
    <div class="inspect-row inspect-row-end">
      <div class="chips" data-sub>
        <button class="chip" type="button" data-sub-btn="rsi" aria-pressed="true">RSI 14</button>
        <button class="chip" type="button" data-sub-btn="macd" aria-pressed="false">MACD</button>
        <button class="chip" type="button" data-sub-btn="atr" aria-pressed="false">ATR 14</button>
      </div>
      <span class="inspect-hint">INDICATOR PANEL</span>
    </div>
    <div class="chart-wrap inspect-chart" data-chart></div>
    <p class="src-note" data-src></p>
    <div class="inspect-empty">
      <div>
        <h3>NO VERIFIED BACKTEST</h3>
        <p>Equity curves, drawdown and strategy statistics appear only after a verified report is imported. The panel above shows current market analytics.</p>
      </div>
      <button class="btn small" type="button" data-lab>OPEN PERFORMANCE LAB</button>
    </div>`;
  const chart = new MarketChart(qs<HTMLElement>(wrap, "[data-chart]"), { sub: "rsi", contrast: true });
  const title = qs<HTMLElement>(wrap, "[data-title]");
  const price = qs<HTMLElement>(wrap, "[data-price]");
  const state = qs<HTMLElement>(wrap, "[data-state]");
  const kv = qs<HTMLElement>(wrap, "[data-kv]");
  const src = qs<HTMLElement>(wrap, "[data-src]");
  const feed = getFeed("BTCUSDT");
  const unsub = feed.on((snap) => {
    chart.setSnapshot(snap);
    title.textContent = `${snap.symbol} · MARKET ANALYTICS`;
    price.textContent = snap.updated ? fmtPrice(snap.price, snap.symbol) : "—";
    paintState(state, snap);
    paintInspectMetrics(snap, kv);
    src.textContent = `SOURCE: ${snap.source} · ${stateNote(snap)}`;
  });
  qsa(wrap, "[data-sub] [data-sub-btn]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const sub = chip.getAttribute("data-sub-btn") as SubPanel | null;
      if (!sub) return;
      qsa(wrap, "[data-sub-btn]").forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      chart.setSub(sub);
    });
  });
  qs(wrap, "[data-lab]").addEventListener("click", () => {
    closeActiveInspection?.();
    window.setTimeout(() => {
      document.getElementById("performance")?.scrollIntoView({ behavior: "smooth" });
    }, 120);
  });
  return { node: wrap, cleanup: () => { unsub(); chart.destroy(); } };
}

function openInspection(id: MonitorId): void {
  closeActiveInspection?.();
  const spec = INSPECT_SPECS[id];
  const built = id === "market" ? marketInspection() : id === "strategy" ? strategyInspection() : researchInspection();
  const prevFocus = document.activeElement as HTMLElement | null;

  const overlay = document.createElement("div");
  overlay.className = "inspect";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", spec.title);
  overlay.innerHTML = `
    <div class="inspect-shell">
      <div class="inspect-bar">
        <div class="inspect-id">
          <div class="label">${esc(spec.kicker)}</div>
          <h3>${esc(spec.title)}</h3>
        </div>
        <div class="inspect-tools">
          <div class="zoom-group" role="group" aria-label="Zoom controls">
            <button class="inspect-icon" type="button" data-zoom-out aria-label="Zoom out">−</button>
            <button class="inspect-pct" type="button" data-zoom-pct data-zoom-fit aria-label="Zoom to 100%">100%</button>
            <button class="inspect-icon" type="button" data-zoom-in aria-label="Zoom in">+</button>
          </div>
          <button class="inspect-close" type="button" data-close aria-label="Close monitor view">CLOSE <span aria-hidden="true">×</span></button>
        </div>
      </div>
      <div class="inspect-viewport" data-viewport></div>
      <div class="inspect-foot"><span>${esc(spec.note)}</span><span>PINCH OR + / − TO ZOOM · ESC CLOSES</span></div>
    </div>`;
  const viewport = qs<HTMLElement>(overlay, "[data-viewport]");
  const stage = document.createElement("div");
  stage.className = "inspect-stage";
  stage.appendChild(built.node);
  viewport.appendChild(stage);
  document.body.appendChild(overlay);
  document.body.classList.add("is-locked");

  const pct = qs<HTMLElement>(overlay, "[data-zoom-pct]");
  let scale = 1;
  let tx = 0;
  let ty = 0;

  const apply = (animate = false): void => {
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    const minX = Math.min(0, vw - stage.offsetWidth * scale);
    const minY = Math.min(0, vh - stage.offsetHeight * scale);
    tx = Math.max(minX, Math.min(0, tx));
    ty = Math.max(minY, Math.min(0, ty));
    stage.style.transition = animate ? "transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)" : "none";
    stage.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
    pct.textContent = `${Math.round(scale * 100)}%`;
    overlay.classList.toggle("is-zoomed", scale > 1.001);
  };

  const zoomAt = (next: number, cx: number, cy: number, animate = false): void => {
    const target = Math.max(1, Math.min(4, next));
    if (Math.abs(target - scale) < 0.001) return;
    const ratio = target / scale;
    const scrollTop = viewport.scrollTop;
    tx = cx - (cx - tx) * ratio;
    ty = cy - (cy + scrollTop - ty) * ratio;
    scale = target;
    viewport.scrollTop = 0;
    apply(animate);
  };

  const center = () => ({ x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 });
  qs(overlay, "[data-zoom-in]").addEventListener("click", () => {
    const c = center();
    zoomAt(scale * 1.35, c.x, c.y, true);
  });
  qs(overlay, "[data-zoom-out]").addEventListener("click", () => {
    const c = center();
    zoomAt(scale / 1.35, c.x, c.y, true);
  });
  qs(overlay, "[data-zoom-fit]").addEventListener("click", () => {
    scale = 1;
    tx = 0;
    ty = 0;
    viewport.scrollTop = 0;
    apply(true);
  });

  viewport.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = viewport.getBoundingClientRect();
      zoomAt(scale * (e.deltaY > 0 ? 0.9 : 1.1), e.clientX - r.left, e.clientY - r.top, false);
    },
    { passive: false },
  );

  type Pinch = { dist: number; scale: number; tx: number; ty: number; scrollTop: number };
  type Pan = { x: number; y: number; tx: number; ty: number };
  let pinch: Pinch | null = null;
  let pan: Pan | null = null;

  const touchPoint = (a: Touch, b: Touch) => {
    const r = viewport.getBoundingClientRect();
    return {
      cx: (a.clientX + b.clientX) / 2 - r.left,
      cy: (a.clientY + b.clientY) / 2 - r.top,
      dist: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    };
  };

  viewport.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        pan = null;
        pinch = { ...touchPoint(e.touches[0], e.touches[1]), scale, tx, ty, scrollTop: viewport.scrollTop };
      } else if (e.touches.length === 1 && scale > 1.001) {
        pan = { x: e.touches[0].clientX, y: e.touches[0].clientY, tx, ty };
      }
    },
    { passive: false },
  );

  viewport.addEventListener(
    "touchmove",
    (e) => {
      if (pinch && e.touches.length === 2) {
        e.preventDefault();
        const point = touchPoint(e.touches[0], e.touches[1]);
        const target = Math.max(1, Math.min(4, (pinch.scale * point.dist) / pinch.dist));
        const ratio = target / pinch.scale;
        tx = point.cx - (point.cx - pinch.tx) * ratio;
        ty = point.cy - (point.cy + pinch.scrollTop - pinch.ty) * ratio;
        scale = target;
        viewport.scrollTop = 0;
        apply(false);
      } else if (pan && e.touches.length === 1) {
        e.preventDefault();
        tx = pan.tx + (e.touches[0].clientX - pan.x);
        ty = pan.ty + (e.touches[0].clientY - pan.y);
        apply(false);
      }
    },
    { passive: false },
  );

  const endTouch = (e: TouchEvent): void => {
    if (e.touches.length === 0) {
      pinch = null;
      pan = null;
    } else if (e.touches.length === 1) {
      pinch = null;
      if (scale > 1.001) pan = { x: e.touches[0].clientX, y: e.touches[0].clientY, tx, ty };
    }
  };
  viewport.addEventListener("touchend", endTouch);
  viewport.addEventListener("touchcancel", endTouch);

  let mousePan: Pan | null = null;
  viewport.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || scale <= 1.001) return;
    if ((e.target as Element).closest("canvas")) return;
    mousePan = { x: e.clientX, y: e.clientY, tx, ty };
    viewport.setPointerCapture(e.pointerId);
  });
  viewport.addEventListener("pointermove", (e) => {
    if (!mousePan) return;
    tx = mousePan.tx + (e.clientX - mousePan.x);
    ty = mousePan.ty + (e.clientY - mousePan.y);
    apply(false);
  });
  const endMousePan = (): void => {
    mousePan = null;
  };
  viewport.addEventListener("pointerup", endMousePan);
  viewport.addEventListener("pointercancel", endMousePan);

  let closed = false;
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") close();
  };
  const close = (): void => {
    if (closed) return;
    closed = true;
    overlay.classList.remove("open");
    document.body.classList.remove("is-locked");
    document.removeEventListener("keydown", onKey);
    built.cleanup();
    closeActiveInspection = null;
    window.setTimeout(() => overlay.remove(), 260);
    prevFocus?.focus?.();
  };
  closeActiveInspection = close;
  document.addEventListener("keydown", onKey);
  qs(overlay, "[data-close]").addEventListener("click", close);

  requestAnimationFrame(() => {
    overlay.classList.add("open");
    (qs(overlay, "[data-close]") as HTMLElement).focus();
  });
}

/* ------------------------------------------------------------------ */
/* section markup                                                      */
/* ------------------------------------------------------------------ */

function homeSection(): string {
  return `
  <section class="section" id="home" data-idx="0" aria-labelledby="home-title">
    <div class="section-inner">
      <div class="col">
        <div class="eyebrow">Independent trading &amp; strategy research</div>
        <h1 class="hero-title" id="home-title"><span>${HERO.title[0]}</span><span class="l2">${HERO.title[1]}</span></h1>
        <div class="hero-tag">${HERO.lines[0]}<br />${HERO.lines[1]}</div>
        <p class="hero-copy">“${HERO.quote}”</p>
        <div class="hero-actions">
          <a class="btn access-btn" href="https://akdeeper.freebuff.app/dashboard">GET ACCESS <span class="arrow" aria-hidden="true">↗</span></a>
          <a class="btn primary" href="#journey">Explore my journey <span aria-hidden="true">→</span></a>
          <a class="btn" href="#strategy">Enter strategy lab</a>
        </div>
        <div class="meta-row">
          <span class="tag green">3D workstation</span>
          <span class="tag">Live market data</span>
          <span class="tag">Strategy engineering</span>
          <span class="tag">Quant research</span>
        </div>
        <p class="hero-hint">Tap a monitor screen to open its workspace</p>
      </div>
    </div>
    <div class="scroll-indicator" aria-hidden="true"><span>Scroll</span><i></i></div>
  </section>`;
}

function journeySection(): string {
  return `
  <section class="section" id="journey" data-idx="1" aria-labelledby="journey-title">
    <div class="section-inner">
      <div class="col">
        <div class="eyebrow">01 / Trading journey</div>
        <h2 class="section-title" id="journey-title">Five stages.<br /><em>One process.</em></h2>
        <p class="lede">
          The path from first charts to quantitative experiments. This is a sequence of learning
          stages, not a record of achievements. Dates are intentionally left out.
        </p>
        <div class="journey-list" id="journey-list">
          ${JOURNEY.map(
            (s, i) => `
            <button class="journey-item" type="button" data-stage="${i}">
              <span class="journey-num">${s.n}</span>
              <span><span class="journey-name">${esc(s.title)}</span><span class="journey-sub">${esc(s.sub)}</span></span>
              <span class="journey-arrow" aria-hidden="true">→</span>
            </button>`,
          ).join("")}
        </div>
      </div>
    </div>
  </section>`;
}

function strategySection(): string {
  return `
  <section class="section" id="strategy" data-idx="2" aria-labelledby="strategy-title">
    <div class="section-inner">
      <div class="panel">
        <div class="lab-head">
          <div>
            <div class="eyebrow">02 / Strategy lab</div>
            <h2 class="strategy-name" id="strategy-title">${STRATEGY.name} <span class="green">${STRATEGY.version}</span></h2>
            <p class="lede" style="margin-top:12px">${esc(STRATEGY.summary)}</p>
            <div class="meta-row">
              <span class="tag">${STRATEGY.instrument}</span>
              <span class="tag">${STRATEGY.timeframe}</span>
              <span class="tag amber">${STRATEGY.status}</span>
              <span class="tag">Pine v5</span>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn small" type="button" data-expand>FULL-SCREEN CODE</button>
            <button class="btn small primary" type="button" data-copy-full>COPY SOURCE</button>
          </div>
        </div>

        <div class="strategy-grid">
          <div data-code-host></div>
          <div>
            <div class="label">Entry &amp; exit logic</div>
            <div class="logic-list">
              <div class="logic-item">
                <b>Long entry</b>
                <span>${STRATEGY.longLogic.map(esc).join(" ")}</span>
              </div>
              <div class="logic-item">
                <b>Short entry</b>
                <span>${STRATEGY.shortLogic.map(esc).join(" ")}</span>
              </div>
              <div class="logic-item">
                <b>Exit</b>
                <span>${STRATEGY.exitLogic.map(esc).join(" ")}</span>
              </div>
              <div class="logic-item">
                <b>Risk management</b>
                <span>${esc(STRATEGY.risk)}</span>
              </div>
            </div>
            <div class="flow" aria-label="Strategy flow">
              ${STRATEGY.flow.map((f) => `<span>${f}</span>`).join("<i aria-hidden='true'>→</i>")}
            </div>
          </div>
        </div>

        <div class="hr"></div>
        <div class="grid-2">
          <div>
            <div class="label">Development notes</div>
            <p style="margin-top:8px;font-size:13px;line-height:1.75">${esc(STRATEGY.notes)}</p>
            <div style="margin-top:14px" data-acc></div>
          </div>
          <div>
            <div class="label">Version history</div>
            <div class="versions">
              ${STRATEGY.versions
                .map((v) => `<div><b>${v.v}</b> — ${esc(v.note)} <span class="muted">(${v.state})</span></div>`)
                .join("")}
            </div>
            <div class="empty-state" style="margin-top:16px;padding:18px">
              <h3 style="font-size:14px">${esc(STRATEGY.validation)}</h3>
              <p style="font-size:12px;margin-top:6px">No return, win rate or drawdown is published for this build.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

function indicatorStatusClass(s: IndicatorStatus): string {
  return s === "research" ? "green" : s === "experimental" ? "amber" : "";
}

function indicatorsSection(): string {
  return `
  <section class="section" id="indicators" data-idx="3" aria-labelledby="indicators-title">
    <div class="section-inner">
      <div class="panel">
        <div class="eyebrow">03 / Indicator lab</div>
        <h2 class="section-title" id="indicators-title">Tools under <em>test.</em></h2>
        <p class="lede">
          Every indicator here is a research question with a version number. The previews are
          illustrative shape studies, not live prices.
        </p>
        <div class="ind-grid">
          ${INDICATORS.map(
            (ind, i) => `
            <button class="card card-hover ind-card" type="button" data-ind="${i}">
              <span class="ind-top">
                <span class="ind-name">${esc(ind.name)}</span>
                <span class="ind-ver">${esc(ind.version)}</span>
              </span>
              ${ind.category ? `<span class="ind-category">${esc(ind.category)}</span>` : ""}
              ${
                ind.image
                  ? `<span class="ind-thumb"><img src="${ind.image}" alt="${esc(ind.name)} chart preview" loading="lazy" /><span class="ind-thumb-tag">${esc(ind.imageTag ?? "SCREENSHOT PREVIEW")}</span></span>`
                  : `<canvas class="ind-canvas" data-preview="${ind.preview}" data-seed="${i + 1}" aria-hidden="true"></canvas>`
              }
              <span class="ind-desc">${esc(ind.desc)}</span>
              <span class="ind-tags"><span class="tag ${indicatorStatusClass(ind.status)}">${ind.category ? ind.status.toUpperCase() : ind.status}</span>
              <span class="tag">${ind.code ? (ind.category ? "SOURCE AVAILABLE" : "source available") : "source pending"}</span>
              ${ind.language ? `<span class="tag">${esc(ind.language)}</span>` : ""}</span>
              <span class="ind-view">VIEW DETAILS <span aria-hidden="true">→</span></span>
            </button>`,
          ).join("")}
        </div>
      </div>
    </div>
  </section>`;
}

function marketSection(): string {
  return `
  <section class="section" id="market" data-idx="4" aria-labelledby="market-title">
    <div class="section-inner">
      <div class="panel">
        <div class="eyebrow">04 / Market studio</div>
        <h2 class="section-title" id="market-title">Read the market. <em>Then test it.</em></h2>
        <p class="lede">
          Candles, structure, momentum and volatility from real providers. Data state is always
          stated: LIVE, HISTORICAL, SIMULATED or DISCONNECTED.
        </p>

        <div class="market-shell" style="margin-top:22px">
          <div class="market-top">
            <div class="symbol-tabs" role="tablist" aria-label="Instrument" data-symbols></div>
            <div class="price-block">
              <div data-state class="data-state disconnected"><i></i>CONNECTING</div>
              <div class="price-now" data-price>—</div>
              <div class="price-chg" data-chg>—</div>
            </div>
          </div>
          <div class="chart-wrap" data-chart-wrap style="height:clamp(300px,48vh,480px)">
            <div class="chart-legend">
              <span><b style="color:#00e676">EMA 21</b></span>
              <span><b style="color:#bfc5ca">EMA 55</b></span>
              <span><b style="color:#4b5a52">EMA 200</b></span>
              <span data-last-update></span>
            </div>
          </div>
          <div class="chart-tools">
            <div class="chips" role="group" aria-label="Timeframe" data-timeframes>
              ${(["15m", "1h", "4h", "1d"] as Timeframe[])
                .map((tf) => `<button class="chip" type="button" data-tf="${tf}" aria-pressed="${tf === "1h"}">${tf.toUpperCase()}</button>`)
                .join("")}
            </div>
            <div class="chips" role="group" aria-label="Indicator panel" data-subs>
              <button class="chip" type="button" data-sub="rsi" aria-pressed="true">RSI</button>
              <button class="chip" type="button" data-sub="macd" aria-pressed="false">MACD</button>
              <button class="chip" type="button" data-sub="atr" aria-pressed="false">ATR</button>
              <button class="chip" type="button" data-sub="none" aria-pressed="false">NONE</button>
            </div>
            <button class="btn small" type="button" data-expand-market>OPEN WORKSPACE</button>
          </div>
          <div class="stats-strip" data-stats></div>
          <div class="src-note" data-src>Connecting to a market provider…</div>
        </div>
      </div>
    </div>
  </section>`;
}

function performanceSection(): string {
  return `
  <section class="section" id="performance" data-idx="5" aria-labelledby="performance-title">
    <div class="section-inner">
      <div class="panel">
        <div class="eyebrow">05 / Performance lab</div>
        <h2 class="section-title" id="performance-title">Measurement, <em>not marketing.</em></h2>
        <p class="lede">
          This lab shows nothing until a verified report is imported. Metrics are computed from the
          file, never estimated.
        </p>

        <div class="metrics-grid" data-metrics></div>

        <div data-empty>
          <div class="empty-state">
            <h3>${esc(STRATEGY.validation)}</h3>
            <p>
              No verified backtest report exists for this portfolio yet. Import a report with the
              required columns and every figure below will be computed from that file. The site does
              not invent returns, win rates or drawdowns.
            </p>
          </div>
        </div>

        <div data-report style="display:none;margin-top:18px">
          <div class="grid-2">
            <div class="equity-wrap"><canvas data-equity height="220"></canvas></div>
            <div class="equity-wrap"><canvas data-dd height="220"></canvas></div>
          </div>
          <div class="src-note" data-report-note></div>
        </div>

        <div class="import-row">
          <label class="btn small" style="cursor:pointer">
            IMPORT CSV REPORT
            <input type="file" accept=".csv,text/csv" data-file hidden />
          </label>
          <button class="btn small" type="button" data-template>DOWNLOAD TEMPLATE</button>
          <input
            class="chip"
            data-capital
            inputmode="decimal"
            placeholder="STARTING CAPITAL (OPTIONAL)"
            aria-label="Starting capital for return calculation"
            style="padding:10px 12px;min-width:220px;background:none"
          />
          <button class="btn small" type="button" data-clear style="display:none">CLEAR REPORT</button>
        </div>
        <div class="import-msg" data-msg role="status" aria-live="polite"></div>
      </div>
    </div>
  </section>`;
}

function journalSection(): string {
  return `
  <section class="section" id="journal" data-idx="6" aria-labelledby="journal-title">
    <div class="section-inner">
      <div class="panel">
        <div class="eyebrow">06 / Research journal</div>
        <h2 class="section-title" id="journal-title">The archive of <em>honest work.</em></h2>
        <p class="lede">
          Selected public notes: experiments, mistakes and lessons. Private trading data and account
          details are never published here.
        </p>
        <div class="journal-filters" data-filters></div>
        <div class="journal-list" data-journal></div>
      </div>
    </div>
  </section>`;
}

function aboutSection(): string {
  return `
  <section class="section" id="about" data-idx="8" aria-labelledby="about-title">
    <div class="section-inner">
      <div class="panel">
        <div class="eyebrow">08 / About</div>
        <div class="about-wrap">
          <div>
            <h2 class="section-title" id="about-title">${ABOUT.heading.replace("CHARTS.", "<em>CHARTS.</em>")}</h2>
            ${ABOUT.body.map((p) => `<p class="lede" style="margin-bottom:12px">${esc(p)}</p>`).join("")}
            <div class="label" style="margin-top:24px">Interests</div>
            <ul class="plain-list">
              ${ABOUT.interests.map((i) => `<li>${esc(i)}</li>`).join("")}
            </ul>
            <div class="meta-row" style="margin-top:24px">
              <span class="tag green">Developing trader</span>
              <span class="tag">Strategy builder</span>
              <span class="tag">Independent learner</span>
            </div>
          </div>
          <div class="about-portrait">
            <img src="/portrait.jpg" alt="Portrait of Abdul Kudus" width="1200" height="900" loading="lazy" />
            <span class="portrait-corner" aria-hidden="true"></span>
            <div class="portrait-tag">AKVERSE TRADING · RESEARCH PRACTICE</div>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* indicator preview sketches                                          */
/* ------------------------------------------------------------------ */

function drawIndicatorPreview(canvas: HTMLCanvasElement, seed: number): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 280;
  const h = canvas.clientHeight || 78;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#080a0b";
  ctx.fillRect(0, 0, w, h);
  const kind = canvas.dataset.preview;
  const n = 48;
  const vals: number[] = [];
  let v = 0.5;
  let s = seed * 7919 + 13;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  for (let i = 0; i < n; i++) {
    v += (rnd() - 0.47) * 0.09;
    v = Math.max(0.16, Math.min(0.86, v));
    vals.push(v);
  }
  const x = (i: number) => 6 + (i / (n - 1)) * (w - 12);
  const y = (val: number) => h - 8 - val * (h - 20);

  ctx.strokeStyle = "rgba(191,197,202,0.07)";
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (h / 4) * i);
    ctx.lineTo(w, (h / 4) * i);
    ctx.stroke();
  }

  if (kind === "trend" || kind === "ema") {
    const line = (len: number, color: string, width: number) => {
      const out = ema(vals, len);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(out[i])) continue;
        if (!started) {
          ctx.moveTo(x(i), y(out[i]));
          started = true;
        } else ctx.lineTo(x(i), y(out[i]));
      }
      ctx.stroke();
    };
    line(5, "#00e676", 1.5);
    line(14, "#bfc5ca", 1);
    line(30, "#3f5048", 1);
  } else if (kind === "atr") {
    ctx.fillStyle = "rgba(0,230,118,0.16)";
    for (let i = 0; i < n; i += 2) {
      const bh = 6 + Math.abs(Math.sin(i * 0.4)) * (h - 22);
      ctx.fillRect(x(i) - 2, h - 6 - bh, 4, bh);
    }
    ctx.strokeStyle = "#8ed4ff";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const val = 0.2 + Math.abs(Math.sin(i * 0.3 + seed)) * 0.5;
      if (i === 0) ctx.moveTo(x(i), y(val));
      else ctx.lineTo(x(i), y(val));
    }
    ctx.stroke();
  } else {
    ctx.strokeStyle = "#5d7a68";
    ctx.lineWidth = 1;
    ctx.beginPath();
    vals.forEach((val, i) => (i === 0 ? ctx.moveTo(x(i), y(val)) : ctx.lineTo(x(i), y(val))));
    ctx.stroke();
    for (let i = 2; i < n - 2; i++) {
      if (vals[i] > vals[i - 1] && vals[i] > vals[i + 1]) {
        ctx.fillStyle = "#ff5c5c";
        ctx.beginPath();
        ctx.arc(x(i), y(vals[i]) - 5, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      if (vals[i] < vals[i - 1] && vals[i] < vals[i + 1]) {
        ctx.fillStyle = "#00e676";
        ctx.beginPath();
        ctx.arc(x(i), y(vals[i]) + 5, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* performance report parsing                                          */
/* ------------------------------------------------------------------ */

interface ParsedReport {
  metrics: { label: string; value: string }[];
  equity?: number[];
  drawdown?: number[];
  note: string;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

function parseReport(text: string, capital: number): { ok: true; report: ParsedReport } | { ok: false; error: string } {
  const rows = parseCsv(text);
  if (rows.length < 2) return { ok: false, error: "The file is empty or has no data rows." };
  const headers = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const body = rows.slice(1);

  if (headers.includes("metric") && headers.includes("value")) {
    const mi = headers.indexOf("metric");
    const vi = headers.indexOf("value");
    const known: Record<string, string> = {
      net_return: "Net return",
      net_pnl: "Net P&L",
      win_rate: "Win rate",
      profit_factor: "Profit factor",
      max_drawdown: "Max drawdown",
      expectancy: "Expectancy",
      sharpe: "Sharpe ratio",
      total_trades: "Total trades",
      long_trades: "Long trades",
      short_trades: "Short trades",
    };
    const metrics: { label: string; value: string }[] = [];
    for (const row of body) {
      const key = (row[mi] ?? "").toLowerCase().replace(/\s+/g, "_");
      const raw = row[vi] ?? "";
      if (!raw) continue;
      const num = Number(raw.replace(/[%,$]/g, ""));
      if (!Number.isFinite(num)) {
        return { ok: false, error: `Metric "${row[mi]}" has a non-numeric value: ${raw}` };
      }
      metrics.push({ label: known[key] ?? row[mi], value: raw });
    }
    if (metrics.length < 3) {
      return { ok: false, error: "At least three recognised metrics are required." };
    }
    return {
      ok: true,
      report: { metrics, note: `Summary report imported · ${metrics.length} metrics · file-provided values` },
    };
  }

  const hasTrades = ["date", "side", "pnl"].every((h) => headers.includes(h));
  if (hasTrades) {
    const di = headers.indexOf("date");
    const si = headers.indexOf("side");
    const pi = headers.indexOf("pnl");
    const trades: { side: string; pnl: number; date: string }[] = [];
    body.forEach((row, i) => {
      const side = (row[si] ?? "").toLowerCase();
      const pnl = Number((row[pi] ?? "").replace(/[$,]/g, ""));
      if (!row[di]) throw new Error(`Row ${i + 2}: missing date.`);
      if (side !== "long" && side !== "short") {
        throw new Error(`Row ${i + 2}: side must be "long" or "short".`);
      }
      if (!Number.isFinite(pnl)) throw new Error(`Row ${i + 2}: pnl is not a number.`);
      trades.push({ side, pnl, date: row[di] });
    });
    if (!trades.length) return { ok: false, error: "No valid trade rows found." };

    let equity = 0;
    const curve: number[] = [];
    const dd: number[] = [];
    let peak = 0;
    let maxDd = 0;
    let gp = 0;
    let gl = 0;
    let wins = 0;
    let longs = 0;
    let shorts = 0;
    let longPnl = 0;
    let shortPnl = 0;
    for (const t of trades) {
      equity += t.pnl;
      curve.push(equity);
      peak = Math.max(peak, equity);
      const d = equity - peak;
      dd.push(d);
      maxDd = Math.min(maxDd, d);
      if (t.pnl > 0) {
        wins++;
        gp += t.pnl;
      } else if (t.pnl < 0) gl += Math.abs(t.pnl);
      if (t.side === "long") {
        longs++;
        longPnl += t.pnl;
      } else {
        shorts++;
        shortPnl += t.pnl;
      }
    }
    const n = trades.length;
    const mean = equity / n;
    const variance = trades.reduce((a, t) => a + (t.pnl - mean) ** 2, 0) / Math.max(1, n - 1);
    const sd = Math.sqrt(variance);
    const sharpe = sd ? mean / sd : 0;
    const pf = gl ? gp / gl : gp > 0 ? Infinity : 0;
    const winRate = (wins / n) * 100;
    const netPct = capital > 0 ? (equity / capital) * 100 : NaN;
    const ddPct = capital > 0 ? (maxDd / capital) * 100 : NaN;

    const metrics = [
      { label: capital > 0 ? "Net return" : "Net P&L (report units)", value: capital > 0 ? `${netPct.toFixed(2)}%` : equity.toFixed(2) },
      { label: "Win rate", value: `${winRate.toFixed(1)}%` },
      { label: "Profit factor", value: Number.isFinite(pf) ? pf.toFixed(2) : "∞" },
      {
        label: "Max drawdown",
        value: capital > 0 ? `${ddPct.toFixed(2)}%` : maxDd.toFixed(2),
      },
      { label: "Expectancy / trade", value: mean.toFixed(2) },
      { label: "Sharpe (per trade, unannualised)", value: sharpe.toFixed(2) },
      { label: "Total trades", value: String(n) },
      { label: "Long / short", value: `${longs} / ${shorts}` },
      { label: "Long P&L", value: longPnl.toFixed(2) },
      { label: "Short P&L", value: shortPnl.toFixed(2) },
    ];
    return {
      ok: true,
      report: {
        metrics,
        equity: curve,
        drawdown: dd,
        note: `Trade report imported · ${n} trades computed from file${capital > 0 ? ` · capital ${capital}` : " · no capital supplied, P&L in report units"}`,
      },
    };
  }

  return {
    ok: false,
    error: "Unrecognised CSV. Expected headers: date,side,pnl — or metric,value.",
  };
}

function drawSeries(canvas: HTMLCanvasElement, data: number[], color: string, fillDown: boolean): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 400;
  const h = 220;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#070909";
  ctx.fillRect(0, 0, w, h);
  if (data.length < 2) return;
  let hi = Math.max(...data);
  let lo = Math.min(...data);
  if (hi === lo) {
    hi += 1;
    lo -= 1;
  }
  const pad = (hi - lo) * 0.12;
  hi += pad;
  lo -= pad;
  const x = (i: number) => 10 + (i / (data.length - 1)) * (w - 20);
  const y = (v: number) => 12 + ((hi - v) / (hi - lo)) * (h - 34);
  ctx.strokeStyle = "rgba(191,197,202,0.07)";
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (h / 4) * i);
    ctx.lineTo(w, (h / 4) * i);
    ctx.stroke();
  }
  ctx.beginPath();
  data.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
  ctx.lineTo(x(data.length - 1), fillDown ? h - 18 : y(0));
  ctx.lineTo(x(0), fillDown ? h - 18 : y(0));
  ctx.closePath();
  ctx.fillStyle = fillDown ? "rgba(255,92,92,0.16)" : "rgba(0,230,118,0.13)";
  ctx.fill();
  ctx.beginPath();
  data.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = "#5f6669";
  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.fillText(fillDown ? "DRAWDOWN" : "EQUITY (CUMULATIVE P&L)", 10, h - 5);
}

/* ------------------------------------------------------------------ */
/* build the page                                                      */
/* ------------------------------------------------------------------ */

export function buildUI(studio: StudioHandles | null): void {
  const sectionsHost = document.getElementById("sections");
  const nav = document.getElementById("nav");
  if (!sectionsHost || !nav) return;

  sectionsHost.innerHTML = [
    homeSection(),
    journeySection(),
    strategySection(),
    indicatorsSection(),
    marketSection(),
    performanceSection(),
    journalSection(),
    globalSectionMarkup(),
    aboutSection(),
  ].join("");

  mountGlobalSection(sectionsHost);

  const footer = document.createElement("footer");
  footer.className = "site-foot";
  footer.innerHTML = `
    <div class="foot-inner">
      <div>AKVERSE TRADING · “Beyond the Charts. Building the Edge.”</div>
      <div>${esc(FOOTER_NOTE)}</div>
      <div>© ${new Date().getFullYear()} Abdul Kudus</div>
    </div>`;
  sectionsHost.appendChild(footer);

  nav.innerHTML =
    SECTIONS.map((s) => `<a href="#${s.id}" data-nav="${s.id}">${esc(s.label)}</a>`).join("") +
    `<a class="access" href="https://akdeeper.freebuff.app/dashboard">GET ACCESS <span aria-hidden="true">↗</span></a>`;

  // mobile drawer
  const toggle = document.getElementById("nav-toggle");
  const scrim = document.getElementById("scrim");
  const closeNav = () => {
    nav.classList.remove("open");
    toggle?.setAttribute("aria-expanded", "false");
    document.body.classList.remove("is-locked");
    if (scrim) scrim.hidden = true;
  };
  toggle?.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("is-locked", open);
    if (scrim) scrim.hidden = !open;
  });
  scrim?.addEventListener("click", closeNav);

  // clock
  const clock = document.getElementById("clock");
  const tickClock = () => {
    if (clock) {
      clock.textContent = new Date().toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    }
  };
  tickClock();
  window.setInterval(tickClock, 1000);

  document.getElementById("reset-camera")?.addEventListener("click", () => {
    studio?.reset();
    toast("CAMERA RESET");
  });

  /* ---------------- scroll spy / camera ---------------- */
  const links = qsa(nav, "[data-nav]");
  const hud = document.getElementById("hud");
  const setActive = (id: string) => {
    links.forEach((a) => a.classList.toggle("active", a.getAttribute("data-nav") === id));
    const index = SECTIONS.findIndex((s) => s.id === id);
    if (index >= 0) studio?.setSection(index);
    hud?.classList.toggle("hidden", id !== "home");
  };
  const sectionNodes = qsa(sectionsHost, "section.section");
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const id = entry.target.id;
          setActive(id);
        }
      });
    },
    { rootMargin: "-42% 0px -50% 0px", threshold: 0 },
  );
  sectionNodes.forEach((n) => io.observe(n));
  setActive("home");

  /* calm reveal as each section scrolls in (skipped for reduced motion) */
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window) {
    sectionNodes.forEach((n) => n.setAttribute("data-reveal", ""));
    document.getElementById("home")?.classList.add("in-view");
    const revealIO = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("in-view");
          revealIO.unobserve(entry.target);
        });
      },
      { rootMargin: "-8% 0px -8% 0px", threshold: 0 },
    );
    sectionNodes.forEach((n) => revealIO.observe(n));
  }

  // close the drawer after choosing a section
  links.forEach((a) => a.addEventListener("click", () => closeNav()));

  /* ---------------- monitors ---------------- */
  let cleanupMonitors: (() => void)[] = [];
  if (studio) {
    cleanupMonitors = [
      marketMonitor(studio.monitors.market),
      strategyMonitor(studio.monitors.strategy),
      researchMonitor(studio.monitors.research),
    ];
    void cleanupMonitors;
  }

  /* ---------------- journey ---------------- */
  qsa(sectionsHost, "[data-stage]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const stage = JOURNEY[Number(btn.getAttribute("data-stage"))];
      if (!stage) return;
      openModal({
        title: `${stage.n} — ${stage.title}`,
        kicker: "Trading journey",
        body: `
          <p class="lede" style="margin-bottom:18px">${esc(stage.body)}</p>
          <div class="label">Focus areas</div>
          <div class="meta-row" style="margin-top:10px">${stage.learn.map((l) => `<span class="tag green">${esc(l)}</span>`).join("")}</div>
          <div class="hr"></div>
          <p class="src-note">${esc(stage.note)}</p>`,
      });
    });
  });

  /* ---------------- strategy ---------------- */
  const codeHost = qs(sectionsHost, "#strategy [data-code-host]");
  codeHost.appendChild(codeBlock(STRATEGY_CODE, "AK_QUANT_EDGE_V2.2.PINE"));
  const fullCode = () =>
    openModal({
      title: `AK QUANT EDGE ${STRATEGY.version} — full source`,
      kicker: "Strategy lab / Pine v5",
      wide: true,
      body: (() => {
        const wrap = document.createElement("div");
        wrap.appendChild(codeBlock(STRATEGY_CODE, "AK_QUANT_EDGE_V2.2.PINE"));
        const note = document.createElement("p");
        note.className = "src-note";
        note.style.marginTop = "14px";
        note.textContent = STRATEGY.validation + " This code is research material, not a recommendation.";
        wrap.appendChild(note);
        return wrap;
      })(),
    });
  qs(sectionsHost, "#strategy [data-expand]").addEventListener("click", fullCode);
  qs(sectionsHost, "#strategy [data-copy-full]").addEventListener("click", () => void copyText(STRATEGY_CODE));

  const accHost = qs(sectionsHost, "#strategy [data-acc]");
  accHost.innerHTML = STRATEGY.explanations
    .map(
      (e) => `<details class="acc"><summary>${esc(e.q)}</summary><p>${esc(e.a)}</p></details>`,
    )
    .join("");

  /* ---------------- indicators ---------------- */
  const previews = qsa(sectionsHost, "[data-preview]") as HTMLCanvasElement[];
  previews.forEach((c) => drawIndicatorPreview(c, Number(c.dataset.seed) || 1));
  window.addEventListener("resize", () => {
    previews.forEach((c) => drawIndicatorPreview(c, Number(c.dataset.seed) || 1));
  });

  qsa(sectionsHost, "[data-ind]").forEach((card) => {
    card.addEventListener("click", () => {
      const ind = INDICATORS[Number(card.getAttribute("data-ind"))];
      if (!ind) return;
      if (ind.id === "ak-trend-sniper") {
        openTrendSniperDetail();
        return;
      }
      const body = document.createElement("div");
      body.innerHTML = `
        <p class="lede" style="margin-bottom:16px">${esc(ind.desc)}</p>
        <div class="meta-row" style="margin-bottom:16px">
          <span class="tag green">${esc(ind.version)}</span>
          <span class="tag">${ind.status}</span>
          <span class="tag">${ind.code ? "source available" : "source pending"}</span>
        </div>
        <div class="label">Research notes</div>
        <p style="margin:8px 0 18px;font-size:13px;line-height:1.75">${esc(ind.notes)}</p>`;
      if (ind.code) {
        body.appendChild(codeBlock(ind.code, `${ind.id.toUpperCase()}.PINE`));
      } else {
        const p = document.createElement("p");
        p.className = "src-note";
        p.textContent = "Source is not published for this indicator yet. It stays in the research queue.";
        body.appendChild(p);
      }
      openModal({ title: ind.name, kicker: "Indicator lab", body });
    });
  });

  /* subtle 3D lift on indicator cards (fine pointers only) */
  const tiltAllowed =
    window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (tiltAllowed) {
    (qsa(sectionsHost, ".ind-card") as HTMLElement[]).forEach((card) => {
      let queued = 0;
      const onMove = (e: PointerEvent) => {
        if (queued) return;
        queued = requestAnimationFrame(() => {
          queued = 0;
          const r = card.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width - 0.5;
          const py = (e.clientY - r.top) / r.height - 0.5;
          card.style.setProperty("--ry", `${(px * 5).toFixed(2)}deg`);
          card.style.setProperty("--rx", `${(-py * 4).toFixed(2)}deg`);
        });
      };
      card.addEventListener("pointerenter", () => card.classList.add("is-tilting"));
      card.addEventListener("pointermove", onMove);
      card.addEventListener("pointerleave", () => {
        card.classList.remove("is-tilting");
        card.style.removeProperty("--rx");
        card.style.removeProperty("--ry");
      });
    });
  }

  /* ---------------- market studio ---------------- */
  const symbols: SymbolId[] = ["BTCUSDT", "ETHUSDT", "XAUUSD"];
  const stateNode = qs<HTMLElement>(sectionsHost, "#market [data-state]");
  const priceNode = qs<HTMLElement>(sectionsHost, "#market [data-price]");
  const chgNode = qs<HTMLElement>(sectionsHost, "#market [data-chg]");
  const srcNode = qs<HTMLElement>(sectionsHost, "#market [data-src]");
  const statsNode = qs<HTMLElement>(sectionsHost, "#market [data-stats]");
  const lastUpdateNode = qs<HTMLElement>(sectionsHost, "#market [data-last-update]");
  const symbolHost = qs<HTMLElement>(sectionsHost, "#market [data-symbols]");
  symbolHost.innerHTML = symbols
    .map(
      (s) =>
        `<button class="symbol-tab" type="button" role="tab" data-symbol="${s}" aria-selected="${s === "BTCUSDT"}">${s}</button>`,
    )
    .join("");

  const chartHost = qs<HTMLElement>(sectionsHost, "#market [data-chart-wrap]");
  const chart = new MarketChart(chartHost, { sub: "rsi" });
  let currentSymbol: SymbolId = "BTCUSDT";
  let unsubscribe: () => void = () => {};

  const renderSnapshot = (snap: MarketSnapshot) => {
    chart.setSnapshot(snap);
    if (!snap.updated) {
      stateNode.className = "data-state historical";
      stateNode.innerHTML = "<i></i>CONNECTING";
      priceNode.textContent = "—";
      chgNode.textContent = "Waiting for the first response…";
      chgNode.className = "price-chg muted";
      srcNode.textContent = "Connecting to a market provider…";
      statsNode.innerHTML = `<div class="stat-cell"><div class="label">Status</div><div class="v">CONNECTING</div></div>`;
      return;
    }
    paintState(stateNode, snap);
    priceNode.textContent = fmtPrice(snap.price, snap.symbol);
    const sign = snap.changePct >= 0 ? "+" : "";
    chgNode.textContent = `${sign}${snap.changePct.toFixed(2)}% (24h)`;
    chgNode.className = `price-chg ${snap.changePct >= 0 ? "up" : "down"}`;
    lastUpdateNode.textContent = snap.updated
      ? `UPDATED ${new Date(snap.updated).toLocaleTimeString("en-GB")}`
      : "";
    srcNode.textContent = `SOURCE: ${snap.source} · ${STATE_NOTE[snap.state]} ${stateNote(snap)}`;
    const candles = snap.candles;
    const last = candles[candles.length - 1];
    if (!last) {
      statsNode.innerHTML = `<div class="stat-cell"><div class="label">Status</div><div class="v">${STATE_LABEL[snap.state]}</div></div>`;
      return;
    }
    const closes = candles.map((c) => c.c);
    const e21 = ema(closes, 21);
    const r = rsi(closes, 14);
    const a = atr(candles, 14);
    const cells = [
      ["Open", fmtPrice(last.o, snap.symbol)],
      ["High", fmtPrice(last.h, snap.symbol)],
      ["Low", fmtPrice(last.l, snap.symbol)],
      ["Volume", fmtCompact(last.v)],
      ["EMA 21", fmtPrice(e21[e21.length - 1], snap.symbol)],
      ["RSI 14", Number.isFinite(r[r.length - 1]) ? r[r.length - 1].toFixed(1) : "—"],
      ["ATR 14", Number.isFinite(a[a.length - 1]) ? a[a.length - 1].toFixed(2) : "—"],
      ["Timeframe", snap.timeframe.toUpperCase()],
    ];
    statsNode.innerHTML = cells
      .map(([k, v]) => `<div class="stat-cell"><div class="label">${k}</div><div class="v">${v}</div></div>`)
      .join("");
  };

  const bindFeed = (symbol: SymbolId) => {
    unsubscribe();
    currentSymbol = symbol;
    const feed = getFeed(symbol);
    unsubscribe = feed.on(renderSnapshot);
    qsa(symbolHost, "[data-symbol]").forEach((b) =>
      b.setAttribute("aria-selected", String(b.getAttribute("data-symbol") === symbol)),
    );
  };
  bindFeed("BTCUSDT");

  qsa(symbolHost, "[data-symbol]").forEach((btn) => {
    btn.addEventListener("click", () => bindFeed((btn.getAttribute("data-symbol") as SymbolId) ?? "BTCUSDT"));
  });

  let activeTf: Timeframe = "1h";
  let activeSub: SubPanel = "rsi";
  qsa(sectionsHost, "#market [data-timeframes] [data-tf]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const tf = chip.getAttribute("data-tf") as Timeframe;
      if (!tf || tf === activeTf) return;
      activeTf = tf;
      qsa(sectionsHost, "#market [data-timeframes] [data-tf]").forEach((c) =>
        c.setAttribute("aria-pressed", String(c.getAttribute("data-tf") === tf)),
      );
      getFeed(currentSymbol).setTimeframe(tf);
    });
  });
  qsa(sectionsHost, "#market [data-subs] [data-sub]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const sub = chip.getAttribute("data-sub") as SubPanel;
      if (!sub) return;
      activeSub = sub;
      chart.setSub(activeSub);
      qsa(sectionsHost, "#market [data-subs] [data-sub]").forEach((c) =>
        c.setAttribute("aria-pressed", String(c.getAttribute("data-sub") === sub)),
      );
    });
  });

  const openMarketWorkspace = () => {
    const wrap = document.createElement("div");
    wrap.innerHTML = `
      <div class="market-top" style="margin-bottom:14px">
        <div>
          <div class="label">Working instrument</div>
          <div style="font-family:var(--head);font-size:22px;color:#fff;margin-top:4px" data-ws-title>BTCUSDT · 1H</div>
        </div>
        <div class="price-block">
          <div data-ws-price class="price-now" style="font-size:26px">—</div>
          <div class="data-state disconnected" data-ws-state style="margin-top:8px"><i></i>CONNECTING</div>
        </div>
      </div>
      <div class="chart-wrap" data-ws-chart style="height:min(52vh,460px)"></div>
      <div class="chips" style="margin-top:12px" data-ws-tf>
        ${(["15m", "1h", "4h", "1d"] as Timeframe[]).map((tf) => `<button class="chip" data-tf="${tf}" aria-pressed="${tf === "1h"}">${tf.toUpperCase()}</button>`).join("")}
      </div>
      <p class="src-note" data-ws-src style="margin-top:12px"></p>`;
    const wsChart = new MarketChart(qs<HTMLElement>(wrap, "[data-ws-chart]"), { sub: activeSub });
    let wsSymbol: SymbolId = currentSymbol;
    let wsTf: Timeframe = activeTf;
    const unsub = () => {
      wsChart.destroy();
    };
    const bind = (sym: SymbolId) => {
      wsSymbol = sym;
      const feed = getFeed(sym);
      const off = feed.on((snap) => {
        wsChart.setSnapshot(snap);
        qs(wrap, "[data-ws-title]").textContent = `${snap.symbol} · ${snap.timeframe.toUpperCase()}`;
        qs(wrap, "[data-ws-price]").textContent = fmtPrice(snap.price, snap.symbol);
        paintState(qs<HTMLElement>(wrap, "[data-ws-state]"), snap);
        qs(wrap, "[data-ws-src]").textContent = `SOURCE: ${snap.source} · ${stateNote(snap)}`;
      });
      return off;
    };
    let off = bind(wsTf ? wsSymbol : "BTCUSDT");
    qsa(wrap, "[data-ws-tf] [data-tf]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const tf = chip.getAttribute("data-tf") as Timeframe;
        if (!tf) return;
        wsTf = tf;
        qsa(wrap, "[data-ws-tf] [data-tf]").forEach((c) =>
          c.setAttribute("aria-pressed", String(c.getAttribute("data-tf") === tf)),
        );
        getFeed(wsSymbol).setTimeframe(tf);
      });
    });
    openModal({
      title: "Market workspace",
      kicker: "Monitor 01 / Market terminal",
      wide: true,
      body: wrap,
      onClose: () => {
        off();
        unsub();
      },
    });
  };
  qs(sectionsHost, "#market [data-expand-market]").addEventListener("click", openMarketWorkspace);

  /* ---------------- performance ---------------- */
  const metricsHost = qs<HTMLElement>(sectionsHost, "#performance [data-metrics]");
  const emptyHost = qs<HTMLElement>(sectionsHost, "#performance [data-empty]");
  const reportHost = qs<HTMLElement>(sectionsHost, "#performance [data-report]");
  const reportNote = qs<HTMLElement>(sectionsHost, "#performance [data-report-note]");
  const msg = qs<HTMLElement>(sectionsHost, "#performance [data-msg]");
  const fileInput = qs<HTMLInputElement>(sectionsHost, "#performance [data-file]");
  const capitalInput = qs<HTMLInputElement>(sectionsHost, "#performance [data-capital]");
  const clearBtn = qs<HTMLButtonElement>(sectionsHost, "#performance [data-clear]");

  const emptyMetrics = [
    "Net return",
    "Win rate",
    "Profit factor",
    "Max drawdown",
    "Expectancy",
    "Sharpe ratio",
    "Total trades",
    "Long / short",
  ];
  const paintEmptyMetrics = () => {
    metricsHost.innerHTML = emptyMetrics
      .map((m) => `<div class="metric"><div class="label">${m}</div><div class="v na">—</div></div>`)
      .join("");
  };
  paintEmptyMetrics();

  const showReport = (report: ParsedReport) => {
    metricsHost.innerHTML = report.metrics
      .map((m) => `<div class="metric"><div class="label">${esc(m.label)}</div><div class="v">${esc(m.value)}</div></div>`)
      .join("");
    emptyHost.style.display = "none";
    reportHost.style.display = report.equity ? "block" : "none";
    reportNote.textContent = report.note;
    clearBtn.style.display = "inline-flex";
    if (report.equity) {
      drawSeries(qs<HTMLCanvasElement>(sectionsHost, "#performance [data-equity]"), report.equity, "#00e676", false);
      drawSeries(qs<HTMLCanvasElement>(sectionsHost, "#performance [data-dd]"), report.drawdown ?? [], "#ff5c5c", true);
    }
    msg.className = "import-msg ok";
    msg.textContent = `REPORT ACCEPTED · ${report.note}`;
  };

  const resetReport = () => {
    paintEmptyMetrics();
    emptyHost.style.display = "block";
    reportHost.style.display = "none";
    clearBtn.style.display = "none";
    msg.textContent = "";
    msg.className = "import-msg";
  };
  clearBtn.addEventListener("click", resetReport);

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 2_000_000) {
      msg.className = "import-msg err";
      msg.textContent = "FILE REJECTED · maximum size is 2 MB.";
      return;
    }
    try {
      const text = await file.text();
      const capital = Number(capitalInput.value.replace(/[^0-9.]/g, "")) || 0;
      let result: ReturnType<typeof parseReport>;
      try {
        result = parseReport(text, capital);
      } catch (err) {
        result = { ok: false, error: (err as Error).message };
      }
      if (!result.ok) {
        msg.className = "import-msg err";
        msg.textContent = `REPORT REJECTED · ${result.error}`;
        reportHost.style.display = "none";
        return;
      }
      showReport(result.report);
    } catch {
      msg.className = "import-msg err";
      msg.textContent = "REPORT REJECTED · the file could not be read.";
    } finally {
      fileInput.value = "";
    }
  });

  qs(sectionsHost, "#performance [data-template]").addEventListener("click", () => {
    const csv = "date,side,pnl\n2026-01-01,long,0\n";
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "akverse-report-template.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast("TEMPLATE DOWNLOADED · REPLACE THE EXAMPLE ROW");
  });

  /* ---------------- journal ---------------- */
  const filterHost = qs<HTMLElement>(sectionsHost, "#journal [data-filters]");
  const journalHost = qs<HTMLElement>(sectionsHost, "#journal [data-journal]");
  const kinds = ["All", ...new Set(JOURNAL.map((j) => j.kind))];
  let activeFilter = "All";
  const paintJournal = () => {
    journalHost.innerHTML = JOURNAL.filter((j) => activeFilter === "All" || j.kind === activeFilter)
      .map(
        (j, i) => `
        <button class="journal-item" type="button" data-entry="${JOURNAL.indexOf(j)}" data-i="${i}">
          <span class="journal-kind">${esc(j.kind)}</span>
          <span>
            <span class="journal-title">${esc(j.title)}</span>
            <span class="journal-sub">${esc(j.sub)}</span>
          </span>
          <span class="journal-date">${esc(j.date)}</span>
        </button>`,
      )
      .join("");
    qsa(journalHost, "[data-entry]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const entry = JOURNAL[Number(btn.getAttribute("data-entry"))];
        if (!entry) return;
        openModal({
          title: entry.title,
          kicker: `${entry.kind} / public research`,
          body: `
            <div class="meta-row" style="margin:0 0 16px">${entry.tags.map((t) => `<span class="tag green">${esc(t)}</span>`).join("")}</div>
            <p class="lede">${esc(entry.body)}</p>
            <div class="hr"></div>
            <p class="src-note">${esc(entry.sub)}. Published note. Not a performance claim and not financial advice.</p>`,
        });
      });
    });
    qsa(filterHost, "[data-filter]").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.getAttribute("data-filter") === activeFilter)),
    );
  };
  filterHost.innerHTML = kinds
    .map((k) => `<button class="chip" type="button" data-filter="${esc(k)}" aria-pressed="${k === "All"}">${esc(k)}</button>`)
    .join("");
  qsa(filterHost, "[data-filter]").forEach((b) =>
    b.addEventListener("click", () => {
      activeFilter = b.getAttribute("data-filter") ?? "All";
      paintJournal();
    }),
  );
  paintJournal();

  /* ---------------- about ---------------- */

  /* ---------------- monitor workspaces ---------------- */
  if (studio) {
    const openForMonitor = (id: MonitorId) => openInspection(id);
    monitorClick = openForMonitor;
    void monitorClick;
  }

  setupMobileNav(nav, toggle, scrim);
}

/* ------------------------------------------------------------------ */
/* mobile bottom navigation (Earth / Markets / News / Calendar / More)  */
/* ------------------------------------------------------------------ */

function setupMobileNav(nav: HTMLElement, toggle: HTMLElement | null, scrim: HTMLElement | null): void {
  const bar = document.getElementById("mnav");
  if (!bar) return;
  const buttons = Array.from(bar.querySelectorAll<HTMLButtonElement>("[data-mnav]"));
  const setActive = (key: string) => {
    buttons.forEach((b) => {
      if (b.dataset.mnav === key) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
  };
  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const setGlobalMode = (mode: string) => {
    window.dispatchEvent(new CustomEvent("akverse:global-mode", { detail: mode }));
  };

  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.mnav;
      if (key === "earth") {
        setActive("earth");
        setGlobalMode("markets");
        scrollTo("global");
      } else if (key === "markets") {
        setActive("markets");
        scrollTo("market");
      } else if (key === "news") {
        setActive("news");
        setGlobalMode("news");
        scrollTo("global");
      } else if (key === "calendar") {
        setActive("calendar");
        setGlobalMode("calendar");
        scrollTo("global");
      } else if (key === "more") {
        setActive("more");
        if (!nav.classList.contains("open")) toggle?.click();
        if (scrim) scrim.hidden = false;
      }
    });
  });

  let pinnedMode = "markets";
  window.addEventListener("akverse:global-mode-changed", (event) => {
    const id = (event as CustomEvent<string>).detail;
    pinnedMode = id;
    if (id === "news") setActive("news");
    else if (id === "calendar") setActive("calendar");
    else setActive("earth");
  });

  const map: Record<string, string> = {
    home: "earth",
    journey: "more",
    strategy: "more",
    indicators: "more",
    market: "markets",
    performance: "more",
    journal: "more",
    about: "more",
  };
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        if (entry.target.id === "global") {
          setActive(pinnedMode === "news" ? "news" : pinnedMode === "calendar" ? "calendar" : "earth");
          return;
        }
        const key = map[entry.target.id];
        if (key) setActive(key);
      });
    },
    { rootMargin: "-46% 0px -48% 0px", threshold: 0 },
  );
  document.querySelectorAll("section.section").forEach((section) => io.observe(section));
}

let monitorClick: ((id: MonitorId) => void) | null = null;
export function getMonitorClick(): (id: MonitorId) => void {
  return (id) => monitorClick?.(id);
}

/* Kept small: the studio calls this when a 3D object is clicked. */
export function handleZoneClick(action: string): void {
  if (action.startsWith("journey:")) {
    const idx = Number(action.split(":")[1]);
    const stage = JOURNEY[idx];
    if (stage) {
      openModal({
        title: `${stage.n} — ${stage.title}`,
        kicker: "Trading journey",
        body: `<p class="lede" style="margin-bottom:16px">${esc(stage.body)}</p>
        <div class="meta-row">${stage.learn.map((l) => `<span class="tag green">${esc(l)}</span>`).join("")}</div>
        <div class="hr"></div><p class="src-note">${esc(stage.note)}</p>`,
      });
    }
  } else if (action.startsWith("monitor:")) {
    const id = action.split(":")[1] as MonitorId;
    getMonitorClick()(id);
  } else if (action === "journal") {
    document.getElementById("journal")?.scrollIntoView({ behavior: "smooth" });
  } else if (action === "about") {
    document.getElementById("about")?.scrollIntoView({ behavior: "smooth" });
  }
}
