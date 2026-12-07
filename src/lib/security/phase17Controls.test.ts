import { describe, expect, it } from "vitest";
import { isAgencyAdmin, isAgencyInternalPath, isAgencyRole } from "@/lib/auth/roles";
import { assertDeletionAllowed } from "@/lib/backups/retention";
import { looksLikeBlockedUrl } from "@/lib/qa/ssrf";
import { evaluatePublishGates } from "@/lib/qa/publishGates";
import { sanitiseErrorMessage } from "@/lib/monitoring/sanitize";
import { verifySignature, signPayload } from "@/lib/n8n/signing";

/**
 * Phase 17 security control smoke assertions — complements SECURITY_REVIEW.md.
 */
describe("Phase 17 security controls", () => {
  it("enforces RBAC surfaces for agency internals", () => {
    expect(isAgencyRole("agency_staff")).toBe(true);
    expect(isAgencyAdmin("agency_staff")).toBe(false);
    expect(isAgencyAdmin("agency_admin")).toBe(true);
    expect(isAgencyInternalPath("/backups")).toBe(true);
    expect(isAgencyInternalPath("/automations")).toBe(true);
    expect(isAgencyInternalPath("/portal")).toBe(false);
  });

  it("blocks SSRF to private networks", () => {
    expect(looksLikeBlockedUrl("http://127.0.0.1/admin")).toBe(true);
    expect(looksLikeBlockedUrl("http://10.0.0.5/")).toBe(true);
    expect(looksLikeBlockedUrl("http://192.168.1.10/")).toBe(true);
    expect(looksLikeBlockedUrl("https://example.com")).toBe(false);
  });

  it("verifies webhook HMAC signatures", () => {
    const secret = "test-hmac-secret-value-16";
    const ts = new Date().toISOString();
    const body = JSON.stringify({ ok: true });
    const sig = signPayload(secret, ts, body);
    expect(
      verifySignature({
        secret,
        timestamp: ts,
        rawBody: body,
        signature: sig,
      }),
    ).toBe(true);
    expect(
      verifySignature({
        secret,
        timestamp: ts,
        rawBody: body,
        signature: "deadbeef",
      }),
    ).toBe(false);
  });

  it("blocks backup auto-delete until retention approved", () => {
    expect(assertDeletionAllowed(null).ok).toBe(false);
    expect(
      assertDeletionAllowed({
        id: "1",
        approved: false,
        daily_keep: 30,
        monthly_keep: 12,
      }).ok,
    ).toBe(false);
  });

  it("sanitises monitoring errors (no secret leakage)", () => {
    const msg = sanitiseErrorMessage("token=supersecretvalue1234567890");
    expect(msg).not.toMatch(/supersecretvalue/);
  });

  it("denies publish without approvals / hash match", () => {
    const hash = "a".repeat(64);
    const result = evaluatePublishGates({
      actorIsAgency: true,
      websiteClientId: "c1",
      versionClientId: "c1",
      websiteId: "w1",
      versionWebsiteId: "w1",
      versionId: "v1",
      lifecycleStatus: "ready_to_publish",
      storedContentHash: hash,
      requestedContentHash: hash,
      clientApproval: null,
      agencyApproval: null,
      qaReport: { id: "q", status: "passed", content_hash: hash },
      environment: "production",
    });
    expect(result.ok).toBe(false);
  });
});
