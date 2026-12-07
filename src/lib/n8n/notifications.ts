import "server-only";

import { sanitiseErrorMessage } from "@/lib/monitoring/sanitize";
import { getSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * Failure notification foundation: audit log + sanitised agency alert.
 * Email/in-app channels extend this later (ADR-019) without changing callers.
 * Never stores raw workflow payloads.
 */
export async function notifyWorkflowFailure(input: {
  workflowRunId: string;
  clientId?: string | null;
  projectId?: string | null;
  workflowKey?: string | null;
  correlationId: string;
  message: string;
  actorUserId?: string | null;
}): Promise<void> {
  const supabase = getSupabaseServiceClient();
  const sanitised = sanitiseErrorMessage(input.message);
  await supabase.from("audit_logs").insert({
    actor_user_id: input.actorUserId ?? null,
    client_id: input.clientId ?? null,
    action: "workflow.failure_notification",
    resource_type: "workflow_runs",
    resource_id: input.workflowRunId,
    metadata: {
      correlation_id: input.correlationId,
      message: sanitised,
      channel: "audit_log",
    },
  });
  await supabase.from("workflow_failure_alerts").insert({
    workflow_run_id: input.workflowRunId,
    client_id: input.clientId ?? null,
    project_id: input.projectId ?? null,
    workflow_key: input.workflowKey ?? "unknown",
    correlation_id: input.correlationId,
    sanitised_message: sanitised,
  });
}
