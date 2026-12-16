import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const EMPTY = { version: 1, budget: null, jobs: {} };

/** Persistent JSON state: per-job last success, hash, failures and the write budget. */
export class StateStore {
  constructor(file) {
    this.file = file;
    this.data = structuredClone(EMPTY);
  }

  async load() {
    try {
      const text = await readFile(this.file, "utf8");
      const parsed = JSON.parse(text);
      this.data = {
        version: 1,
        budget: parsed.budget || null,
        jobs: parsed.jobs && typeof parsed.jobs === "object" ? parsed.jobs : {},
      };
    } catch {
      this.data = structuredClone(EMPTY);
    }
    return this.data;
  }

  job(name) {
    return this.data.jobs[name] || null;
  }

  updateJob(name, patch) {
    this.data.jobs[name] = { ...(this.data.jobs[name] || {}), ...patch };
    return this.data.jobs[name];
  }

  async save() {
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp-${process.pid}`;
    await writeFile(tmp, JSON.stringify(this.data, null, 2));
    await rename(tmp, this.file);
  }
}

/** True when a job failed recently enough that it should wait before trying again. */
export function inFailureBackoff(job, nowMs, { baseMs = 60_000, maxMs = 60 * 60_000 } = {}) {
  if (!job || !job.lastFailureAt || !job.consecutiveFailures) return false;
  const wait = Math.min(maxMs, baseMs * 2 ** Math.min(6, job.consecutiveFailures - 1));
  return nowMs - Date.parse(job.lastFailureAt) < wait;
}
