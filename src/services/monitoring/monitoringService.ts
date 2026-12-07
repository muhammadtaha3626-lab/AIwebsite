import "server-only";

import { AppError } from "@/lib/errors";
import type { SessionUser } from "@/lib/auth/session";
import { isAgencyRole } from "@/lib/auth/roles";
import {
  computeDurationMs,
  sanitiseErrorMessage,
  sanitiseForMonitoring,
} from "@/lib/monitoring/sanitize";
import { canRetryWorkflowRun } from "@/lib/monitoring/retryability";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";

const KNOWN_WEBHOOK_PATHS: ReadonlySet<string> = new Set(
  Object.values(N8N_WEBHOOK_PATHS),
);

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

/**
 * Agency workflow monitoring dashboard — never returns raw execution payloads.
 */
export async function listWorkflowMonitoring(input?: {
  limit?: number;
  status?: string;
}) {
  const supabase = await requireUserSupabase();
  let q = supabase
    .from("workflow_runs")
    .select(
      "id, client_id, project_id, workflow_key, status, started_at, finished_at, attempt_count, max_attempts, correlation_id, last_error, event_type, job_id, summary",
    )
    .order("started_at", { ascending: false })
    .limit(input?.limit ?? 100);
  if (input?.status) q = q.eq("status", input.status);

  const { data, error } = await q;
  if (error) {
    throw new AppError("INTERNAL", "Failed to load workflow runs.", {
      cause: error,
    });
  }

  const clientIds = [
    ...new Set(
      (data ?? [])
        .map((r) => (r as { client_id: string | null }).client_id)
        .filter(Boolean) as string[],
    ),
  ];
  const projectIds = [
    ...new Set(
      (data ?? [])
        .map((r) => (r as { project_id: string | null }).project_id)
        .filter(Boolean) as string[],
    ),
  ];

  const clientsById: Record<string, string> = {};
  const projectsById: Record<string, string> = {};
  if (clientIds.length) {
    const { data: clients } = await supabase
      .from("clients")
      .select("id, display_name")
      .in("id", clientIds);
    for (const c of clients ?? []) {
      const row = c as { id: string; display_name: string };
      clientsById[row.id] = row.display_name;
    }
  }
  if (projectIds.length) {
    const { data: projects } = await supabase
      .from("projects")
      .select("id, name")
      .in("id", projectIds);
    for (const p of projects ?? []) {
      const row = p as { id: string; name: string };
      projectsById[row.id] = row.name;
    }
  }

  const runs = (data ?? []).map((raw) => {
    const row = raw as Record<string, unknown>;
    const safe = sanitiseForMonitoring(row);
    const started = String(safe.started_at ?? "");
    const finished =
      safe.finished_at == null ? null : String(safe.finished_at);
    const attemptCount = Number(safe.attempt_count ?? 0);
    const maxAttempts = Number(safe.max_attempts ?? 0);
    const workflowKey = String(safe.workflow_key ?? "");
    const status = String(safe.status ?? "");
    const retryGate = canRetryWorkflowRun({
      status,
      attemptCount,
      maxAttempts,
      workflowKey,
      knownWebhookPaths: KNOWN_WEBHOOK_PATHS,
    });
    return {
      id: safe.id,
      workflow_name: safe.workflow_key,
      event_type: safe.event_type,
      client_id: safe.client_id,
      client_name:
        typeof safe.client_id === "string"
          ? (clientsById[safe.client_id] ?? null)
          : null,
      project_id: safe.project_id,
      project_name:
        typeof safe.project_id === "string"
          ? (projectsById[safe.project_id] ?? null)
          : null,
      job_status: status,
      start_time: started,
      completion_time: finished,
      duration_ms: computeDurationMs(started, finished),
      retry_count: attemptCount,
      max_attempts: maxAttempts,
      can_retry: retryGate.ok,
      sanitised_error: safe.last_error?.message ?? null,
      correlation_id: safe.correlation_id,
    };
  });

  const { data: alerts } = await supabase
    .from("workflow_failure_alerts")
    .select(
      "id, workflow_run_id, client_id, project_id, workflow_key, correlation_id, sanitised_message, acknowledged, created_at",
    )
    .eq("acknowledged", false)
    .order("created_at", { ascending: false })
    .limit(50);

  return {
    runs,
    open_alerts: alerts ?? [],
    notice:
      "Sensitive workflow execution payloads are never exposed in this dashboard.",
  };
}

/**
 * Bounded manual retry — increments attempt within max_attempts.
 */
export async function retryWorkflowRun(input: {
  runId: string;
  actor: SessionUser;
}) {
  if (!isAgencyRole(input.actor.role)) {
    throw new AppError("FORBIDDEN", "Agency role required.");
  }
  if (!isN8nConfigured()) {
    throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
  }

  const supabase = await requireUserSupabase();
  const { data: run, error } = await supabase
    .from("workflow_runs")
    .select("*")
    .eq("id", input.runId)
    .maybeSingle();
  if (error || !run) {
    throw new AppError("NOT_FOUND", "Workflow run not found.", { cause: error });
  }

  const row = run as {
    id: string;
    client_id: string | null;
    project_id: string | null;
    workflow_key: string;
    event_type: string | null;
    attempt_count: number;
    max_attempts: number;
    status: string;
    correlation_id: string | null;
    idempotency_key: string | null;
    summary: Record<string, unknown> | null;
  };

  const retryGate = canRetryWorkflowRun({
    status: row.status,
    attemptCount: row.attempt_count,
    maxAttempts: row.max_attempts,
    workflowKey: row.workflow_key,
    knownWebhookPaths: KNOWN_WEBHOOK_PATHS,
  });
  if (!retryGate.ok) {
    throw new AppError("BAD_REQUEST", retryGate.reason);
  }

  const nextAttempt = row.attempt_count + 1;
  await supabase
    .from("workflow_runs")
    .update({
      attempt_count: nextAttempt,
      status: "running",
      last_error: null,
      finished_at: null,
      callback_status: "pending",
    })
    .eq("id", row.id);

  const trigger = await triggerWorkflowAsync({
    eventType: row.event_type ?? "workflow.retry",
    clientId: row.client_id,
    projectId: row.project_id,
    workflowPath: row.workflow_key,
    idempotencyKey: `retry:${row.id}:${nextAttempt}`,
    payload: {
      manual_retry: true,
      original_workflow_run_id: row.id,
      attempt: nextAttempt,
      max_attempts: row.max_attempts,
      // Do not re-send sensitive prior payloads; workflow re-fetches from durable IDs
      summary_refs: {
        correlation_id: row.correlation_id,
      },
    },
  });

  return {
    originalRunId: row.id,
    attempt: nextAttempt,
    maxAttempts: row.max_attempts,
    workflow: trigger,
    notice: "Bounded manual retry queued. Payloads remain server-side only.",
  };
}

export async function listIntegrationHealth() {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("integration_health_checks")
    .select(
      "id, integration_key, display_name, status, checked_at, latency_ms, sanitised_error, details",
    )
    .order("checked_at", { ascending: false })
    .limit(100);
  if (error) {
    throw new AppError("INTERNAL", "Failed to load health checks.", {
      cause: error,
    });
  }

  // Collapse to latest per integration_key
  const latest = new Map<string, (typeof data)[number]>();
  for (const row of data ?? []) {
    const key = (row as { integration_key: string }).integration_key;
    if (!latest.has(key)) latest.set(key, row);
  }

  return {
    checks: [...latest.values()],
    history: data ?? [],
    notice:
      "Statuses stay not_configured until live-verified. Never fabricate healthy integrations.",
  };
}

export async function triggerIntegrationHealthMonitor(input: {
  actor: SessionUser;
}) {
  if (!isN8nConfigured()) {
    throw new AppError(
      "NOT_CONFIGURED",
      "n8n integration is not_configured for health monitoring.",
    );
  }
  const trigger = await triggerWorkflowAsync({
    eventType: "integration.health_monitor",
    clientId: null,
    workflowPath: N8N_WEBHOOK_PATHS.integrationHealthMonitor,
    idempotencyKey: `health-monitor:${Date.now()}`,
    payload: {
      requested_by: input.actor.id,
      integrations: [
        "n8n",
        "supabase",
        "google_drive",
        "wordpress",
        "openai",
        "gemini",
        "anthropic",
        "backup_s3",
        "qa_runner",
      ],
    },
  });
  return { workflow: trigger };
}

export async function applyMonitoringWorkflowCallback(input: {
  eventType: string;
  status: string;
  result?: Record<string, unknown> | null;
  error?: unknown;
  clientId?: string | null;
  projectId?: string | null;
  correlationId?: string | null;
  workflowRunId?: string | null;
  workflowKey?: string | null;
}) {
  const supabase = getSupabaseServiceClient();

  if (input.eventType === "workflow.failure_notification") {
    const msg = sanitiseErrorMessage(
      input.result?.sanitised_message ??
        input.error ??
        "Workflow failure notification",
    );
    await supabase.from("workflow_failure_alerts").insert({
      workflow_run_id:
        (typeof input.result?.workflow_run_id === "string"
          ? input.result.workflow_run_id
          : null) ??
        input.workflowRunId ??
        null,
      client_id: input.clientId ?? null,
      project_id: input.projectId ?? null,
      workflow_key:
        (typeof input.result?.workflow_key === "string"
          ? input.result.workflow_key
          : null) ??
        input.workflowKey ??
        "unknown",
      correlation_id: input.correlationId ?? null,
      sanitised_message: msg,
    });
    return;
  }

  if (input.eventType === "integration.health_monitor") {
    const checks = Array.isArray(input.result?.checks)
      ? (input.result!.checks as Array<Record<string, unknown>>)
      : [];
    for (const check of checks) {
      await supabase.from("integration_health_checks").insert({
        integration_key: String(check.integration_key ?? "unknown"),
        display_name: String(check.display_name ?? check.integration_key),
        status: String(check.status ?? "unknown"),
        latency_ms:
          typeof check.latency_ms === "number" ? check.latency_ms : null,
        details: {
          // Keep details minimal; strip obvious secrets
          note: check.note ?? null,
          live_verified: check.live_verified === true,
        },
        sanitised_error: check.error
          ? sanitiseErrorMessage(check.error)
          : null,
        workflow_run_id: input.workflowRunId ?? null,
        checked_at: new Date().toISOString(),
      });
    }
  }
}

export async function acknowledgeFailureAlert(input: {
  alertId: string;
  actor: SessionUser;
}) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("workflow_failure_alerts")
    .update({
      acknowledged: true,
      acknowledged_by: input.actor.id,
      acknowledged_at: new Date().toISOString(),
    })
    .eq("id", input.alertId)
    .select("id")
    .single();
  if (error || !data) {
    throw new AppError("NOT_FOUND", "Alert not found.", { cause: error });
  }
  return { alert: data };
}
