import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

/* Load the TypeScript module into Node by removing the CSS side-effect import
   and transpiling it with the project's existing TypeScript compiler. */
const srcUrl = new URL("../src/ecoIntel.ts", import.meta.url);
const source = readFileSync(srcUrl, "utf8");
const withoutCss = source.replace(/^\s*import\s+"\.\/eco\.css";\s*$/m, "");
const js = ts.transpileModule(withoutCss, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const eco = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);

test("Economic Intelligence exposes all 11 time zone options", () => {
  assert.deepEqual(
    eco.ECO_ZONES.map((z) => z.id),
    [
      "device",
      "UTC",
      "America/New_York",
      "Europe/London",
      "Europe/Berlin",
      "Asia/Kolkata",
      "Asia/Shanghai",
      "Asia/Tokyo",
      "Asia/Singapore",
      "Asia/Dubai",
      "Australia/Sydney",
    ],
  );
});

test("automatic refresh interval is 60 seconds", () => {
  assert.equal(eco.ECO_REFRESH_MS, 60_000);
  assert.match(source, /export const ECO_REFRESH_MS = 60_000;/);
  assert.match(source, /AUTO REFRESH · 60S/);
});

test("countdown text and tone for future and past releases", () => {
  const now = 1_700_000_000_000;
  assert.deepEqual(eco.formatCountdown(now + 65_000, now), { text: "IN 01M 05S", tone: "urgent" });
  assert.deepEqual(eco.formatCountdown(now + 10 * 60_000, now), { text: "IN 10M 00S", tone: "urgent" });
  assert.deepEqual(eco.formatCountdown(now + 3_600_000, now), { text: "IN 01H 00M 00S", tone: "soon" });
  assert.deepEqual(eco.formatCountdown(now + 25 * 3_600_000, now), {
    text: "IN 1D 01H 00M 00S",
    tone: "calm",
  });
  assert.deepEqual(eco.formatCountdown(now, now), { text: "JUST RELEASED", tone: "released" });
  assert.deepEqual(eco.formatCountdown(now - 5 * 60_000, now), {
    text: "RELEASED 5M AGO",
    tone: "released",
  });
  assert.deepEqual(eco.formatCountdown(now - (3 * 3_600_000 + 20 * 60_000), now), {
    text: "RELEASED 3H 20M AGO",
    tone: "released",
  });
  assert.deepEqual(eco.formatCountdown(now - 50 * 3_600_000, now), {
    text: "RELEASED 2D AGO",
    tone: "released",
  });
  assert.deepEqual(eco.formatCountdown("not-a-date", now), {
    text: "TIME NOT SUPPLIED",
    tone: "due",
  });
});

test("actual vs forecast comparison uses provider figures only", () => {
  const ev = (actual, forecast) => ({ actual, forecast, title: "x", currency: "USD", date: "", impact: "Low", previous: "" });
  assert.equal(eco.actualVsForecast(ev("2.5", "2.0")), "above");
  assert.equal(eco.actualVsForecast(ev("1.8", "2.0")), "below");
  assert.equal(eco.actualVsForecast(ev("2.0", "2.0")), "inline");
  assert.equal(eco.actualVsForecast(ev("1,200", "1,000")), "above");
  assert.equal(eco.actualVsForecast(ev("", "2.0")), "");
  assert.equal(eco.actualVsForecast(ev("2.5", "")), "");
});

test("country currency and release time zone mapping", () => {
  assert.equal(eco.calendarCurrencyForIso3("USA"), "USD");
  assert.equal(eco.calendarCurrencyForIso3("ind"), "INR");
  assert.equal(eco.calendarCurrencyForIso3("ZZZ"), "");
  assert.equal(eco.timeZoneForIso3("USA"), "America/New_York");
  assert.equal(eco.timeZoneForIso3("IND"), "Asia/Kolkata");
  assert.equal(eco.timeZoneForIso3("ZZZ"), "UTC");
  assert.equal(eco.resolveZone("Asia/Tokyo"), "Asia/Tokyo");
  assert.ok(eco.resolveZone("device").length > 0);
});

test("zone clock and offset labels are produced from IANA zones", () => {
  const at = Date.UTC(2026, 11, 16, 2, 0, 0);
  assert.match(eco.zoneAbbr("UTC", at), /UTC/);
  assert.match(eco.zoneAbbr("America/New_York", at), /UTC-5/);
  assert.match(eco.zoneAbbr("Asia/Tokyo", at), /UTC\+9/);
  assert.match(eco.zoneClock("UTC", at), /16 Dec/);
});

test("known limits and safe fallbacks stay documented in source", () => {
  assert.match(source, /liveEvents\(tz, now\)\.slice\(0, 80\)/);
  assert.match(source, /about 2 days back and 9 days ahead/);
  assert.match(source, /REFRESH FAILED · SHOWING THE LAST STORED CALENDAR COPY/);
  assert.match(source, /An actual appears only after the provider publishes it\./);
  assert.match(source, /function withUnit\(value: string \| undefined, unit\?: string\): string \{\s*if \(!value\) return "—";/);
});
