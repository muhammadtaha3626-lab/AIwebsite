import { z } from "zod";

export const WORKFLOW_ENVELOPE_SCHEMA_VERSION = "1.0.0" as const;

export const workflowEnvelopeSchema = z.object({
  event_id: z.string().uuid(),
  event_type: z.string().min(1),
  schema_version: z.literal(WORKFLOW_ENVELOPE_SCHEMA_VERSION),
  client_id: z.string().uuid().nullable(),
  project_id: z.string().uuid().nullable(),
  job_id: z.string().uuid().nullable(),
  correlation_id: z.string().min(1),
  idempotency_key: z.string().min(8),
  timestamp: z.string().datetime(),
  payload: z.record(z.string(), z.unknown()),
});

export type WorkflowEnvelope = z.infer<typeof workflowEnvelopeSchema>;

export const workflowCallbackSchema = z.object({
  event_id: z.string().uuid(),
  event_type: z.string().min(1),
  schema_version: z.literal(WORKFLOW_ENVELOPE_SCHEMA_VERSION),
  client_id: z.string().uuid().nullable().optional(),
  project_id: z.string().uuid().nullable().optional(),
  job_id: z.string().uuid().nullable().optional(),
  correlation_id: z.string().min(1),
  idempotency_key: z.string().min(8),
  timestamp: z.string().datetime(),
  status: z.enum(["succeeded", "failed", "running"]),
  n8n_execution_id: z.string().optional(),
  workflow_run_id: z.string().uuid().optional(),
  error: z
    .object({
      code: z.string().optional(),
      message: z.string(),
    })
    .nullable()
    .optional(),
  result: z.record(z.string(), z.unknown()).optional(),
});

export type WorkflowCallback = z.infer<typeof workflowCallbackSchema>;

export type TriggerWorkflowInput = {
  eventType: string;
  clientId?: string | null;
  projectId?: string | null;
  jobId?: string | null;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  workflowPath?: string;
  /** Bounded HTTP trigger retries; defaults to N8N_MAX_TRIGGER_ATTEMPTS. */
  maxTriggerAttempts?: number;
};
