import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-aiwp-signature";
export const TIMESTAMP_HEADER = "x-aiwp-timestamp";
export const CORRELATION_HEADER = "x-aiwp-correlation-id";

/** Default replay window: 5 minutes */
export const DEFAULT_TIMESTAMP_SKEW_MS = 5 * 60 * 1000;

export function signPayload(
  secret: string,
  timestamp: string,
  rawBody: string,
): string {
  const base = `${timestamp}.${rawBody}`;
  return createHmac("sha256", secret).update(base).digest("hex");
}

export function verifySignature(input: {
  secret: string;
  timestamp: string;
  rawBody: string;
  signature: string;
}): boolean {
  const expected = signPayload(input.secret, input.timestamp, input.rawBody);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(input.signature, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

export function assertFreshTimestamp(
  timestampIso: string,
  skewMs: number = DEFAULT_TIMESTAMP_SKEW_MS,
  now: Date = new Date(),
): void {
  const ts = Date.parse(timestampIso);
  if (Number.isNaN(ts)) {
    throw new Error("Invalid timestamp");
  }
  if (Math.abs(now.getTime() - ts) > skewMs) {
    throw new Error("Timestamp outside allowed skew window");
  }
}
