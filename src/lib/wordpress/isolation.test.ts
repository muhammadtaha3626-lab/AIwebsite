import { describe, expect, it } from "vitest";

/**
 * Mirrors WordPress Site_Identity / Page_Updater cross-client guards.
 * PHP plugin enforces the same checks at apply time.
 */
function assertClientProjectMatch(input: {
  siteClientId: string;
  siteProjectId: string;
  requestClientId: string;
  requestProjectId: string;
}): { ok: true } | { ok: false; code: string } {
  if (input.siteClientId !== input.requestClientId) {
    return { ok: false, code: "aiwp_wp_client_mismatch" };
  }
  if (input.siteProjectId !== input.requestProjectId) {
    return { ok: false, code: "aiwp_wp_project_mismatch" };
  }
  return { ok: true };
}

describe("WordPress client/project isolation", () => {
  it("allows matching client and project", () => {
    expect(
      assertClientProjectMatch({
        siteClientId: "c1",
        siteProjectId: "p1",
        requestClientId: "c1",
        requestProjectId: "p1",
      }),
    ).toEqual({ ok: true });
  });

  it("blocks cross-client website updates", () => {
    const result = assertClientProjectMatch({
      siteClientId: "c1",
      siteProjectId: "p1",
      requestClientId: "c2",
      requestProjectId: "p1",
    });
    expect(result).toEqual({ ok: false, code: "aiwp_wp_client_mismatch" });
  });

  it("blocks cross-project updates on the same client", () => {
    const result = assertClientProjectMatch({
      siteClientId: "c1",
      siteProjectId: "p1",
      requestClientId: "c1",
      requestProjectId: "p2",
    });
    expect(result).toEqual({ ok: false, code: "aiwp_wp_project_mismatch" });
  });
});
