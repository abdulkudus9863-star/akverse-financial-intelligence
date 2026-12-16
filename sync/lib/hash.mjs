import { createHash, createHmac } from "node:crypto";

/** Plain object with sorted keys, so equal content always produces equal JSON. */
export function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`;
}

/** SHA-256 hex of text or an object. Used to skip unchanged source payloads. */
export function contentHash(value) {
  const text = typeof value === "string" ? value : stableStringify(value);
  return createHash("sha256").update(text).digest("hex");
}

/** HMAC-SHA256 hex used to sign sync requests. */
export function hmacHex(secret, message) {
  return createHmac("sha256", secret).update(message).digest("hex");
}
