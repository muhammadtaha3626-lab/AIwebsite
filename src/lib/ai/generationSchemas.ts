import { z } from "zod";
import { aiProviders } from "./responseContract";

export const generationModes = [
  "new_design",
  "revise_design",
  "page",
  "component",
] as const;

export type GenerationMode = (typeof generationModes)[number];

const alternativeProviderSchema = z.object({
  provider: z.enum(aiProviders),
  model: z.string().min(1).max(200),
});

export const createGenerationBodySchema = z
  .object({
    provider: z.enum(aiProviders),
    model: z.string().min(1).max(200),
    requirementVersionId: z.string().uuid(),
    mode: z.enum(generationModes).default("new_design"),
    instructions: z.string().max(8000).optional().nullable(),
    baseWebsiteVersionId: z.string().uuid().optional().nullable(),
    targetPageId: z.string().max(120).optional().nullable(),
    targetComponentId: z.string().max(120).optional().nullable(),
    websiteId: z.string().uuid().optional().nullable(),
    idempotencyKey: z.string().min(8).max(200).optional(),
    /**
     * Explicit multi-provider alternatives — never auto-fanout to all providers.
     * Agency must opt in; each alternative starts a separate single-provider job.
     */
    requestAlternatives: z.boolean().optional().default(false),
    alternativeProviders: z
      .array(alternativeProviderSchema)
      .max(2)
      .optional()
      .default([]),
  })
  .superRefine((body, ctx) => {
    if (
      (body.mode === "revise_design" ||
        body.mode === "page" ||
        body.mode === "component") &&
      !body.baseWebsiteVersionId
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "baseWebsiteVersionId is required for revision / page / component generation.",
        path: ["baseWebsiteVersionId"],
      });
    }
    if (body.mode === "page" && !body.targetPageId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "targetPageId is required for page-specific generation.",
        path: ["targetPageId"],
      });
    }
    if (body.mode === "component" && !body.targetComponentId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "targetComponentId is required for component-specific generation.",
        path: ["targetComponentId"],
      });
    }
    if (body.requestAlternatives && body.alternativeProviders.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "alternativeProviders is required when requestAlternatives is true (explicit list; never all three by default).",
        path: ["alternativeProviders"],
      });
    }
    if (!body.requestAlternatives && body.alternativeProviders.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Set requestAlternatives=true to run additional providers; they are not called automatically.",
        path: ["requestAlternatives"],
      });
    }
    for (const alt of body.alternativeProviders) {
      if (alt.provider === body.provider && alt.model === body.model) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "alternativeProviders must differ from the primary provider/model.",
          path: ["alternativeProviders"],
        });
      }
    }
  });

export const listGenerationsQuerySchema = z.object({
  status: z
    .enum(["queued", "running", "succeeded", "failed", "cancelled"])
    .optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});
