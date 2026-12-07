import { describe, expect, it } from "vitest";
import {
  assertFreshTimestamp,
  signPayload,
  verifySignature,
} from "./signing";

describe("n8n signing", () => {
  it("round-trips HMAC signatures", () => {
    const secret = "test-secret-at-least-16";
    const timestamp = "2026-11-24T15:00:00.000Z";
    const body = '{"ok":true}';
    const signature = signPayload(secret, timestamp, body);
    expect(
      verifySignature({ secret, timestamp, rawBody: body, signature }),
    ).toBe(true);
    expect(
      verifySignature({
        secret,
        timestamp,
        rawBody: body,
        signature: "deadbeef",
      }),
    ).toBe(false);
  });

  it("rejects stale timestamps", () => {
    expect(() =>
      assertFreshTimestamp("2020-01-01T00:00:00.000Z", 60_000),
    ).toThrow(/skew/i);
  });
});
