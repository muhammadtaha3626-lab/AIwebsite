import { z } from "zod";

export const participantSchema = z.object({
  email: z.string().email().optional().nullable(),
  name: z.string().trim().max(200).optional().nullable(),
  externalId: z.string().trim().max(200).optional().nullable(),
});

export const listMeetingsQuerySchema = z.object({
  q: z.string().trim().optional().default(""),
  clientId: z.string().uuid().optional(),
  provider: z.enum(["google_meet", "zoom", "teams", "manual"]).optional(),
  processingStatus: z
    .enum([
      "not_started",
      "queued",
      "processing",
      "normalised",
      "failed",
      "needs_assignment",
    ])
    .optional(),
  unassignedOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createMeetingBodySchema = z.object({
  title: z.string().trim().min(1).max(500),
  clientId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  provider: z.enum(["google_meet", "zoom", "teams", "manual"]).default("manual"),
  externalMeetingId: z.string().trim().max(500).optional().nullable(),
  meetingAt: z.string().datetime().optional().nullable(),
  participants: z.array(participantSchema).default([]),
});

export const resolveReviewBodySchema = z.object({
  clientId: z.string().uuid(),
  projectId: z.string().uuid().optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const listTranscriptsQuerySchema = z.object({
  clientId: z.string().uuid().optional(),
  meetingId: z.string().uuid().optional(),
  status: z
    .enum(["stored", "needs_review", "linked", "processed"])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
