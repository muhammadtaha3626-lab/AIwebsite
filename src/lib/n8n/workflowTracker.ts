import "server-only";

import { AppError } from "@/lib/errors";
import { getSupabaseServiceClient } from "@/lib/supabase/server";
import type { WorkflowEnvelope } from "@/types/n8n";

export async function findIdempotentRun(idempotencyKey: string) {
  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase
    .from("workflow_idempotency_keys")
    .select("*")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (error) {
    throw new AppError("INTERNAL", "Failed to read idempotency key.", {
      cause: error,
    });
  }

  return data as {
    idempotency_key: string;
    workflow_run_id: string | null;
    response_snapshot: Record<string, unknown>;
  } | null;
}

export async function createWorkflowRun(input: {
  envelope: WorkflowEnvelope;
  workflowKey: string;
  maxAttempts: number;
}) {
  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase
    .from("workflow_runs")
    .insert({
      client_id: input.envelope.client_id,
      project_id: input.envelope.project_id,
      job_id: input.envelope.job_id,
      workflow_key: input.workflowKey,
      status: "running",
      event_id: input.envelope.event_id,
      event_type: input.envelope.event_type,
      correlation_id: input.envelope.correlation_id,
      idempotency_key: input.envelope.idempotency_key,
      schema_version: input.envelope.schema_version,
      attempt_count: 1,
      max_attempts: input.maxAttempts,
      callback_status: "pending",
      summary: { payload: input.envelope.payload },
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to create workflow_runs row.", {
      cause: error,
    });
  }

  await supabase.from("workflow_idempotency_keys").insert({
    idempotency_key: input.envelope.idempotency_key,
    event_type: input.envelope.event_type,
    client_id: input.envelope.client_id,
    workflow_run_id: (data as { id: string }).id,
    job_id: input.envelope.job_id,
    response_snapshot: { status: "accepted" },
  });

  await supabase.from("workflow_events").insert({
    workflow_run_id: (data as { id: string }).id,
    client_id: input.envelope.client_id,
    event_type: "workflow.accepted",
    payload: {
      correlation_id: input.envelope.correlation_id,
      event_id: input.envelope.event_id,
    },
  });

  return data as { id: string; status: string };
}

export async function markWorkflowTriggerFailure(input: {
  workflowRunId: string;
  attempt: number;
  error: { code?: string; message: string };
}) {
  const supabase = getSupabaseServiceClient();
  await supabase
    .from("workflow_runs")
    .update({
      status: "failed",
      attempt_count: input.attempt,
      last_error: input.error,
      finished_at: new Date().toISOString(),
      callback_status: "failed",
    })
    .eq("id", input.workflowRunId);

  await supabase.from("workflow_events").insert({
    workflow_run_id: input.workflowRunId,
    event_type: "workflow.trigger_failed",
    payload: input.error,
  });

  await supabase
    .from("workflow_idempotency_keys")
    .update({
      response_snapshot: {
        status: "failed",
        error: input.error,
      },
    })
    .eq("workflow_run_id", input.workflowRunId);
}

export async function applyWorkflowCallback(input: {
  workflowRunId?: string;
  idempotencyKey: string;
  status: "succeeded" | "failed" | "running";
  n8nExecutionId?: string;
  error?: { code?: string; message: string } | null;
  result?: Record<string, unknown>;
  correlationId: string;
  /** When set, push-originated callbacks can create a tracking row. */
  eventType?: string | null;
  clientId?: string | null;
  projectId?: string | null;
}) {
  const supabase = getSupabaseServiceClient();

  let runId = input.workflowRunId;
  if (!runId) {
    const { data } = await supabase
      .from("workflow_runs")
      .select("id")
      .eq("idempotency_key", input.idempotencyKey)
      .maybeSingle();
    runId = (data as { id: string } | null)?.id;
  }

  if (!runId) {
    // Orphan failure callbacks (e.g. Error Handler) still get a tracking row.
    // Mark attempts exhausted — Error Trigger has no webhook to retry.
    if (input.status === "failed") {
      const { data: created, error: createError } = await supabase
        .from("workflow_runs")
        .insert({
          workflow_key: "00-error-handler",
          status: "failed",
          idempotency_key: input.idempotencyKey,
          correlation_id: input.correlationId,
          n8n_execution_id: input.n8nExecutionId ?? null,
          last_error: input.error ?? null,
          callback_status: "received",
          finished_at: new Date().toISOString(),
          summary: input.result ?? {},
          attempt_count: 3,
          max_attempts: 3,
        })
        .select("id")
        .single();

      if (createError || !created) {
        throw new AppError("INTERNAL", "Failed to create orphan workflow_run.", {
          cause: createError,
        });
      }

      runId = (created as { id: string }).id;
    } else if (
      // AIWP 53 pushes design results without a prior Next.js trigger.
      input.eventType === "design.concept.from_client_drive_transcript" ||
      input.idempotencyKey.startsWith("aiwp53:")
    ) {
      const { data: created, error: createError } = await supabase
        .from("workflow_runs")
        .insert({
          client_id: input.clientId ?? null,
          project_id: input.projectId ?? null,
          workflow_key: "aiwp-53-transcript-to-website-design",
          status: "running",
          event_type:
            input.eventType ?? "design.concept.from_client_drive_transcript",
          correlation_id: input.correlationId,
          idempotency_key: input.idempotencyKey,
          n8n_execution_id: input.n8nExecutionId ?? null,
          callback_status: "pending",
          summary: input.result ?? {},
          attempt_count: 1,
          max_attempts: 1,
        })
        .select("id")
        .single();

      if (createError || !created) {
        throw new AppError(
          "INTERNAL",
          "Failed to create push workflow_run for design callback.",
          { cause: createError },
        );
      }

      runId = (created as { id: string }).id;

      await supabase.from("workflow_idempotency_keys").upsert(
        {
          idempotency_key: input.idempotencyKey,
          event_type:
            input.eventType ?? "design.concept.from_client_drive_transcript",
          client_id: input.clientId ?? null,
          workflow_run_id: runId,
          response_snapshot: { status: "accepted", source: "aiwp53-push" },
        },
        { onConflict: "idempotency_key" },
      );
    } else {
      throw new AppError("NOT_FOUND", "workflow_run not found for callback.");
    }
  }

  const patch: Record<string, unknown> = {
    status: input.status === "running" ? "running" : input.status,
    n8n_execution_id: input.n8nExecutionId ?? null,
    callback_status: "received",
    last_error: input.error ?? null,
  };

  if (input.status === "succeeded" || input.status === "failed") {
    patch.finished_at = new Date().toISOString();
  }

  if (input.result) {
    patch.summary = input.result;
  }

  await supabase.from("workflow_runs").update(patch).eq("id", runId);

  await supabase.from("workflow_events").insert({
    workflow_run_id: runId,
    event_type: `workflow.callback.${input.status}`,
    payload: {
      correlation_id: input.correlationId,
      result: input.result ?? null,
      error: input.error ?? null,
    },
  });

  await supabase
    .from("workflow_idempotency_keys")
    .update({
      response_snapshot: {
        status: input.status,
        result: input.result ?? null,
        error: input.error ?? null,
      },
    })
    .eq("idempotency_key", input.idempotencyKey);

  return { workflowRunId: runId };
}
