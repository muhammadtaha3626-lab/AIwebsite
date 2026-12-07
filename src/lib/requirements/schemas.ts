import { z } from "zod";
import { requirementsPayloadSchema } from "./schema";

export const analyzeRequirementsBodySchema = z.object({
  transcriptId: z.string().uuid(),
  transcriptIds: z.array(z.string().uuid()).max(10).optional(),
});

export const listRequirementsQuerySchema = z.object({
  status: z
    .enum(["draft", "pending_review", "approved", "superseded"])
    .optional(),
});

export const rejectRequirementBodySchema = z.object({
  reason: z.string().max(2000).optional().nullable(),
});

export const editRequirementBodySchema = z.object({
  payload: requirementsPayloadSchema,
});
