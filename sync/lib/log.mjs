import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

function line(level, message, extra) {
  return JSON.stringify({ at: new Date().toISOString(), level, message, ...(extra || {}) });
}

/** Writes JSON-line logs. Secrets and tokens must never be passed here. */
export function createLogger(logFile) {
  const entries = [];
  const write = async (level, message, extra) => {
    const text = line(level, message, extra);
    entries.push(text);
    console.log(text);
    if (logFile) {
      await mkdir(dirname(logFile), { recursive: true });
      await appendFile(logFile, `${text}\n`);
    }
  };
  return {
    entries,
    info: (message, extra) => write("info", message, extra),
    warn: (message, extra) => write("warn", message, extra),
    error: (message, extra) => write("error", message, extra),
  };
}

/** Adds a short report to the GitHub Actions job summary when available. */
export async function writeSummary(title, results) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const rows = results.map((r) => `| ${r.job} | ${r.status} | ${r.detail || ""} |`).join("\n");
  const text = `## ${title}\n\n| Job | Result | Detail |\n| --- | --- | --- |\n${rows}\n`;
  await appendFile(file, text);
}

export async function writeReport(file, report) {
  if (!file) return;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(report, null, 2));
}
