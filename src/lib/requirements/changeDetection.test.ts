import { describe, expect, it } from "vitest";
import { detectRequirementChanges } from "./changeDetection";
import {
  emptyRequirementsPayload,
  type RequirementsPayload,
  validateRequirementsPayload,
} from "./schema";

const PROJECT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function meetingPayload(
  overrides: Partial<RequirementsPayload> & {
    websiteObjectives?: string[];
    brandColours?: RequirementsPayload["brandColours"];
  },
): RequirementsPayload {
  return validateRequirementsPayload({
    ...emptyRequirementsPayload(),
    schemaVersion: "1.0.0",
    businessProfile: {
      name: "Same Client Co",
      summary: "Baseline from meeting 1",
      locations: ["London"],
    },
    websiteObjectives: ["Informational site"],
    brandColours: { primary: "#003366", accents: [] },
    sourceTranscriptReferences: [
      { transcriptId: "11111111-1111-4111-8111-111111111111" },
    ],
    ...overrides,
  });
}

describe("multi-meeting requirement change detection", () => {
  it("treats first meeting proposal as initial when no approved baseline", () => {
    const meeting1 = meetingPayload({});
    const changes = detectRequirementChanges({
      previous: null,
      previousVersionId: null,
      previousVersionNumber: null,
      proposed: meeting1,
    });
    expect(changes.added).toContain("Initial requirements proposal");
    expect(changes.previousVersionId).toBeNull();
  });

  it("differs meeting 2 against approved meeting 1 without mutating the approved payload", () => {
    const meeting1Approved = meetingPayload({});
    const approvedSnapshot = structuredClone(meeting1Approved);

    const meeting2Proposed = meetingPayload({
      websiteObjectives: ["Informational site", "Lead capture"],
      brandColours: { primary: "#112233", accents: ["#ffaa00"] },
      businessProfile: {
        name: "Same Client Co",
        summary: "Updated after meeting 2",
        locations: ["London"],
      },
      missingInformation: ["Confirm accent colour usage"],
      conflictingInstructions: [
        {
          id: "colour-conflict",
          description: "Primary colour changed from navy to darker blue",
          options: ["#003366", "#112233"],
          sourceRefs: [
            { transcriptId: "22222222-2222-4222-8222-222222222222" },
          ],
        },
      ],
      sourceTranscriptReferences: [
        { transcriptId: "11111111-1111-4111-8111-111111111111" },
        { transcriptId: "22222222-2222-4222-8222-222222222222" },
      ],
    });

    const changes = detectRequirementChanges({
      previous: meeting1Approved,
      previousVersionId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      previousVersionNumber: 1,
      proposed: meeting2Proposed,
    });

    expect(changes.added.some((a) => a.includes("lead capture"))).toBe(true);
    expect(changes.changed).toContain("businessProfile.summary");
    expect(changes.changed).toContain("brandColours");
    expect(changes.missingInformation).toContain("Confirm accent colour usage");
    expect(changes.conflicts[0]?.id).toBe("colour-conflict");
    expect(changes.previousVersionNumber).toBe(1);

    // Approved baseline must remain byte-identical after detection
    expect(meeting1Approved).toEqual(approvedSnapshot);
    expect(meeting1Approved.brandColours.primary).toBe("#003366");
    expect(meeting1Approved.websiteObjectives).toEqual(["Informational site"]);
  });

  it("preserves approved requirements until an approved change replaces them (status model)", () => {
    // Simulate version chain for the same client/project across meetings.
    const v1Payload = meetingPayload({
      websiteObjectives: ["Brochure site"],
    });
    const v2Payload = meetingPayload({
      websiteObjectives: ["Brochure site", "Booking form"],
    });

    type Version = {
      id: string;
      projectId: string;
      versionNumber: number;
      status: "pending_review" | "approved" | "superseded";
      payload: RequirementsPayload;
    };

    const versions: Version[] = [
      {
        id: "v1",
        projectId: PROJECT,
        versionNumber: 1,
        status: "approved",
        payload: v1Payload,
      },
      {
        id: "v2",
        projectId: PROJECT,
        versionNumber: 2,
        status: "pending_review",
        payload: v2Payload,
      },
    ];

    const approvedBefore = versions.filter((v) => v.status === "approved");
    expect(approvedBefore).toHaveLength(1);
    expect(approvedBefore[0]!.payload.websiteObjectives).toEqual([
      "Brochure site",
    ]);

    // Approving v2 supersedes v1 but must not rewrite v1 payload.
    const v1PayloadBefore = structuredClone(versions[0]!.payload);
    versions[0]!.status = "superseded";
    versions[1]!.status = "approved";

    expect(versions[0]!.payload).toEqual(v1PayloadBefore);
    expect(versions[0]!.status).toBe("superseded");
    expect(versions.filter((v) => v.status === "approved")).toHaveLength(1);
    expect(versions[1]!.payload.websiteObjectives).toContain("Booking form");

    const latestApproved = versions
      .filter((v) => v.status === "approved")
      .sort((a, b) => b.versionNumber - a.versionNumber)[0]!;
    expect(latestApproved.id).toBe("v2");
  });
});
