import { randomUUID } from "node:crypto";
import {
  WORKFLOW_ENVELOPE_SCHEMA_VERSION,
  type TriggerWorkflowInput,
  type WorkflowEnvelope,
  workflowEnvelopeSchema,
} from "@/types/n8n";

export function buildWorkflowEnvelope(
  input: TriggerWorkflowInput,
  now: Date = new Date(),
): WorkflowEnvelope {
  return workflowEnvelopeSchema.parse({
    event_id: randomUUID(),
    event_type: input.eventType,
    schema_version: WORKFLOW_ENVELOPE_SCHEMA_VERSION,
    client_id: input.clientId ?? null,
    project_id: input.projectId ?? null,
    job_id: input.jobId ?? null,
    correlation_id: randomUUID(),
    idempotency_key: input.idempotencyKey,
    timestamp: now.toISOString(),
    payload: input.payload,
  });
}
