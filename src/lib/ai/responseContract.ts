import { z } from "zod";
import { websiteDocumentSchema } from "@/lib/website-schema/schema";

export const AI_RESPONSE_CONTRACT_VERSION = "1.0.0" as const;

export const aiProviders = ["openai", "gemini", "anthropic"] as const;
export type AiProvider = (typeof aiProviders)[number];

/**
 * Shared AI response contract — all providers must normalise to this shape
 * before Next.js persistence. Never treat Cursor as a provider.
 */
export const aiTokenUsageSchema = z
  .object({
    promptTokens: z.number().int().nonnegative().nullable().optional(),
    completionTokens: z.number().int().nonnegative().nullable().optional(),
    totalTokens: z.number().int().nonnegative().nullable().optional(),
    /** Provider-native usage blob when mapped fields unavailable */
    raw: z.unknown().optional(),
  })
  .strict();

export const aiCostEstimateSchema = z
  .object({
    currency: z.literal("USD").default("USD"),
    /** null when provider metadata does not permit estimation */
    amount: z.number().nonnegative().nullable(),
    basis: z.string().max(500),
    estimated: z.boolean().default(true),
  })
  .strict();

export const aiGenerationResponseSchema = z
  .object({
    contractVersion: z.literal(AI_RESPONSE_CONTRACT_VERSION),
    provider: z.enum(aiProviders),
    model: z.string().min(1).max(200),
    status: z.enum(["succeeded", "failed", "partial"]),
    website: websiteDocumentSchema.nullable(),
    tokenUsage: aiTokenUsageSchema.nullable().default(null),
    costEstimate: aiCostEstimateSchema.nullable().default(null),
    validation: z
      .object({
        ok: z.boolean(),
        attempt: z.number().int().positive(),
        maxAttempts: z.number().int().positive(),
        errors: z
          .array(
            z
              .object({
                code: z.string(),
                message: z.string(),
                path: z.string().optional(),
              })
              .strict(),
          )
          .default([]),
      })
      .strict(),
    error: z
      .object({
        code: z.string(),
        message: z.string(),
      })
      .strict()
      .nullable()
      .default(null),
    /** Must never be "cursor" */
    runtimeProvider: z
      .string()
      .refine((v) => v.toLowerCase() !== "cursor", {
        message: "Cursor must never be used as a runtime AI provider.",
      })
      .optional(),
  })
  .strict();

export type AiGenerationResponse = z.infer<typeof aiGenerationResponseSchema>;
export type AiTokenUsage = z.infer<typeof aiTokenUsageSchema>;
export type AiCostEstimate = z.infer<typeof aiCostEstimateSchema>;

export function validateAiGenerationResponse(
  input: unknown,
): AiGenerationResponse {
  return aiGenerationResponseSchema.parse(input);
}
