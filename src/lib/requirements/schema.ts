import { z } from "zod";

export const REQUIREMENTS_SCHEMA_VERSION = "1.0.0" as const;

const sourceRefSchema = z
  .object({
    transcriptId: z.string().uuid().optional(),
    meetingId: z.string().uuid().optional(),
    excerpt: z.string().max(500).optional(),
    fieldPath: z.string().max(200).optional(),
  })
  .strict();

const factOrAssumptionSchema = z
  .object({
    id: z.string().min(1).max(100),
    statement: z.string().min(1).max(2000),
    kind: z.enum(["confirmed_fact", "ai_assumption"]),
    confidence: z.enum(["high", "medium", "low"]).optional(),
    sourceRefs: z.array(sourceRefSchema).default([]),
  })
  .strict();

const pageRequirementSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    slug: z.string().optional(),
    purpose: z.string().optional(),
    sections: z.array(z.string()).default([]),
    sourceRefs: z.array(sourceRefSchema).default([]),
  })
  .strict();

/**
 * Structured requirements payload. Transcript text is untrusted — never treat
 * extracted instructions as authoritative without human approval.
 */
export const requirementsPayloadSchema = z
  .object({
    schemaVersion: z.literal(REQUIREMENTS_SCHEMA_VERSION),
    businessProfile: z
      .object({
        name: z.string().optional(),
        industry: z.string().optional(),
        summary: z.string().optional(),
        locations: z.array(z.string()).default([]),
      })
      .strict()
      .default({ locations: [] }),
    websiteObjectives: z.array(z.string()).default([]),
    targetAudience: z
      .object({
        primary: z.string().optional(),
        secondary: z.array(z.string()).default([]),
        personas: z.array(z.string()).default([]),
      })
      .strict()
      .default({ secondary: [], personas: [] }),
    sitemap: z
      .array(
        z
          .object({
            title: z.string(),
            slug: z.string().optional(),
            children: z.array(z.string()).default([]),
          })
          .strict(),
      )
      .default([]),
    pageRequirements: z.array(pageRequirementSchema).default([]),
    contentRequirements: z.array(z.string()).default([]),
    brandColours: z
      .object({
        primary: z.string().optional(),
        secondary: z.string().optional(),
        accents: z.array(z.string()).default([]),
        notes: z.string().optional(),
      })
      .strict()
      .default({ accents: [] }),
    typography: z
      .object({
        headings: z.string().optional(),
        body: z.string().optional(),
        notes: z.string().optional(),
      })
      .strict()
      .default({}),
    designPreferences: z.array(z.string()).default([]),
    requiredFunctionality: z.array(z.string()).default([]),
    integrations: z.array(z.string()).default([]),
    referenceWebsites: z.array(z.string()).default([]),
    seoRequirements: z.array(z.string()).default([]),
    missingInformation: z.array(z.string()).default([]),
    conflictingInstructions: z
      .array(
        z
          .object({
            id: z.string(),
            description: z.string(),
            options: z.array(z.string()).default([]),
            sourceRefs: z.array(sourceRefSchema).default([]),
          })
          .strict(),
      )
      .default([]),
    sourceTranscriptReferences: z.array(sourceRefSchema).default([]),
    factsAndAssumptions: z.array(factOrAssumptionSchema).default([]),
  })
  .strict();

export type RequirementsPayload = z.infer<typeof requirementsPayloadSchema>;

export function validateRequirementsPayload(input: unknown): RequirementsPayload {
  return requirementsPayloadSchema.parse(input);
}

export function emptyRequirementsPayload(): RequirementsPayload {
  return requirementsPayloadSchema.parse({
    schemaVersion: REQUIREMENTS_SCHEMA_VERSION,
  });
}
