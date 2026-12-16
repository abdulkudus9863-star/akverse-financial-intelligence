/**
 * AKVERSE GLOBAL — GLOBAL ECONOMIC INTELLIGENCE.
 *
 * Shared by the LIVE calendar desk and the HISTORICAL ECONOMY mode.
 * It reads the same provider calendar bundle and never invents a value:
 *   - upcoming releases with a ticking countdown
 *   - actual figures only when the provider publishes them
 *   - release times in a selected time zone (device, UTC, or a market zone)
 *   - automatic refresh every 60 seconds while the page is visible
 */

import "./eco.css";
import type { CalendarBundle, CalendarEvent } from "./providers";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

const DAY = 86_400_000;

const DEVICE_TZ = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
})();

export const ECO_REFRESH_MS = 60_000;

export const ECO_ZONES: { id: string; label: string }[] = [
  { id: "device", label: "MY DEVICE" },
  { id: "UTC", label: "UTC" },
  { id: "America/New_York", label: "NEW YORK" },
  { id: "Europe/London", label: "LONDON" },
  { id: "Europe/Berlin", label: "FRANKFURT / PARIS" },
  { id: "Asia/Kolkata", label: "MUMBAI" },
  { id: "Asia/Shanghai", label: "SHANGHAI / HONG KONG" },
  { id: "Asia/Tokyo", label: "TOKYO" },
  { id: "Asia/Singapore", label: "SINGAPORE" },
  { id: "Asia/Dubai", label: "DUBAI" },
  { id: "Australia/Sydney", label: "SYDNEY" },
];

/** Country ISO3 -> calendar currency row used by the connected feed. */
const ISO3_CCY: Record<string, string> = {
  USA: "USD", GBR: "GBP", JPN: "JPY", CHN: "CNY", IND: "INR", AUS: "AUD", CAN: "CAD", CHE: "CHF",
  SGP: "SGD", KOR: "KRW", HKG: "HKD", ARE: "AED", NZL: "NZD", BRA: "BRL", MEX: "MXN", ZAF: "ZAR",
  SAU: "SAR", TUR: "TRY", IDN: "IDR", MYS: "MYR", THA: "THB", PHL: "PHP", VNM: "VND", NOR: "NOK",
  SWE: "SEK", DNK: "DKK", POL: "PLN", CZE: "CZK", HUF: "HUF", ISR: "ILS", ARG: "ARS", CLP: "CLP",
  COL: "COP", PER: "PEN", RUS: "RUB", DEU: "EUR", FRA: "EUR", ITA: "EUR", ESP: "EUR", NLD: "EUR",
  BEL: "EUR", AUT: "EUR", PRT: "EUR", IRL: "EUR", FIN: "EUR", GRC: "EUR", SVK: "EUR", SVN: "EUR",
  EST: "EUR", LVA: "EUR", LTU: "EUR", LUX: "EUR", CYP: "EUR", MLT: "EUR", HRV: "EUR",
};

/** Country ISO3 -> representative release time zone. */
const ISO3_TZ: Record<string, string> = {
  USA: "America/New_York", GBR: "Europe/London", JPN: "Asia/Tokyo", CHN: "Asia/Shanghai", IND: "Asia/Kolkata",
  AUS: "Australia/Sydney", CAN: "America/Toronto", CHE: "Europe/Zurich", SGP: "Asia/Singapore", KOR: "Asia/Seoul",
  HKG: "Asia/Hong_Kong", ARE: "Asia/Dubai", NZL: "Pacific/Auckland", BRA: "America/Sao_Paulo", MEX: "America/Mexico_City",
  ZAF: "Africa/Johannesburg", SAU: "Asia/Riyadh", TUR: "Europe/Istanbul", IDN: "Asia/Jakarta", MYS: "Asia/Kuala_Lumpur",
  THA: "Asia/Bangkok", PHL: "Asia/Manila", VNM: "Asia/Ho_Chi_Minh", NOR: "Europe/Oslo", SWE: "Europe/Stockholm",
  DNK: "Europe/Copenhagen", POL: "Europe/Warsaw", CZE: "Europe/Prague", HUF: "Europe/Budapest", ISR: "Asia/Jerusalem",
  ARG: "America/Argentina/Buenos_Aires", RUS: "Europe/Moscow",
  DEU: "Europe/Berlin", FRA: "Europe/Paris", ITA: "Europe/Rome", ESP: "Europe/Madrid", NLD: "Europe/Amsterdam",
  BEL: "Europe/Brussels", AUT: "Europe/Vienna", PRT: "Europe/Lisbon", IRL: "Europe/Dublin", FIN: "Europe/Helsinki",
  GRC: "Europe/Athens", SVK: "Europe/Bratislava", SVN: "Europe/Ljubljana", EST: "Europe/Tallinn", LVA: "Europe/Riga",
  LTU: "Europe/Vilnius", LUX: "Europe/Luxembourg", CYP: "Asia/Nicosia", MLT: "Europe/Malta", HRV: "Europe/Zagreb",
};

export function calendarCurrencyForIso3(iso3: string): string {
  return ISO3_CCY[iso3.toUpperCase()] ?? "";
}

export function timeZoneForIso3(iso3: string): string {
  return ISO3_TZ[iso3.toUpperCase()] ?? "UTC";
}

/* ------------------------------------------------------------------ */
/* Time zone helpers                                                   */
/* ------------------------------------------------------------------ */

export function resolveZone(id: string): string {
  return id === "device" || !id ? DEVICE_TZ : id;
}

function zoneParts(at: number, tz: string): { y: number; mo: number; d: number; h: number; mi: number; s: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(at));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: get("year"), mo: get("month"), d: get("day"), h: get("hour") % 24, mi: get("minute"), s: get("second") };
}

function offsetMs(at: number, tz: string): number {
  const p = zoneParts(at, tz);
  const wholeSecond = Math.floor(at / 1000) * 1000;
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - wholeSecond;
}

function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, tz: string): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi, 0);
  const first = guess - offsetMs(guess, tz);
  return guess - offsetMs(first, tz);
}

/** Local-day boundaries in a time zone, returned as UTC milliseconds. */
function zoneDayBounds(tz: string, now: number): { start: number; end: number; next: number } {
  const p = zoneParts(now, tz);
  const start = zonedToUtc(p.y, p.mo, p.d, 0, 0, tz);
  const d1 = new Date(Date.UTC(p.y, p.mo - 1, p.d + 1));
  const end = zonedToUtc(d1.getUTCFullYear(), d1.getUTCMonth() + 1, d1.getUTCDate(), 0, 0, tz);
  const d2 = new Date(Date.UTC(p.y, p.mo - 1, p.d + 2));
  const next = zonedToUtc(d2.getUTCFullYear(), d2.getUTCMonth() + 1, d2.getUTCDate(), 0, 0, tz);
  return { start, end, next };
}

export function zoneAbbr(tz: string, at: number = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(new Date(at));
    const name = parts.find((p) => p.type === "timeZoneName")?.value || "UTC";
    return name.replace("GMT", "UTC");
  } catch {
    return "UTC";
  }
}

export function zoneClock(tz: string, at: number = Date.now()): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      weekday: "short",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(new Date(at));
  } catch {
    return "—";
  }
}

function fmtTime(iso: string, tz: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  } catch {
    return "—";
  }
}

function fmtDate(iso: string, tz: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "2-digit", month: "short" }).format(d);
  } catch {
    return "—";
  }
}

/* ------------------------------------------------------------------ */
/* Countdown, figures and comparisons                                  */
/* ------------------------------------------------------------------ */

export type EcoTone = "calm" | "soon" | "urgent" | "due" | "released";

export function formatCountdown(at: string | number, now: number = Date.now()): { text: string; tone: EcoTone } {
  const t = typeof at === "number" ? at : Date.parse(at);
  if (!Number.isFinite(t)) return { text: "TIME NOT SUPPLIED", tone: "due" };
  const diff = t - now;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (diff > 0) {
    const total = Math.floor(diff / 1000);
    const d = Math.floor(total / 86_400);
    const h = Math.floor((total % 86_400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const text =
      d > 0 ? `IN ${d}D ${pad(h)}H ${pad(m)}M ${pad(s)}S` : h > 0 ? `IN ${pad(h)}H ${pad(m)}M ${pad(s)}S` : `IN ${pad(m)}M ${pad(s)}S`;
    const tone: EcoTone = diff <= 15 * 60_000 ? "urgent" : diff <= 2 * 3_600_000 ? "soon" : "calm";
    return { text, tone };
  }
  const ago = -diff;
  const mins = Math.floor(ago / 60_000);
  if (mins < 1) return { text: "JUST RELEASED", tone: "released" };
  if (mins < 60) return { text: `RELEASED ${mins}M AGO`, tone: "released" };
  const hours = Math.floor(mins / 60);
  if (hours < 48) return { text: `RELEASED ${hours}H ${mins % 60}M AGO`, tone: "released" };
  return { text: `RELEASED ${Math.floor(hours / 24)}D AGO`, tone: "released" };
}

function figureNumber(value: string | undefined): number | null {
  if (!value) return null;
  const m = String(value).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

export function actualVsForecast(ev: CalendarEvent): "above" | "below" | "inline" | "" {
  const actual = figureNumber(ev.actual);
  const forecast = figureNumber(ev.forecast);
  if (actual === null || forecast === null) return "";
  if (actual === forecast) return "inline";
  return actual > forecast ? "above" : "below";
}

function withUnit(value: string | undefined, unit?: string): string {
  if (!value) return "—";
  return unit === "%" && !value.includes("%") ? `${value}%` : value;
}

function vsTag(ev: CalendarEvent): string {
  const cmp = actualVsForecast(ev);
  if (!cmp) return "";
  const label = cmp === "above" ? "ABOVE FCST" : cmp === "below" ? "BELOW FCST" : "IN LINE";
  const arrow = cmp === "above" ? "▲" : cmp === "below" ? "▼" : "=";
  return `<i class="eco-vs ${cmp}">${arrow} ${label}</i>`;
}

function cdMarkup(iso: string, now: number, waitForActual: boolean): string {
  const t = Date.parse(iso);
  const c = formatCountdown(iso, now);
  const past = Number.isFinite(t) && t <= now;
  const text = waitForActual && past ? "DUE · AWAITING ACTUAL" : c.text;
  const tone: EcoTone = waitForActual && past ? "due" : c.tone;
  return `<b class="eco-cd" data-eco-cd="${esc(iso)}"${waitForActual ? ' data-eco-wait="1"' : ""} data-tone="${tone}">${esc(text)}</b>`;
}

/* ------------------------------------------------------------------ */
/* Live tick (countdowns, zone clocks, refresh timer)                  */
/* ------------------------------------------------------------------ */

export function tickEco(root: ParentNode, now: number = Date.now()): void {
  root.querySelectorAll<HTMLElement>("[data-eco-cd]").forEach((el) => {
    const t = Date.parse(el.dataset.ecoCd || "");
    if (!Number.isFinite(t)) return;
    const wait = el.dataset.ecoWait === "1";
    if (t <= now && wait) {
      el.textContent = "DUE · AWAITING ACTUAL";
      el.dataset.tone = "due";
      return;
    }
    const c = formatCountdown(t, now);
    el.textContent = c.text;
    el.dataset.tone = c.tone;
  });
  root.querySelectorAll<HTMLElement>("[data-eco-zone-clock]").forEach((el) => {
    el.textContent = zoneClock(el.dataset.ecoZoneClock || "UTC", now);
  });
  root.querySelectorAll<HTMLElement>("[data-eco-next-refresh]").forEach((el) => {
    const at = Number(el.dataset.ecoNextRefresh || 0);
    if (!at) {
      el.textContent = "";
      return;
    }
    const secs = Math.max(0, Math.ceil((at - now) / 1000));
    el.textContent = secs > 0 ? `NEXT IN ${secs}S` : "UPDATING…";
  });
}

/* ------------------------------------------------------------------ */
/* Mini block for the HISTORICAL ECONOMY right panel                   */
/* ------------------------------------------------------------------ */

export function ecoMiniMarkup(
  sel: { iso3: string; name: string } | null,
  calendar: CalendarBundle | null,
  loading: boolean,
): string {
  if (!sel) return "";
  const ccy = calendarCurrencyForIso3(sel.iso3);
  const head = `<div class="eco-mini-head">NEXT RELEASE · ${esc(sel.name.toUpperCase())} <span>LIVE CALENDAR</span></div>`;
  if (!ccy) {
    return `<div class="eco-mini">${head}<p class="eco-mini-copy">No currency row for ${esc(sel.name)} is mapped to the connected calendar feed.</p></div>`;
  }
  const tz = timeZoneForIso3(sel.iso3);
  const now = Date.now();
  const events = (calendar?.events ?? [])
    .filter((e) => e.currency === ccy && Date.parse(e.date) > now)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const next = events[0];
  const body = !calendar
    ? `<p class="eco-mini-copy">${loading ? "Loading live releases…" : "Live calendar not loaded yet."}</p>`
    : next
      ? `<div class="eco-mini-event" data-impact="${next.impact}">
          <b>${esc(next.title)}</b>
          <span>${esc(fmtDate(next.date, tz))} · ${esc(fmtTime(next.date, tz))} ${esc(zoneAbbr(tz, Date.parse(next.date)))} · ${esc(ccy)}</span>
          <div class="eco-mini-cd">${cdMarkup(next.date, now, true)}<i>FCST ${esc(withUnit(next.forecast, next.unit))} · PREV ${esc(withUnit(next.previous, next.unit))}</i></div>
        </div>`
      : `<p class="eco-mini-copy">No ${esc(ccy)} release in the loaded window (about 9 days ahead).</p>`;
  return `<div class="eco-mini">${head}${body}
    <div class="eco-mini-foot">Times in ${esc(tz.replace(/_/g, " "))} zone · refreshes automatically · open the RELEASES tab for all figures.</div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Controller                                                          */
/* ------------------------------------------------------------------ */

export type EcoHandle = {
  mount(host: HTMLElement | null): void;
  setCalendar(bundle: CalendarBundle | null, loading: boolean, error: boolean): void;
  setSelection(sel: { iso3: string; name: string } | null): void;
  setCurrency(currency: string): void;
  render(): void;
  destroy(): void;
};

type EcoRange = "upcoming" | "today" | "tomorrow" | "released" | "all";

export function createEcoIntel(opts: {
  mode: "live" | "history";
  nextRefreshAt: () => number;
  onRefresh: () => void;
}): EcoHandle {
  let host: HTMLElement | null = null;
  let calendar: CalendarBundle | null = null;
  let loading = false;
  let error = false;
  let zoneId = "device";
  let zoneTouched = false;
  let range: EcoRange = "upcoming";
  let impact = "all";
  let currency = "all";
  let query = "";
  let selection: { iso3: string; name: string } | null = null;
  let disposed = false;

  const byDate = (a: CalendarEvent, b: CalendarEvent) => Date.parse(a.date) - Date.parse(b.date);

  function zoneOptions(): { id: string; label: string }[] {
    const list = [...ECO_ZONES];
    if (zoneId !== "device" && !list.some((z) => z.id === zoneId)) {
      list.push({ id: zoneId, label: zoneId.replace(/_/g, " ").toUpperCase() });
    }
    return list;
  }

  function headerMarkup(subtitle: string): string {
    const nextAt = opts.nextRefreshAt();
    const secs = Math.max(0, Math.ceil((nextAt - Date.now()) / 1000));
    return `<div class="eco-head">
      <div class="eco-title">
        <b>GLOBAL ECONOMIC INTELLIGENCE</b>
        <span>${esc(subtitle)}</span>
      </div>
      <div class="eco-auto">
        <span class="eco-dot${loading ? " is-loading" : ""}"></span>
        <span>AUTO REFRESH · 60S</span>
        <i data-eco-next-refresh="${nextAt}">NEXT IN ${secs}S</i>
        <button class="glob-refresh" type="button" data-eco-refresh>${loading ? "…" : "REFRESH NOW"}</button>
      </div>
    </div>`;
  }

  function zoneMarkup(tz: string): string {
    const at = Date.now();
    return `<div class="eco-zone-row">
      <label class="eco-zone-label">TIME ZONE
        <select class="glob-select" data-eco-zone aria-label="Time zone">
          ${zoneOptions()
            .map((z) => `<option value="${esc(z.id)}"${z.id === zoneId ? " selected" : ""}>${esc(z.label)}</option>`)
            .join("")}
        </select>
      </label>
      <span class="eco-zone-clock">
        <b data-eco-zone-clock="${esc(tz)}">${esc(zoneClock(tz, at))}</b>
        <i>${esc(zoneAbbr(tz, at))} · ALL TIMES SHOWN IN THIS ZONE</i>
      </span>
    </div>`;
  }

  function heroMarkup(ev: CalendarEvent, tz: string, now: number): string {
    const t = Date.parse(ev.date);
    const zoneName = zoneId === "device" ? `YOUR DEVICE ZONE · ${DEVICE_TZ}` : zoneId.replace(/_/g, " ");
    return `<div class="eco-hero" data-impact="${ev.impact}">
      <div class="eco-hero-main">
        <div class="eco-hero-kicker">NEXT RELEASE · ${esc(ev.impact.toUpperCase())} IMPORTANCE · ${esc(ev.currency || "—")}</div>
        <div class="eco-hero-title">${esc(ev.title)}</div>
        <div class="eco-hero-when">${esc(fmtDate(ev.date, tz))} · ${esc(fmtTime(ev.date, tz))} <i>${esc(zoneAbbr(tz, t))}</i> <span>${esc(zoneName)}</span></div>
      </div>
      <div class="eco-hero-cd">${cdMarkup(ev.date, now, true)}<span>COUNTDOWN TO RELEASE</span></div>
      <div class="eco-hero-nums">
        <div><span>PREVIOUS</span><b>${esc(withUnit(ev.previous, ev.unit))}</b></div>
        <div><span>FORECAST</span><b>${esc(withUnit(ev.forecast, ev.unit))}</b></div>
        <div><span>ACTUAL</span><b class="${ev.actual ? "glob-actual" : ""}">${esc(withUnit(ev.actual, ev.unit))}</b></div>
      </div>
    </div>`;
  }

  function headRow(): string {
    return `<div class="glob-calhead" role="row">
      <span role="columnheader">TIME</span><span role="columnheader">CCY</span><span role="columnheader">EVENT</span>
      <span role="columnheader">PREV</span><span role="columnheader">FCST</span><span role="columnheader">ACTUAL</span><span role="columnheader">STATUS</span>
    </div>`;
  }

  function rowMarkup(ev: CalendarEvent, tz: string, now: number): string {
    const t = Date.parse(ev.date);
    const released = ev.actual !== "";
    const due = !released && t <= now;
    const status = released
      ? `<b class="up">RELEASED</b><i>${esc(
          formatCountdown(ev.date, now).text.replace(/^JUST RELEASED$/, "JUST NOW").replace(/^RELEASED\s+/, ""),
        )}</i>`
      : due
        ? `<b class="due">DUE · NO ACTUAL YET</b><i>AUTO REFRESH WILL CHECK AGAIN</i>`
        : cdMarkup(ev.date, now, true);
    return `<div class="glob-calrow eco-row" role="row" data-impact="${ev.impact}">
      <span class="glob-cal-time eco-time" role="cell">${esc(fmtTime(ev.date, tz))}<i>${esc(fmtDate(ev.date, tz))} · ${esc(zoneAbbr(tz, t))}</i></span>
      <span class="glob-cal-ccy" role="cell"><b>${esc(ev.currency || "—")}</b><i class="glob-impact ${ev.impact.toLowerCase()}">${esc(ev.impact.toUpperCase())}</i></span>
      <span class="glob-cal-title" role="cell">${esc(ev.title)}${released ? vsTag(ev) : ""}</span>
      <span role="cell" class="eco-num eco-prev">${esc(withUnit(ev.previous, ev.unit))}</span>
      <span role="cell" class="eco-num eco-fcst">${esc(withUnit(ev.forecast, ev.unit))}</span>
      <span role="cell" class="eco-num eco-actual ${released ? "glob-actual" : ""}">${esc(withUnit(ev.actual, ev.unit))}</span>
      <span role="cell" class="glob-cal-state eco-state">${status}</span>
    </div>`;
  }

  function actualStrip(events: CalendarEvent[], tz: string, now: number): string {
    const released = events
      .filter((e) => e.actual && Date.parse(e.date) <= now)
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
      .slice(0, 4);
    if (!released.length) return "";
    return `<div class="eco-strip">
      <div class="eco-strip-title">LATEST ACTUAL FIGURES <span>PROVIDER FIGURES · NEWEST FIRST</span></div>
      <div class="eco-strip-grid">
        ${released
          .map(
            (ev) => `<div class="eco-strip-card" data-impact="${ev.impact}">
              <div class="eco-strip-top"><b>${esc(ev.currency)}</b><span>${esc(fmtTime(ev.date, tz))} · ${esc(fmtDate(ev.date, tz))}</span></div>
              <div class="eco-strip-name">${esc(ev.title)}</div>
              <div class="eco-strip-val"><b>${esc(withUnit(ev.actual, ev.unit))}</b>${vsTag(ev)}</div>
              <div class="eco-strip-meta">FCST ${esc(withUnit(ev.forecast, ev.unit))} · PREV ${esc(withUnit(ev.previous, ev.unit))} · ${esc(formatCountdown(ev.date, now).text)}</div>
            </div>`,
          )
          .join("")}
      </div>
    </div>`;
  }

  /* ---------------- live view ---------------- */

  function liveEvents(tz: string, now: number): CalendarEvent[] {
    const all = calendar?.events ?? [];
    const bounds = zoneDayBounds(tz, now);
    const q = query.trim().toLowerCase();
    return all
      .filter((e) => {
        const t = Date.parse(e.date);
        if (!Number.isFinite(t)) return false;
        if (range === "upcoming" && t <= now) return false;
        if (range === "released" && t > now) return false;
        if (range === "today" && !(t >= bounds.start && t < bounds.end)) return false;
        if (range === "tomorrow" && !(t >= bounds.end && t < bounds.next)) return false;
        if (impact !== "all" && e.impact !== impact) return false;
        if (currency !== "all" && e.currency !== currency) return false;
        if (q && !`${e.title} ${e.currency}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort(range === "released" ? (a, b) => Date.parse(b.date) - Date.parse(a.date) : byDate);
  }

  function liveListMarkup(): string {
    if (!calendar) return "";
    const tz = resolveZone(zoneId);
    const now = Date.now();
    const items = liveEvents(tz, now).slice(0, 80);
    if (!items.length) {
      return `<div class="glob-desk-empty"><b>NO RELEASES MATCH</b><p>Change the range, time zone, currency, importance or search. No event is invented to fill the table.</p></div>`;
    }
    return `<div class="glob-caltable eco-table" role="table" aria-label="Economic releases">${headRow()}${items
      .map((ev) => rowMarkup(ev, tz, now))
      .join("")}</div>`;
  }

  function liveView(): string {
    const now = Date.now();
    const tz = resolveZone(zoneId);
    const head = headerMarkup("LIVE MODE · UPCOMING RELEASES · ACTUAL FIGURES · COUNTDOWNS");
    if (!calendar) {
      return `${head}${zoneMarkup(tz)}<div class="glob-desk-empty"><b>${error ? "CALENDAR NOT CONNECTED" : "LOADING CALENDAR…"}</b><p>${
        error ? "No calendar provider answered. No events or figures are invented." : "Reading the public calendar feed. Events appear when the provider answers."
      }</p></div>`;
    }
    const all = calendar.events;
    const upcoming = all.filter((e) => Date.parse(e.date) > now).sort(byDate);
    const nearHigh = upcoming.filter((e) => Date.parse(e.date) - now <= DAY && e.impact === "High");
    const hero = nearHigh[0] ?? upcoming[0] ?? null;
    const currencies = Array.from(new Set(all.map((e) => e.currency).filter(Boolean))).sort();
    const ranges: [EcoRange, string][] = [
      ["upcoming", "UPCOMING"],
      ["today", "TODAY"],
      ["tomorrow", "TOMORROW"],
      ["released", "RELEASED · ACTUALS"],
      ["all", "ALL LOADED"],
    ];
    const toolbar = `<div class="glob-toolbar-row eco-toolbar">
      <div class="glob-chips" role="group" aria-label="Release range">
        ${ranges.map(([id, label]) => `<button type="button" class="glob-chip" data-eco-range="${id}" aria-pressed="${range === id}">${label}</button>`).join("")}
      </div>
      <div class="glob-toolbar-right">
        <select class="glob-select" data-eco-impact aria-label="Importance">
          ${["all", "High", "Medium", "Low"]
            .map((v) => `<option value="${v}"${impact === v ? " selected" : ""}>${v === "all" ? "ALL IMPORTANCE" : v.toUpperCase()}</option>`)
            .join("")}
        </select>
        <select class="glob-select" data-eco-ccy aria-label="Currency">
          <option value="all">ALL CURRENCIES</option>
          ${currencies
            .map((c) => `<option value="${esc(c)}"${currency === c ? " selected" : ""}>${esc(c)}</option>`)
            .join("")}
        </select>
        <input class="glob-input" type="search" data-eco-search value="${esc(query)}" placeholder="Search releases" aria-label="Search releases" />
      </div>
    </div>`;
    return `${head}
      ${zoneMarkup(tz)}
      ${error ? `<div class="eco-stale">REFRESH FAILED · SHOWING THE LAST STORED CALENDAR COPY FROM ${esc(fmtDate(calendar.fetchedAt, tz))} ${esc(fmtTime(calendar.fetchedAt, tz))}</div>` : ""}
      ${hero ? heroMarkup(hero, tz, now) : `<div class="eco-noh" ><b>NO UPCOMING RELEASES IN THE LOADED WINDOW</b><span>The provider feed covers about 2 days back and 9 days ahead.</span></div>`}
      ${actualStrip(all, tz, now)}
      ${toolbar}
      <div data-eco-list>${liveListMarkup()}</div>
      <div class="glob-cal-src">SOURCE · ${esc(calendar.source || "TradingView economic calendar")} · updated ${esc(fmtDate(calendar.fetchedAt, tz))} ${esc(fmtTime(calendar.fetchedAt, tz))} ${esc(zoneAbbr(tz))} · previous, forecast and actual are provider figures, not ours. An actual appears only after the provider publishes it. Auto refresh runs every 60 seconds while this page is visible.</div>`;
  }

  /* ---------------- history view ---------------- */

  function historyView(): string {
    const now = Date.now();
    const head = headerMarkup("HISTORICAL ECONOMY · LIVE RELEASES · ACTUAL FIGURES");
    if (!selection) {
      return `${head}<div class="eco-empty">Select a country on the Earth or with search. This tab then shows its upcoming releases, actual figures, countdowns and release time zone.</div>`;
    }
    const tz = resolveZone(zoneId);
    const zoneBlock = zoneMarkup(tz);
    const ccy = calendarCurrencyForIso3(selection.iso3);
    if (!ccy) {
      return `${head}${zoneBlock}<div class="eco-empty">No currency row for ${esc(selection.name)} is mapped to the connected calendar feed. No release is shown for it, and nothing is estimated.</div>`;
    }
    if (!calendar) {
      return `${head}${zoneBlock}<div class="eco-empty">${error ? "CALENDAR UNAVAILABLE." : "LOADING CALENDAR…"} No release is shown until the provider answers.</div>`;
    }
    const events = calendar.events.filter((e) => e.currency === ccy).sort(byDate);
    const upcoming = events.filter((e) => Date.parse(e.date) > now).slice(0, 12);
    const released = events
      .filter((e) => Date.parse(e.date) <= now)
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
      .slice(0, 12);
    const hero = upcoming[0] ?? null;
    const zoneName = zoneId === "device" ? `YOUR DEVICE ZONE · ${DEVICE_TZ}` : zoneId.replace(/_/g, " ");
    return `${head}
      ${zoneBlock}
      ${error ? `<div class="eco-stale">REFRESH FAILED · SHOWING THE LAST STORED CALENDAR COPY</div>` : ""}
      <div class="eco-hist-note">${esc(selection.name.toUpperCase())} · CURRENCY ${esc(ccy)} · TIMES IN ${esc(zoneName.toUpperCase())}</div>
      ${hero ? heroMarkup(hero, tz, now) : `<div class="eco-noh"><b>NO UPCOMING ${esc(ccy)} RELEASES</b><span>None in the loaded window (about 9 days ahead).</span></div>`}
      <div class="eco-sec-title">UPCOMING RELEASES <span>${upcoming.length} IN LOADED WINDOW</span></div>
      <div class="glob-caltable eco-table" role="table" aria-label="Upcoming releases">
        ${headRow()}
        ${upcoming.length ? upcoming.map((ev) => rowMarkup(ev, tz, now)).join("") : `<div class="eco-empty-row">No upcoming ${esc(ccy)} release is in the loaded window.</div>`}
      </div>
      <div class="eco-sec-title">ACTUAL FIGURES <span>RELEASED IN LOADED WINDOW</span></div>
      <div class="glob-caltable eco-table" role="table" aria-label="Released figures">
        ${headRow()}
        ${released.length ? released.map((ev) => rowMarkup(ev, tz, now)).join("") : `<div class="eco-empty-row">No ${esc(ccy)} release with figures is in the loaded window. The provider covers about 2 days back.</div>`}
      </div>
      <div class="glob-cal-src">SOURCE · ${esc(calendar.source || "TradingView economic calendar")} · updated ${esc(fmtDate(calendar.fetchedAt, tz))} ${esc(fmtTime(calendar.fetchedAt, tz))} ${esc(zoneAbbr(tz))} · actual figures are provider values, published only after release. Historical yearly values on this page come from the World Bank and are separate from these live releases. Auto refresh runs every 60 seconds while this page is visible.</div>`;
  }

  /* ---------------- render ---------------- */

  function render(): void {
    if (disposed || !host || !host.isConnected) return;
    host.innerHTML = opts.mode === "live" ? liveView() : historyView();
    tickEco(host, Date.now());
  }

  function renderList(): void {
    if (disposed || !host || opts.mode !== "live") return;
    const list = host.querySelector<HTMLElement>("[data-eco-list]");
    if (list) {
      list.innerHTML = liveListMarkup();
      tickEco(list, Date.now());
    }
  }

  function mount(nextHost: HTMLElement | null): void {
    if (disposed) return;
    host = nextHost;
    if (!host) return;
    host.addEventListener("click", onClick);
    host.addEventListener("change", onChange);
    host.addEventListener("input", onInput);
    render();
  }

  const onClick = (e: MouseEvent): void => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-eco-refresh]")) {
      opts.onRefresh();
      return;
    }
    const rangeBtn = t.closest<HTMLElement>("[data-eco-range]");
    if (rangeBtn?.dataset.ecoRange) {
      range = rangeBtn.dataset.ecoRange as EcoRange;
      render();
    }
  };

  const onChange = (e: Event): void => {
    const el = e.target as HTMLSelectElement;
    if (el.matches("[data-eco-zone]")) {
      zoneId = el.value;
      zoneTouched = true;
      render();
    } else if (el.matches("[data-eco-impact]")) {
      impact = el.value;
      render();
    } else if (el.matches("[data-eco-ccy]")) {
      currency = el.value;
      render();
    }
  };

  const onInput = (e: Event): void => {
    const el = e.target as HTMLInputElement;
    if (el.matches("[data-eco-search]")) {
      query = el.value;
      renderList();
    }
  };

  return {
    mount,
    setCalendar(bundle, isLoading, isError) {
      calendar = bundle;
      loading = isLoading;
      error = isError;
      render();
    },
    setSelection(sel) {
      selection = sel;
      if (opts.mode === "history") {
        if (!sel) {
          if (!zoneTouched) zoneId = "device";
        } else if (!zoneTouched) {
          zoneId = timeZoneForIso3(sel.iso3);
        }
      }
      render();
    },
    setCurrency(next) {
      currency = next || "all";
      render();
    },
    render,
    destroy() {
      disposed = true;
      if (host) {
        host.removeEventListener("click", onClick);
        host.removeEventListener("change", onChange);
        host.removeEventListener("input", onInput);
      }
      host = null;
    },
  };
}
