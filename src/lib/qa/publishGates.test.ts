import { describe, expect, it } from "vitest";
import { evaluatePublishGates } from "./publishGates";
import { looksLikeBlockedUrl } from "./ssrf";
import { LIFECYCLE_STATUSES } from "./checks";

const versionId = "11111111-1111-4111-8111-111111111111";
const websiteId = "22222222-2222-4222-8222-222222222222";
const clientId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const hash = "a".repeat(64);
const otherHash = "b".repeat(64);

function baseInput(overrides: Record<string, unknown> = {}) {
  return {
    actorIsAgency: true,
    websiteClientId: clientId,
    versionClientId: clientId,
    websiteId,
    versionWebsiteId: websiteId,
    versionId,
    lifecycleStatus: "ready_to_publish",
    storedContentHash: hash,
    requestedContentHash: hash,
    clientApproval: {
      id: "c1",
      status: "approved",
      content_hash: hash,
      website_version_id: versionId,
    },
    agencyApproval: {
      id: "a1",
      status: "approved",
      content_hash: hash,
      website_version_id: versionId,
    },
    qaReport: { id: "q1", status: "passed", content_hash: hash },
    environment: "production" as const,
    ...overrides,
  };
}

describe("publish gates", () => {
  it("allows a fully approved matching version", () => {
    const result = evaluatePublishGates(baseInput());
    expect(result.ok).toBe(true);
  });

  it("rejects unapproved versions (missing client approval)", () => {
    const result = evaluatePublishGates(baseInput({ clientApproval: null }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failures.some((f) => /client approval/i.test(f.message))).toBe(
        true,
      );
    }
  });

  it("rejects missing agency authorisation", () => {
    const result = evaluatePublishGates(baseInput({ agencyApproval: null }));
    expect(result.ok).toBe(false);
  });

  it("rejects modified versions (content hash mismatch)", () => {
    const result = evaluatePublishGates(
      baseInput({ requestedContentHash: otherHash }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failures.some((f) => /modified/i.test(f.message))).toBe(
        true,
      );
    }
  });

  it("rejects when QA did not pass", () => {
    const result = evaluatePublishGates(
      baseInput({ qaReport: { id: "q1", status: "failed", content_hash: hash } }),
    );
    expect(result.ok).toBe(false);
  });

  it("rejects when lifecycle is not ready_to_publish", () => {
    const result = evaluatePublishGates(
      baseInput({ lifecycleStatus: "client_approved" }),
    );
    expect(result.ok).toBe(false);
  });

  it("rejects non-agency actors", () => {
    const result = evaluatePublishGates(baseInput({ actorIsAgency: false }));
    expect(result.ok).toBe(false);
  });
});

describe("QA SSRF policy", () => {
  it("blocks private and localhost targets", () => {
    expect(looksLikeBlockedUrl("http://127.0.0.1/")).toBe(true);
    expect(looksLikeBlockedUrl("http://localhost/admin")).toBe(true);
    expect(looksLikeBlockedUrl("http://192.168.1.10/")).toBe(true);
    expect(looksLikeBlockedUrl("http://10.0.0.5/")).toBe(true);
    expect(looksLikeBlockedUrl("ftp://example.com")).toBe(true);
  });

  it("allows normal public https URLs heuristically", () => {
    expect(looksLikeBlockedUrl("https://staging.example.com/")).toBe(false);
  });
});

describe("lifecycle states", () => {
  it("includes the full approval/publish state machine", () => {
    expect(LIFECYCLE_STATUSES).toEqual(
      expect.arrayContaining([
        "draft",
        "generated",
        "qa_pending",
        "qa_failed",
        "agency_review",
        "client_review",
        "client_approved",
        "ready_to_publish",
        "publishing",
        "published",
        "publishing_failed",
      ]),
    );
  });
});
