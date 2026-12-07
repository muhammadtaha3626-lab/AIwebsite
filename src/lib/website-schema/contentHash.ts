import { createHash } from "node:crypto";
import type { WebsiteDocument } from "./schema";

/**
 * Stable SHA-256 over canonical JSON (sorted keys) for website snapshots.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      out[key] = sortKeys(obj[key]);
    }
    return out;
  }
  return value;
}

export function hashWebsiteDocument(doc: WebsiteDocument): string {
  return createHash("sha256").update(canonicalJson(doc)).digest("hex");
}
