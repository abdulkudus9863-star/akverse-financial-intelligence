const sleepDefault = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * fetch with a timeout, retry limit and exponential backoff with jitter.
 * Retries network errors, 429 and 5xx. Other 4xx answers return immediately.
 */
export async function requestWithRetry(url, options = {}) {
  const {
    fetcher = fetch,
    attempts = 3,
    baseDelayMs = 500,
    maxDelayMs = 8000,
    timeoutMs = 30_000,
    sleep = sleepDefault,
    retryOnStatus = [429, 500, 502, 503, 504],
    ...init
  } = options;
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetcher(url, { ...init, signal: ctrl.signal });
      if (!retryOnStatus.includes(res.status) || attempt === attempts) return res;
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
      if (attempt === attempts) throw err;
    } finally {
      clearTimeout(timer);
    }
    const wait = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
    await sleep(Math.round(wait / 2 + Math.random() * (wait / 2)));
  }
  throw lastError || new Error("Request failed");
}

/** JSON request helper that parses the body and keeps the HTTP status. */
export async function requestJson(url, options = {}) {
  const res = await requestWithRetry(url, options);
  let data = null;
  let text = "";
  try {
    text = await res.text();
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { status: res.status, ok: res.ok, data, text };
}
