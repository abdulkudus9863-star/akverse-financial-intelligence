#!/usr/bin/env node
/**
 * AKVERSE FINANCIAL INTELLIGENCE sync runner.
 *
 *   node sync/run.mjs --job ipo-calendar            run one job
 *   node sync/run.mjs --job ipo-calendar --dry-run  estimate writes, change nothing
 *   node sync/run.mjs --all [--dry-run]             run every job in order
 *   node sync/run.mjs --status                      print site and local state
 *
 * Environment: AKVERSE_BASE_URL, SYNC_TOKEN, SYNC_STATE_FILE (optional),
 * SYNC_CLIENT_DAILY_BUDGET (optional), SYNC_LOG_DIR (optional), SYNC_REPORT_FILE (optional).
 */
import { dirname, join } from "node:path";
import { JOBS, JOB_NAMES } from "./jobs/index.mjs";
import { BudgetTracker } from "./lib/budget.mjs";
import { acquireLock } from "./lib/lock.mjs";
import { createLogger, writeReport, writeSummary } from "./lib/log.mjs";
import { executeJob } from "./lib/runner.mjs";
import { StateStore } from "./lib/state.mjs";

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

const baseUrl = (process.env.AKVERSE_BASE_URL || "https://akverse-trading-1lvlu5.freebuff.site").replace(/\/+$/, "");
const stateFile = process.env.SYNC_STATE_FILE || "sync/state/sync-state.json";
const logDir = process.env.SYNC_LOG_DIR || ".sync-out";
const reportFile = process.env.SYNC_REPORT_FILE || join(logDir, "health.json");
const token = process.env.SYNC_TOKEN || "";
const dryRun = process.argv.includes("--dry-run") || ["1", "true"].includes(String(process.env.SYNC_DRY_RUN || "").toLowerCase());

const state = new StateStore(stateFile);
await state.load();
const budget = new BudgetTracker({ limit: process.env.SYNC_CLIENT_DAILY_BUDGET || 6000, state: state.data.budget });

if (process.argv.includes("--status")) {
  const res = await fetch(`${baseUrl}/api/sync/status`, { headers: { accept: "application/json" } }).catch(() => null);
  const body = res && res.ok ? await res.json().catch(() => null) : null;
  console.log(JSON.stringify({ baseUrl, dryRun, site: res ? { http: res.status, lowWrite: body && body.lowWrite, budget: body && body.budget } : "unreachable", localBudget: budget.snapshot(), jobs: state.data.jobs }, null, 2));
  process.exit(0);
}

const selected = argValue("--job") ? [argValue("--job")] : JOB_NAMES;
for (const name of selected) {
  if (!JOBS[name]) {
    console.error(`Unknown job: ${name}. Known jobs: ${JOB_NAMES.join(", ")}`);
    process.exit(2);
  }
}
if (!token) {
  console.error("SYNC_TOKEN is not set. Add it as a repository secret. Jobs skip while the site is paused; write jobs fail until the secret is added.");
}

const logger = createLogger(join(logDir, "sync.log"));
const results = [];
let exitCode = 0;

for (const name of selected) {
  budget.rollover();
  const lock = await acquireLock(join(dirname(stateFile), "locks", `${name}.lock`));
  if (!lock) {
    await logger.warn("job skipped: another run holds the lock", { job: name });
    results.push({ job: name, module: JOBS[name].module, status: "skipped", detail: "another run holds the lock", writes: 0 });
    continue;
  }
  try {
    const result = await executeJob(name, JOBS[name], { baseUrl, token, state, budget, logger, dryRun });
    results.push(result);
    await logger.info(result.status === "ok" ? "job done" : "job not run", result);
    if (result.status === "failed") exitCode = 1;
  } catch (err) {
    exitCode = 1;
    const message = String((err && err.message) || err).slice(0, 240);
    state.updateJob(name, {
      lastAttemptAt: new Date().toISOString(),
      lastStatus: "failed",
      lastFailureAt: new Date().toISOString(),
      lastError: message,
      consecutiveFailures: (Number((state.job(name) || {}).consecutiveFailures) || 0) + 1,
    });
    results.push({ job: name, module: JOBS[name].module, status: "failed", detail: message, writes: 0 });
    await logger.error("job failed", { job: name, error: message });
  } finally {
    await lock.release();
  }
}

state.data.budget = budget.snapshot();
await state.save();
const report = { at: new Date().toISOString(), baseUrl, dryRun, budget: budget.snapshot(), results, jobs: state.data.jobs };
await writeReport(reportFile, report);
await writeSummary(`AKVERSE sync ${dryRun ? "(dry run)" : ""}`, results);
console.log(`\nSummary: ${results.filter((r) => r.status === "ok").length} ok, ${results.filter((r) => r.status === "skipped").length} skipped, ${results.filter((r) => r.status === "failed").length} failed. Local daily write budget used: ${budget.writes}/${budget.limit}.`);
process.exit(exitCode);
