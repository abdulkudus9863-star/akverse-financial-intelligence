import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signHeaders, signingString } from "../sync/lib/auth.mjs";
import { BudgetTracker } from "../sync/lib/budget.mjs";
import { contentHash, hmacHex, stableStringify } from "../sync/lib/hash.mjs";
import { requestWithRetry } from "../sync/lib/http.mjs";
import { acquireLock } from "../sync/lib/lock.mjs";
import { executeJob } from "../sync/lib/runner.mjs";
import { inFailureBackoff, StateStore } from "../sync/lib/state.mjs";

test("content hash is stable across key order and changes with content", () => {
  const a = contentHash({ b: 1, a: [1, 2, { z: true, y: false }] });
  const b = contentHash({ a: [1, 2, { y: false, z: true }], b: 1 });
  assert.equal(a, b);
  assert.notEqual(a, contentHash({ a: [1, 2], b: 2 }));
  assert.equal(stableStringify({ b: 2, a: 1 }), '{"a":1,"b":2}');
});

test("signed headers match the site Worker signing string", () => {
  const path = "/api/sync/run?stage=calendar";
  const ts = 1765848000000;
  const headers = signHeaders("secret-token", { method: "GET", pathAndQuery: path, timestamp: ts });
  assert.equal(headers["x-akverse-timestamp"], String(ts));
  assert.equal(headers["x-akverse-signature"], hmacHex("secret-token", `1765848000000\nGET\n${path}`));
  assert.equal(signingString(ts, "get", path), `1765848000000\nGET\n${path}`);
  assert.throws(() => signHeaders("", { pathAndQuery: path }), /SYNC_TOKEN/);
});

test("daily budget tracks writes, rolls over and stops at the limit", () => {
  const b = new BudgetTracker({ limit: 10, state: { day: "2026-12-16", writes: 8 }, day: "2026-12-16" });
  assert.equal(b.remaining(), 2);
  assert.equal(b.reserve(3), false, "cannot reserve more than left");
  assert.equal(b.reserve(2), true);
  assert.equal(b.writes, 10);
  assert.equal(b.canWrite(1), false);
  b.rollover(new Date("2026-12-17T00:00:01Z"));
  assert.equal(b.writes, 0);
  assert.equal(b.remaining(), 10);
  b.record(4);
  assert.deepEqual(b.snapshot(), { day: "2026-12-17", writes: 4, limit: 10, remaining: 6 });
});

test("retry uses bounded backoff and stops at the attempt limit", async () => {
  const waits = [];
  let calls = 0;
  const failing = async () => {
    calls += 1;
    return { status: 503, ok: false, text: async () => "busy" };
  };
  const res = await requestWithRetry("https://example.invalid/x", { fetcher: failing, attempts: 3, baseDelayMs: 100, sleep: async (ms) => waits.push(ms) });
  assert.equal(res.status, 503);
  assert.equal(calls, 3, "exactly three attempts");
  assert.equal(waits.length, 2, "one wait between attempts");
  assert.ok(waits[0] >= 50 && waits[0] <= 100, `first wait=${waits[0]} must be within 50..100ms`);
  assert.ok(waits[1] >= 100 && waits[1] <= 200, `second wait=${waits[1]} must be within 100..200ms`);

  let clientCalls = 0;
  const clientError = async () => {
    clientCalls += 1;
    return { status: 401, ok: false, text: async () => "no" };
  };
  const res401 = await requestWithRetry("https://example.invalid/x", { fetcher: clientError, attempts: 3, sleep: async () => {} });
  assert.equal(res401.status, 401);
  assert.equal(clientCalls, 1, "401 is not retried");

  let networkCalls = 0;
  const flaky = async () => {
    networkCalls += 1;
    if (networkCalls < 3) throw new Error("network down");
    return { status: 200, ok: true, text: async () => "ok" };
  };
  const ok = await requestWithRetry("https://example.invalid/x", { fetcher: flaky, attempts: 3, sleep: async () => {} });
  assert.equal(ok.status, 200);
  assert.equal(networkCalls, 3, "recovers after two network failures");
});

test("failure backoff grows and expires", () => {
  const job = { consecutiveFailures: 1, lastFailureAt: "2026-12-16T00:00:00Z" };
  const t0 = Date.parse("2026-12-16T00:00:30Z");
  assert.equal(inFailureBackoff(job, t0), true, "waits inside the first minute");
  assert.equal(inFailureBackoff(job, Date.parse("2026-12-16T00:02:00Z")), false);
  const later = { consecutiveFailures: 3, lastFailureAt: "2026-12-16T00:00:00Z" };
  assert.equal(inFailureBackoff(later, Date.parse("2026-12-16T00:03:00Z")), true, "third failure waits four minutes");
  assert.equal(inFailureBackoff(later, Date.parse("2026-12-16T00:05:00Z")), false);
});

test("local lock blocks a second runner for the same job and releases cleanly", async () => {
  const dir = await mkdtemp(join(tmpdir(), "akverse-lock-"));
  try {
    const file = join(dir, "jobs", "ipo-calendar.lock");
    const first = await acquireLock(file, { owner: "runner-a" });
    assert.ok(first);
    const second = await acquireLock(file, { owner: "runner-b" });
    assert.equal(second, null, "second acquire must fail while locked");
    await first.release();
    const third = await acquireLock(file, { owner: "runner-c" });
    assert.ok(third, "lock is free after release");
    await third.release();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("state store persists job health and budget", async () => {
  const dir = await mkdtemp(join(tmpdir(), "akverse-state-"));
  try {
    const file = join(dir, "sync-state.json");
    const s1 = new StateStore(file);
    await s1.load();
    s1.updateJob("ipo-calendar", { lastSuccessAt: "2026-12-16T00:00:00Z", lastHash: "abc", consecutiveFailures: 0 });
    s1.data.budget = { day: "2026-12-16", writes: 12, limit: 6000 };
    await s1.save();
    const s2 = new StateStore(file);
    await s2.load();
    assert.equal(s2.job("ipo-calendar").lastSuccessAt, "2026-12-16T00:00:00Z");
    assert.equal(s2.data.budget.writes, 12);
    assert.ok((await readFile(file, "utf8")).includes("ipo-calendar"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

function fakeCtx(overrides = {}) {
  const state = new StateStore(join(tmpdir(), "unused.json"));
  state.data = { version: 1, budget: null, jobs: {} };
  const logs = [];
  const logger = { info: async (m, e) => logs.push(["info", m, e]), warn: async () => {}, error: async (m, e) => logs.push(["error", m, e]) };
  const calls = [];
  const request = async (url, init) => {
    calls.push({ url, headers: init && init.headers });
    return overrides.respond ? overrides.respond(url, init) : { status: 200, data: { status: "connected", lowWrite: true, syncAuthConfigured: true } };
  };
  return { ctx: { baseUrl: "https://site.test", token: "tok", state, budget: new BudgetTracker({ limit: 100 }), logger, dryRun: false, now: () => 1_765_848_000_000, request, ...overrides.ctx }, calls, logs, state };
}

test("db-sync job signs requests, records writes and success time", async () => {
  const { ctx, calls, state } = fakeCtx({
    respond: async (url) => {
      if (url.endsWith("/api/sync/status")) return { status: 200, data: { status: "connected", lowWrite: true, syncAuthConfigured: true } };
      return { status: 200, data: { status: "connected", dryRun: false, writes: 12, summary: ["calendar 2026-12: 5 deals, 3 changed"], budget: { used: 12, limit: 8000, remaining: 7988 } } };
    },
  });
  const job = { module: "ipo", kind: "db-sync", stage: "calendar" };
  const result = await executeJob("ipo-calendar", job, ctx);
  assert.equal(result.status, "ok");
  assert.equal(result.writes, 12);
  assert.equal(ctx.budget.writes, 12);
  assert.equal(state.job("ipo-calendar").consecutiveFailures, 0);
  assert.ok(state.job("ipo-calendar").lastSuccessAt);
  const runCall = calls.find((c) => c.url.includes("/api/sync/run"));
  assert.ok(runCall, "called the sync route");
  assert.ok(runCall.headers["x-akverse-signature"], "request was signed");
  assert.equal(runCall.headers["x-akverse-token"], undefined, "raw token is not sent");
});

test("db-sync dry run sends dryRun=1 and records no writes", async () => {
  const { ctx, calls } = fakeCtx({
    ctx: { dryRun: true },
    respond: async (url) => {
      if (url.endsWith("/api/sync/status")) return { status: 200, data: { status: "connected", lowWrite: true, syncAuthConfigured: true } };
      return { status: 200, data: { status: "connected", dryRun: true, estimatedWrites: 9, writes: 0, summary: ["calendar 2026-12: 5 deals, 5 changed"] } };
    },
  });
  const result = await executeJob("ipo-calendar", { module: "ipo", kind: "db-sync", stage: "calendar" }, ctx);
  assert.equal(result.status, "ok");
  assert.match(result.detail, /dry run: 9 writes estimated/);
  assert.ok(calls.some((c) => c.url.includes("dryRun=1")));
  assert.equal(ctx.budget.writes, 0);
});

test("job skips safely when the site is paused or old", async () => {
  const paused = fakeCtx({ respond: async () => ({ status: 429, data: null }) });
  const r1 = await executeJob("ipo-calendar", { module: "ipo", kind: "db-sync", stage: "calendar" }, paused.ctx);
  assert.equal(r1.status, "skipped");
  assert.match(r1.detail, /site not ready \(HTTP 429\)/);
  assert.equal(paused.calls.length, 1, "paused site is not retried further in the job");
  assert.equal(paused.ctx.budget.writes, 0);

  const old = fakeCtx({ respond: async () => ({ status: 200, data: { status: "connected", lowWrite: false } }) });
  const r2 = await executeJob("ipo-calendar", { module: "ipo", kind: "db-sync", stage: "calendar" }, old.ctx);
  assert.equal(r2.status, "skipped");
  assert.match(r2.detail, /low-write/);
});

test("client budget stops the job before it calls the write route", async () => {
  const { ctx, calls } = fakeCtx({ ctx: { budget: new BudgetTracker({ limit: 10, state: { day: "2026-12-16", writes: 8 }, day: "2026-12-16" }) } });
  const result = await executeJob("ipo-calendar", { module: "ipo", kind: "db-sync", stage: "calendar" }, ctx);
  assert.equal(result.status, "skipped");
  assert.match(result.detail, /budget is used up/);
  assert.equal(calls.filter((c) => c.url.includes("/api/sync/run")).length, 0);
});

test("failures are recorded and the job backs off on the next run", async () => {
  const { ctx, state } = fakeCtx({
    respond: async (url) => {
      if (url.endsWith("/api/sync/status")) return { status: 200, data: { status: "connected", lowWrite: true, syncAuthConfigured: true } };
      return { status: 500, data: null };
    },
    ctx: { request: null },
  });
  ctx.request = async (url) => {
    if (url.endsWith("/api/sync/status")) return { status: 200, data: { status: "connected", lowWrite: true, syncAuthConfigured: true } };
    return { status: 500, data: null };
  };
  const job = { module: "ipo", kind: "db-sync", stage: "calendar" };
  const r1 = await executeJob("ipo-calendar", job, ctx);
  assert.equal(r1.status, "failed");
  assert.equal(state.job("ipo-calendar").consecutiveFailures, 1);
  assert.equal(state.job("ipo-calendar").lastStatus, "failed");
  const later = { ...ctx, request: async (url) => ({ status: 200, data: { lowWrite: true, syncAuthConfigured: true } }) };
  const r2 = await executeJob("ipo-calendar", job, later);
  assert.equal(r2.status, "skipped");
  assert.match(r2.detail, /backoff/);
});

test("cache-warm job skips when content hash is unchanged", async () => {
  const payload = { status: "connected", fetchedAt: "2026-12-16T00:00:00Z", events: [{ id: 1 }, { id: 2 }] };
  let tag = "first";
  const { ctx, state } = fakeCtx({
    respond: async (url) => {
      if (url.endsWith("/api/sync/status")) return { status: 200, data: { status: "connected", lowWrite: true, syncAuthConfigured: true } };
      return { status: 200, data: { ...payload, fetchedAt: new Date().toISOString(), tag } };
    },
  });
  const job = { module: "economic", kind: "cache-warm", path: "/api/calendar" };
  const r1 = await executeJob("economic-calendar", job, ctx);
  assert.equal(r1.status, "ok");
  assert.match(r1.detail, /refreshed, 2 items/);
  const r2 = await executeJob("economic-calendar", job, ctx);
  assert.equal(r2.status, "skipped");
  assert.match(r2.detail, /content unchanged/);
  tag = "second";
  const r3 = await executeJob("economic-calendar", job, ctx);
  assert.equal(r3.status, "ok");
  assert.ok(state.job("economic-calendar").lastHash);
});
