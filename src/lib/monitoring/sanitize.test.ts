import { describe, expect, it } from "vitest";
import {
  computeDurationMs,
  sanitiseErrorMessage,
  sanitiseForMonitoring,
} from "./sanitize";

describe("workflow monitoring sanitisation", () => {
  it("redacts secrets from error messages", () => {
    const msg = sanitiseErrorMessage(
      "Failed with api_key=sk-abc123secrettoken and Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig",
    );
    expect(msg).not.toMatch(/sk-abc/);
    expect(msg).not.toMatch(/eyJhbGci/);
    expect(msg).toMatch(/redacted/i);
  });

  it("does not expose sensitive keys from run rows", () => {
    const row = sanitiseForMonitoring({
      id: "1",
      workflow_key: "aiwp/website-qa",
      status: "failed",
      hmac_secret: "should-not-leak",
      raw_payload: { huge: true },
      last_error: { message: "token=abc123xyz", details: { body: "secret" } },
      summary: { ok: false, api_key: "x" },
    });
    expect(row).not.toHaveProperty("hmac_secret");
    expect(row).not.toHaveProperty("raw_payload");
    expect((row.summary as { api_key?: string }).api_key).toBeUndefined();
    expect(row.last_error?.message).not.toMatch(/abc123/);
  });

  it("computes duration between start and completion", () => {
    expect(
      computeDurationMs(
        "2026-11-26T01:00:00.000Z",
        "2026-11-26T01:00:05.000Z",
      ),
    ).toBe(5000);
    expect(computeDurationMs(null, null)).toBeNull();
  });
});
