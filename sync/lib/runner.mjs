import { signHeaders } from "./auth.mjs";
import { contentHash } from "./hash.mjs";
import { requestJson } from "./http.mjs";
import { inFailureBackoff } from "./state.mjs";

/** Removes timer fields so an unchanged payload always gives the same hash. */
export function stablePayload(data) {
  if (!data || typeof data !== "object") return data;
  const copy = { ...data };
  delete copy.fetchedAt;
  delete copy.cachedAt;
  delete copy.generatedAt;
  delete copy.errors;
  return copy;
}

/**
 * Runs one job. Returns { job, status, detail, writes, site } and records the
 * outcome in the state store. Never throws for expected site failures.
 */
export async function executeJob(jobName, job, ctx) {
  const { baseUrl, token, state, budget, logger, dryRun, now = () => Date.now(), request = requestJson } = ctx;
  const prev = state.job(jobName) || {};
  const startedAt = new Date(now()).toISOString();
  const finish = (status, detail, extra = {}) => {
    const ts = new Date(now()).toISOString();
    const failed = status === "failed";
    if (status !== "skipped") {
      state.updateJob(jobName, {
        module: job.module,
        lastAttemptAt: ts,
        lastStatus: status,
        ...(status === "ok" ? { lastSuccessAt: ts, lastError: null, consecutiveFailures: 0 } : {}),
        ...extra.state,
      });
    }
    if (failed) {
      state.updateJob(jobName, {
        lastFailureAt: ts,
        lastError: String(detail || "failed").slice(0, 240),
        consecutiveFailures: (Number(prev.consecutiveFailures) || 0) + 1,
      });
    }
    return { job: jobName, module: job.module, status, detail, writes: extra.writes || 0, startedAt, finishedAt: ts };
  };

  if (!dryRun && inFailureBackoff(prev, now())) {
    await logger.info("job waiting after a recent failure", { job: jobName, consecutiveFailures: prev.consecutiveFailures });
    return finish("skipped", "waiting for retry backoff", {});
  }

  const site = await request(`${baseUrl}/api/sync/status`, { headers: { accept: "application/json" }, attempts: 2, timeoutMs: 20_000 });
  if (site.status !== 200 || !site.data) {
    return finish("skipped", `site not ready (HTTP ${site.status})`, {});
  }
  if (site.data.lowWrite !== true) {
    return finish("skipped", "live site does not run the low-write worker yet", {});
  }
  if (site.data.syncAuthConfigured === false) {
    return finish("failed", "SYNC_TOKEN is not set on the site, so sync stays locked", {});
  }

  if (job.kind === "db-sync") {
    if (!token) return finish("failed", "SYNC_TOKEN secret is not set in this runner", {});
    if (!dryRun && budget.remaining() < 5) {
      return finish("skipped", "client daily write budget is used up", {});
    }
    const query = `/api/sync/run?stage=${encodeURIComponent(job.stage)}${dryRun ? "&dryRun=1" : ""}`;
    const url = `${baseUrl}${query}`;
    const headers = { accept: "application/json", ...signHeaders(token, { method: "GET", pathAndQuery: query, timestamp: now() }) };
    const res = await request(url, { headers, attempts: 3, timeoutMs: 110_000 });
    if (res.status === 401 || res.status === 403) return finish("failed", "sync credentials rejected", {});
    if (res.status === 503) return finish("failed", "sync is locked on the site (SYNC_TOKEN missing)", {});
    if (res.status !== 200 || !res.data) return finish("failed", `sync endpoint returned HTTP ${res.status}`, {});
    const d = res.data;
    if (d.status === "busy") return finish("skipped", "another sync for this stage is already running", {});
    if (d.status === "budget-exhausted") {
      budget.writes = budget.limit;
      return finish("skipped", "the site daily write budget is used up", {});
    }
    if (d.status !== "connected") return finish("failed", d.message || `unexpected status ${d.status}`, {});
    if (dryRun) {
      return finish("ok", `dry run: ${Number(d.estimatedWrites) || 0} writes estimated, ${(d.summary || []).join("; ") || "nothing due"}`, {
        state: { lastDryRunAt: new Date(now()).toISOString(), lastEstimate: Number(d.estimatedWrites) || 0 },
      });
    }
    const writes = Math.max(0, Number(d.writes) || 0);
    budget.record(writes);
    const summary = d.summary || [];
    return finish("ok", summary.length ? `${writes} writes: ${summary.join("; ")}` : `no changes (${writes} bookkeeping writes)`, {
      writes,
      state: { lastHash: contentHash(summary), lastWrites: writes, lastBudget: d.budget || null },
    });
  }

  // Cache-warm jobs do not write to the database; they refresh read-through edge cache only.
  const url = `${baseUrl}${job.path}${job.path.includes("?") ? "&" : "?"}${dryRun ? "status=1" : "refresh=1"}`;
  const res = await request(url, { headers: { accept: "application/json" }, attempts: 2, timeoutMs: 60_000 });
  if (res.status !== 200 || !res.data) return finish("failed", `endpoint returned HTTP ${res.status}`, {});
  const payload = stablePayload(res.data);
  const hash = contentHash(payload);
  if (res.data.status !== "connected") return finish("failed", `source unavailable: ${(res.data.errors || []).join("; ") || res.data.status}`, {});
  if (dryRun) {
    return finish("ok", `dry run: hash ${hash.slice(0, 12)}, would refresh only when content changes`, {
      state: { lastDryRunAt: new Date(now()).toISOString(), lastHash: hash },
    });
  }
  if (prev.lastHash === hash) {
    state.updateJob(jobName, { lastCheckedAt: new Date(now()).toISOString() });
    return finish("skipped", `content unchanged (${hash.slice(0, 12)})`, {});
  }
  const items = Array.isArray(res.data.events) ? res.data.events.length : Array.isArray(res.data.items) ? res.data.items.length : null;
  return finish("ok", `refreshed${items !== null ? `, ${items} items` : ""} (hash ${hash.slice(0, 12)})`, {
    state: { lastHash: hash, lastCount: items, lastSource: res.data.source || "" },
  });
}
