import { describe, expect, it } from "vitest";
import { getHealthStatus } from "./getHealthStatus";

describe("getHealthStatus", () => {
  it("returns ok status with not_configured supabase by default", () => {
    const fixed = new Date("2026-11-24T12:00:00.000Z");
    const result = getHealthStatus(fixed);
    expect(result.status).toBe("ok");
    expect(result.phase).toBe(17);
    expect(result.timestamp).toBe("2026-11-24T12:00:00.000Z");
    expect(result.integrations.supabase).toBe("not_configured");
  });
});
