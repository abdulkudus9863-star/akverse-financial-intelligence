import { mkdir, open, readFile, stat, unlink } from "node:fs/promises";
import { dirname } from "node:path";

/** Local file lock so two runner processes for the same job cannot overlap. */
export async function acquireLock(file, { owner = `pid-${process.pid}`, staleMs = 10 * 60_000 } = {}) {
  await mkdir(dirname(file), { recursive: true });
  try {
    const existing = await stat(file);
    if (Date.now() - existing.mtimeMs > staleMs) await unlink(file).catch(() => {});
  } catch {
    /* no lock yet */
  }
  try {
    const handle = await open(file, "wx");
    await handle.writeFile(JSON.stringify({ owner, at: new Date().toISOString() }));
    await handle.close();
    return {
      file,
      async release() {
        try {
          const text = await readFile(file, "utf8");
          if (JSON.parse(text).owner === owner) await unlink(file);
        } catch {
          /* already gone */
        }
      },
    };
  } catch (err) {
    if (err && err.code === "EEXIST") return null;
    throw err;
  }
}
