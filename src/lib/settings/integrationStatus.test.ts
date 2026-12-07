import { describe, expect, it } from "vitest";
import {
  buildSettingsIntegrations,
  interpretAiProviders,
  interpretN8nHealth,
  interpretStoredHealth,
  interpretSupabaseHealth,
  noteActiveOnN8n,
  preferProbe,
  type ProbeResult,
} from "./integrationStatus";

const missing: ProbeResult = { state: "missing" };

describe("buildSettingsIntegrations", () => {
  it("keeps every integration not_configured until a probe succeeds", () => {
    const rows = buildSettingsIntegrations({
      supabase: missing,
      n8n: missing,
      googleDrive: missing,
      wordpress: missing,
      aiProviders: missing,
    });
    expect(rows.map((row) => row.status)).toEqual([
      "not_configured",
      "not_configured",
      "not_configured",
      "not_configured",
      "not_configured",
    ]);
  });

  it("marks only successful live probes as configured", () => {
    const rows = buildSettingsIntegrations({
      supabase: { state: "ok", detail: "Auth health check succeeded" },
      n8n: { state: "ok", detail: "Health webhook returned ok" },
      googleDrive: missing,
      wordpress: { state: "error", detail: "Live check is unhealthy" },
      aiProviders: missing,
    });
    expect(rows.find((row) => row.key === "supabase")?.status).toBe(
      "configured",
    );
    expect(rows.find((row) => row.key === "n8n")?.status).toBe("configured");
    expect(rows.find((row) => row.key === "googleDrive")?.status).toBe(
      "not_configured",
    );
    expect(rows.find((row) => row.key === "wordpress")?.status).toBe("error");
    expect(rows.find((row) => row.key === "aiProviders")?.status).toBe(
      "not_configured",
    );
  });
});

describe("interpretSupabaseHealth", () => {
  it("accepts only an HTTP 200 JSON health response", () => {
    expect(interpretSupabaseHealth(200, true).state).toBe("ok");
    expect(interpretSupabaseHealth(200, false).state).toBe("error");
    expect(interpretSupabaseHealth(401, true).state).toBe("error");
  });
});

describe("interpretN8nHealth", () => {
  it("requires the project health webhook payload", () => {
    expect(
      interpretN8nHealth(200, { status: "ok", service: "aiwp-n8n-health" })
        .state,
    ).toBe("ok");
    expect(interpretN8nHealth(200, { status: "ok" }).state).toBe("error");
    expect(interpretN8nHealth(404, { status: "ok" }).state).toBe("error");
  });
});

describe("interpretStoredHealth", () => {
  it("ignores a healthy row that is not live-verified", () => {
    expect(
      interpretStoredHealth({ status: "healthy", liveVerified: false }).state,
    ).toBe("missing");
  });

  it("accepts a live-verified healthy row and surfaces a failed live check", () => {
    expect(
      interpretStoredHealth({ status: "healthy", liveVerified: true }).state,
    ).toBe("ok");
    expect(
      interpretStoredHealth({ status: "unhealthy", liveVerified: true }).state,
    ).toBe("error");
  });
});

describe("preferProbe", () => {
  it("keeps a successful result ahead of a missing or failed one", () => {
    expect(
      preferProbe(
        { state: "missing" },
        { state: "ok", detail: "Live-verified health check" },
      ).state,
    ).toBe("ok");
    expect(
      preferProbe(
        { state: "error", detail: "failed" },
        { state: "missing" },
      ).state,
    ).toBe("error");
  });
});

describe("noteActiveOnN8n", () => {
  it("records an active n8n workflow without marking it configured", () => {
    const probe = noteActiveOnN8n(
      { state: "missing" },
      true,
      "Google Drive workflows are active on n8n. No live Drive call has been verified.",
    );
    const [row] = buildSettingsIntegrations({
      supabase: { state: "missing" },
      n8n: { state: "missing" },
      googleDrive: probe,
      wordpress: { state: "missing" },
      aiProviders: { state: "missing" },
    }).filter((item) => item.key === "googleDrive");
    expect(row?.status).toBe("not_configured");
    expect(row?.detail).toContain("active on n8n");
  });

  it("keeps a live-verified result ahead of webhook registration", () => {
    expect(
      noteActiveOnN8n(
        { state: "ok", detail: "Live-verified health check" },
        true,
        "active",
      ).state,
    ).toBe("ok");
  });
});

describe("interpretAiProviders", () => {
  it("does not treat a configured catalogue row as live until it is verified", () => {
    expect(
      interpretAiProviders([
        { live_verified: false, integration_status: "configured" },
      ]).state,
    ).toBe("missing");
    expect(
      interpretAiProviders([
        { live_verified: true, integration_status: "configured" },
      ]).state,
    ).toBe("ok");
  });
});
