import type { RequirementsPayload } from "./schema";

export type RequirementChangeSet = {
  added: string[];
  removed: string[];
  changed: string[];
  conflicts: Array<{ id: string; description: string }>;
  missingInformation: string[];
  previousVersionId: string | null;
  previousVersionNumber: number | null;
};

function listFingerprint(values: string[]): Set<string> {
  return new Set(values.map((v) => v.trim().toLowerCase()).filter(Boolean));
}

function diffLists(before: string[], after: string[], label: string) {
  const a = listFingerprint(before);
  const b = listFingerprint(after);
  const added: string[] = [];
  const removed: string[] = [];
  for (const item of b) {
    if (!a.has(item)) added.push(`${label}: ${item}`);
  }
  for (const item of a) {
    if (!b.has(item)) removed.push(`${label}: ${item}`);
  }
  return { added, removed };
}

/**
 * Compare proposed payload against latest approved payload.
 * Approved versions are never mutated — only superseded after human approval.
 */
export function detectRequirementChanges(input: {
  previous: RequirementsPayload | null;
  previousVersionId: string | null;
  previousVersionNumber: number | null;
  proposed: RequirementsPayload;
}): RequirementChangeSet {
  const previous = input.previous;
  const proposed = input.proposed;

  if (!previous) {
    return {
      added: ["Initial requirements proposal"],
      removed: [],
      changed: [],
      conflicts: proposed.conflictingInstructions.map((c) => ({
        id: c.id,
        description: c.description,
      })),
      missingInformation: [...proposed.missingInformation],
      previousVersionId: null,
      previousVersionNumber: null,
    };
  }

  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];

  const pairs: Array<[string[], string[], string]> = [
    [previous.websiteObjectives, proposed.websiteObjectives, "objective"],
    [previous.contentRequirements, proposed.contentRequirements, "content"],
    [previous.designPreferences, proposed.designPreferences, "design"],
    [
      previous.requiredFunctionality,
      proposed.requiredFunctionality,
      "functionality",
    ],
    [previous.integrations, proposed.integrations, "integration"],
    [previous.referenceWebsites, proposed.referenceWebsites, "reference"],
    [previous.seoRequirements, proposed.seoRequirements, "seo"],
  ];

  for (const [before, after, label] of pairs) {
    const d = diffLists(before, after, label);
    added.push(...d.added);
    removed.push(...d.removed);
  }

  if (
    (previous.businessProfile.summary ?? "") !==
    (proposed.businessProfile.summary ?? "")
  ) {
    changed.push("businessProfile.summary");
  }
  if (
    (previous.targetAudience.primary ?? "") !==
    (proposed.targetAudience.primary ?? "")
  ) {
    changed.push("targetAudience.primary");
  }
  if (
    JSON.stringify(previous.sitemap) !== JSON.stringify(proposed.sitemap)
  ) {
    changed.push("sitemap");
  }
  if (
    JSON.stringify(previous.pageRequirements) !==
    JSON.stringify(proposed.pageRequirements)
  ) {
    changed.push("pageRequirements");
  }
  if (
    JSON.stringify(previous.brandColours) !==
    JSON.stringify(proposed.brandColours)
  ) {
    changed.push("brandColours");
  }
  if (
    JSON.stringify(previous.typography) !== JSON.stringify(proposed.typography)
  ) {
    changed.push("typography");
  }

  return {
    added,
    removed,
    changed,
    conflicts: proposed.conflictingInstructions.map((c) => ({
      id: c.id,
      description: c.description,
    })),
    missingInformation: [...proposed.missingInformation],
    previousVersionId: input.previousVersionId,
    previousVersionNumber: input.previousVersionNumber,
  };
}
