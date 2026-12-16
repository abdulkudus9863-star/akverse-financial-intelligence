import { hmacHex } from "./hash.mjs";

/** String that the site Worker signs: "<timestamp>\n<METHOD>\n<pathname><search>". */
export function signingString(timestamp, method, pathAndQuery) {
  return `${timestamp}\n${String(method || "GET").toUpperCase()}\n${pathAndQuery}`;
}

/** Headers for an authenticated sync request. No token is ever written to logs. */
export function signHeaders(token, { method = "GET", pathAndQuery, timestamp = Date.now() }) {
  if (!token) throw new Error("SYNC_TOKEN is not set");
  return {
    "x-akverse-timestamp": String(timestamp),
    "x-akverse-signature": hmacHex(token, signingString(timestamp, method, pathAndQuery)),
  };
}
