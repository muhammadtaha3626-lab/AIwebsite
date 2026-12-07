import { describe, expect, it } from "vitest";
import {
  AUTO_FETCH_GRACE_MS,
  AUTO_FETCH_MAX_ATTEMPTS,
  isEligibleForAutoFetch,
} from "./autoFetchEligibility";

describe("isEligibleForAutoFetch", () => {
  const now = Date.parse("2026-12-01T12:00:00.000Z");

  it("allows idle Zoom/Meet after grace window", () => {
    expect(
      isEligibleForAutoFetch(
        {
          id: "m1",
          source: "google_meet",
          scheduled_at: new Date(now - AUTO_FETCH_GRACE_MS - 1).toISOString(),
          auto_fetch_status: "idle",
          provider_meta: {},
        },
        now,
      ),
    ).toBe(true);
  });

  it("rejects meetings still inside grace window", () => {
    expect(
      isEligibleForAutoFetch(
        {
          id: "m1",
          source: "zoom",
          scheduled_at: new Date(now - 60_000).toISOString(),
          auto_fetch_status: "idle",
          provider_meta: {},
        },
        now,
      ),
    ).toBe(false);
  });

  it("rejects succeeded/pending and max attempts", () => {
    expect(
      isEligibleForAutoFetch(
        {
          id: "m1",
          source: "zoom",
          scheduled_at: new Date(now - AUTO_FETCH_GRACE_MS * 2).toISOString(),
          auto_fetch_status: "succeeded",
          provider_meta: {},
        },
        now,
      ),
    ).toBe(false);

    expect(
      isEligibleForAutoFetch(
        {
          id: "m1",
          source: "zoom",
          scheduled_at: new Date(now - AUTO_FETCH_GRACE_MS * 2).toISOString(),
          auto_fetch_status: "unavailable",
          provider_meta: { auto_fetch_attempts: AUTO_FETCH_MAX_ATTEMPTS },
        },
        now,
      ),
    ).toBe(false);
  });

  it("rejects teams and missing schedule", () => {
    expect(
      isEligibleForAutoFetch(
        {
          id: "m1",
          source: "teams",
          scheduled_at: new Date(now - AUTO_FETCH_GRACE_MS * 2).toISOString(),
          auto_fetch_status: "idle",
          provider_meta: {},
        },
        now,
      ),
    ).toBe(false);
    expect(
      isEligibleForAutoFetch(
        {
          id: "m1",
          source: "google_meet",
          scheduled_at: null,
          auto_fetch_status: "idle",
          provider_meta: {},
        },
        now,
      ),
    ).toBe(false);
  });
});
