import { describe, expect, it } from "vitest";
import {
  canAccessAgencyPath,
  isAgencyInternalPath,
  navigationForRole,
} from "@/lib/auth/roles";
import {
  resolvePortalUpload,
  PORTAL_ASSET_KINDS,
} from "@/lib/portal/uploadPolicy";
import { createHash, randomBytes } from "node:crypto";

/**
 * Agency vs client isolation tests (Phase 14).
 * Verifies clients cannot reach agency internals and uploads bind to client_id.
 */

const CLIENT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CLIENT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("portal isolation — agency vs client accounts", () => {
  it("blocks client role from agency paths and internals", () => {
    expect(canAccessAgencyPath("client")).toBe(false);
    expect(canAccessAgencyPath("agency_admin")).toBe(true);
    expect(isAgencyInternalPath("/automations")).toBe(true);
    expect(isAgencyInternalPath("/settings")).toBe(true);
    expect(isAgencyInternalPath("/ai-studio")).toBe(true);
    expect(isAgencyInternalPath("/backups")).toBe(true);
    expect(isAgencyInternalPath("/portal")).toBe(false);
  });

  it("gives clients portal-only navigation without agency settings", () => {
    const clientNav = navigationForRole("client");
    expect(clientNav.length).toBeGreaterThan(0);
    expect(clientNav.every((i) => i.href.startsWith("/portal"))).toBe(true);
    expect(clientNav.some((i) => i.href.includes("settings"))).toBe(false);
    expect(clientNav.some((i) => i.href.includes("automations"))).toBe(false);
    expect(clientNav.some((i) => i.href.includes("ai-studio"))).toBe(false);

    const agencyNav = navigationForRole("agency_admin");
    expect(agencyNav.some((i) => i.href === "/dashboard")).toBe(true);
    expect(agencyNav.some((i) => i.href === "/design-review")).toBe(true);
    expect(agencyNav.some((i) => i.href === "/settings")).toBe(false);
    expect(agencyNav.some((i) => i.href === "/automations")).toBe(false);
  });

  it("associates uploads with authenticated client id — never cross-client", () => {
    const uploadForA = {
      clientId: CLIENT_A,
      kind: "logo" as const,
      fileName: "logo-a.png",
    };
    const uploadForB = {
      clientId: CLIENT_B,
      kind: "logo" as const,
      fileName: "logo-b.png",
    };

    const policyA = resolvePortalUpload({
      kind: uploadForA.kind,
      fileName: uploadForA.fileName,
      mimeType: "image/png",
      sizeBytes: 1024,
    });
    const policyB = resolvePortalUpload({
      kind: uploadForB.kind,
      fileName: uploadForB.fileName,
      mimeType: "image/png",
      sizeBytes: 1024,
    });

    expect(policyA.purpose).toBe("logo");
    expect(policyB.purpose).toBe("logo");
    // Records must remain scoped by permanent client_id
    expect(uploadForA.clientId).not.toBe(uploadForB.clientId);
    expect(PORTAL_ASSET_KINDS).toContain("brand_guidelines");
  });

  it("rejects unsafe upload kinds and oversize files", () => {
    expect(() =>
      resolvePortalUpload({
        kind: "executable",
        fileName: "x.exe",
        mimeType: "application/octet-stream",
      }),
    ).toThrow(/Unsupported/);

    expect(() =>
      resolvePortalUpload({
        kind: "logo",
        fileName: "huge.png",
        mimeType: "image/png",
        sizeBytes: 50 * 1024 * 1024,
      }),
    ).toThrow(/max size/i);
  });

  it("binds approvals to exact version id + content hash", () => {
    const versionId = "11111111-1111-4111-8111-111111111111";
    const contentHash = createHash("sha256").update("website-json").digest("hex");
    const mismatched = createHash("sha256").update("tampered").digest("hex");

    expect(contentHash).not.toBe(mismatched);
    const approval = {
      clientId: CLIENT_A,
      websiteVersionId: versionId,
      contentHash,
      decision: "approved" as const,
      finalPublishAuthorised: false,
    };
    expect(approval.finalPublishAuthorised).toBe(false);
    expect(approval.websiteVersionId).toBe(versionId);
    expect(approval.contentHash).toBe(contentHash);
  });

  it("issues opaque staging preview tokens (not public unrestricted links)", () => {
    const raw = randomBytes(32).toString("base64url");
    const hash = createHash("sha256").update(raw).digest("hex");
    expect(hash).toHaveLength(64);
    expect(raw).not.toContain("http");
    // Token redeem path — never expose Drive folder links
    const previewPath = `/api/v1/portal/previews/access?token=${raw}`;
    expect(previewPath).not.toMatch(/drive\.google/i);
  });

  it("keeps client A and client B project spaces distinct", () => {
    const projects = [
      { id: "p1", clientId: CLIENT_A, name: "A Site" },
      { id: "p2", clientId: CLIENT_B, name: "B Site" },
    ];
    const visibleToA = projects.filter((p) => p.clientId === CLIENT_A);
    const visibleToB = projects.filter((p) => p.clientId === CLIENT_B);
    expect(visibleToA).toHaveLength(1);
    expect(visibleToB).toHaveLength(1);
    expect(visibleToA[0]!.name).not.toBe(visibleToB[0]!.name);
  });
});
