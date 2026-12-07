import { describe, expect, it } from "vitest";
import {
  emptyRequirementsPayload,
  REQUIREMENTS_SCHEMA_VERSION,
  validateRequirementsPayload,
} from "./schema";

describe("requirements schema", () => {
  it("builds an empty valid payload", () => {
    const empty = emptyRequirementsPayload();
    expect(empty.schemaVersion).toBe(REQUIREMENTS_SCHEMA_VERSION);
    expect(empty.factsAndAssumptions).toEqual([]);
    expect(empty.missingInformation).toEqual([]);
  });

  it("separates confirmed facts from AI assumptions and keeps source refs", () => {
    const transcriptId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const payload = validateRequirementsPayload({
      schemaVersion: "1.0.0",
      businessProfile: { name: "Acme", locations: [] },
      websiteObjectives: ["Lead gen"],
      factsAndAssumptions: [
        {
          id: "f1",
          statement: "Client named Acme",
          kind: "confirmed_fact",
          confidence: "high",
          sourceRefs: [{ transcriptId, fieldPath: "businessProfile.name" }],
        },
        {
          id: "a1",
          statement: "Likely B2B audience",
          kind: "ai_assumption",
          confidence: "low",
          sourceRefs: [{ transcriptId }],
        },
      ],
      sourceTranscriptReferences: [{ transcriptId }],
      conflictingInstructions: [
        {
          id: "c1",
          description: "Blue vs green primary colour",
          options: ["blue", "green"],
          sourceRefs: [{ transcriptId }],
        },
      ],
      missingInformation: ["Confirm typography"],
    });

    const facts = payload.factsAndAssumptions.filter(
      (f) => f.kind === "confirmed_fact",
    );
    const assumptions = payload.factsAndAssumptions.filter(
      (f) => f.kind === "ai_assumption",
    );
    expect(facts).toHaveLength(1);
    expect(assumptions).toHaveLength(1);
    expect(payload.sourceTranscriptReferences[0]?.transcriptId).toBe(
      transcriptId,
    );
    expect(payload.conflictingInstructions[0]?.description).toContain("Blue");
  });

  it("rejects unknown keys (strict)", () => {
    expect(() =>
      validateRequirementsPayload({
        schemaVersion: "1.0.0",
        unexpected: true,
      }),
    ).toThrow();
  });
});
