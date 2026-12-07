import "server-only";

import { AppError } from "@/lib/errors";
import { detectRequirementChanges } from "@/lib/requirements/changeDetection";
import {
  emptyRequirementsPayload,
  validateRequirementsPayload,
  type RequirementsPayload,
} from "@/lib/requirements/schema";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import { buildRequirementAnalysisContext } from "./contextBuilder";
import type { SessionUser } from "@/lib/auth/session";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";

export type RequirementVersionRow = {
  id: string;
  client_id: string;
  project_id: string;
  version_number: number;
  parent_version_id: string | null;
  status: "draft" | "pending_review" | "approved" | "superseded";
  payload: RequirementsPayload | Record<string, unknown>;
  source_transcript_ids: string[];
  conflicts: unknown;
  missing_information: unknown;
  assumptions: unknown;
  confirmed_facts: unknown;
  change_summary: unknown;
  analysis_status: string;
  approved_by: string | null;
  approved_at: string | null;
  rejected_by: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  edited_payload?: unknown;
  created_at: string;
  updated_at?: string;
};

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

export async function listRequirementVersions(input: {
  projectId: string;
  status?: string;
}) {
  const supabase = await requireUserSupabase();
  let query = supabase
    .from("requirement_versions")
    .select("*")
    .eq("project_id", input.projectId)
    .order("version_number", { ascending: false });

  if (input.status) query = query.eq("status", input.status);

  const { data, error } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list requirement versions.", {
      cause: error,
    });
  }
  return (data ?? []) as RequirementVersionRow[];
}

export async function getRequirementVersion(versionId: string) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("requirement_versions")
    .select("*")
    .eq("id", versionId)
    .maybeSingle();
  if (error) {
    throw new AppError("INTERNAL", "Failed to load requirement version.", {
      cause: error,
    });
  }
  if (!data) throw new AppError("NOT_FOUND", "Requirement version not found.");
  return data as RequirementVersionRow;
}

export async function getLatestApprovedRequirements(projectId: string) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("requirement_versions")
    .select("*")
    .eq("project_id", projectId)
    .eq("status", "approved")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new AppError("INTERNAL", "Failed to load approved requirements.", {
      cause: error,
    });
  }
  return (data as RequirementVersionRow | null) ?? null;
}

/**
 * Start analysis for a verified client+project transcript.
 * Never auto-approves. Creates a pending_review draft after n8n callback.
 */
export async function startRequirementAnalysis(input: {
  clientId: string;
  projectId: string;
  transcriptId: string;
  actor?: SessionUser | null;
}) {
  if (!input.clientId || !input.projectId) {
    throw new AppError(
      "BAD_REQUEST",
      "Verified client_id and project_id are required before analysis.",
    );
  }

  const useServiceRole = !input.actor;
  const context = await buildRequirementAnalysisContext({
    clientId: input.clientId,
    projectId: input.projectId,
    transcriptId: input.transcriptId,
    useServiceRole,
  });

  const supabase = useServiceRole
    ? getSupabaseServiceClient()
    : await requireUserSupabase();

  // Avoid repeated AI analysis of unchanged transcripts + surrounding context
  if (context.skipUnchangedAnalysis) {
    return {
      jobId: null,
      skipped: true as const,
      reason: "unchanged_transcript_context",
      contextHash: context.contextHash,
      previousAnalyzedContextHash: context.previousAnalyzedContextHash,
    };
  }

  const { data: job, error: jobError } = await supabase
    .from("requirement_analysis_jobs")
    .insert({
      client_id: input.clientId,
      project_id: input.projectId,
      transcript_id: input.transcriptId,
      status: "queued",
      context_summary: {
        contextHash: context.contextHash,
        priorTranscriptIds: context.priorTranscripts.map((t) => t.id),
        hasApproved: Boolean(context.latestApproved),
        untrustedNotice: context.untrustedNotice,
      },
    })
    .select("*")
    .single();

  if (jobError || !job) {
    throw new AppError("INTERNAL", "Failed to create analysis job.", {
      cause: jobError,
    });
  }

  if (!isN8nConfigured()) {
    await supabase
      .from("requirement_analysis_jobs")
      .update({
        status: "failed",
        error: { code: "NOT_CONFIGURED", message: "n8n is not_configured" },
        finished_at: new Date().toISOString(),
      })
      .eq("id", (job as { id: string }).id);

    throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
  }

  const trigger = await triggerWorkflowAsync({
    eventType: "requirements.analyze",
    clientId: input.clientId,
    projectId: input.projectId,
    idempotencyKey: `requirements-analyze:${input.transcriptId}:${context.contextHash.slice(0, 12)}`,
    workflowPath: N8N_WEBHOOK_PATHS.requirementsAnalyze,
    payload: {
      analysis_job_id: (job as { id: string }).id,
      transcript_id: input.transcriptId,
      context_hash: context.contextHash,
      // Bounded context only — full originals remain outside the AI path
      context,
      call_selected_provider_only: true,
      track_token_usage: true,
      // AI must return requirementsPayloadSchema; transcript is untrusted.
      instructions: {
        treatTranscriptAsUntrusted: true,
        separateConfirmedFactsFromAssumptions: true,
        doNotAutoApprove: true,
        schemaVersion: "1.0.0",
        deterministicTasksExcluded: true,
      },
    },
  });

  await supabase
    .from("requirement_analysis_jobs")
    .update({
      status: "running",
      workflow_run_id:
        "workflowRunId" in trigger ? trigger.workflowRunId : null,
    })
    .eq("id", (job as { id: string }).id);

  if (input.actor) {
    await supabase.from("audit_logs").insert({
      actor_user_id: input.actor.id,
      client_id: input.clientId,
      action: "requirements.analyze.requested",
      resource_type: "requirement_analysis_jobs",
      resource_id: (job as { id: string }).id,
      metadata: { transcriptId: input.transcriptId },
    });
  }

  return {
    jobId: (job as { id: string }).id,
    skipped: false as const,
    workflowRunId:
      "workflowRunId" in trigger ? trigger.workflowRunId : undefined,
    contextHash: context.contextHash,
  };
}

export async function applyRequirementAnalysisCallback(input: {
  clientId: string;
  projectId?: string | null;
  status: "succeeded" | "failed" | "running";
  result?: Record<string, unknown>;
  error?: { message: string; code?: string } | null;
}) {
  const supabase = getSupabaseServiceClient();
  const jobId = input.result?.analysis_job_id as string | undefined;
  const transcriptId = input.result?.transcript_id as string | undefined;

  if (input.status === "failed") {
    if (jobId) {
      await supabase
        .from("requirement_analysis_jobs")
        .update({
          status: "failed",
          error: input.error ?? { message: "analysis failed" },
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);
    }
    return;
  }

  if (input.status === "running") {
    if (jobId) {
      await supabase
        .from("requirement_analysis_jobs")
        .update({ status: "running" })
        .eq("id", jobId);
    }
    return;
  }

  // succeeded — validate payload and create pending_review version (never approved)
  let payload: RequirementsPayload;
  try {
    payload = validateRequirementsPayload(input.result?.requirements ?? {});
  } catch (error) {
    if (jobId) {
      await supabase
        .from("requirement_analysis_jobs")
        .update({
          status: "failed",
          error: {
            code: "VALIDATION",
            message:
              error instanceof Error
                ? error.message
                : "Invalid requirements payload",
          },
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);
    }
    throw new AppError("BAD_REQUEST", "AI requirements payload failed validation.");
  }

  const projectId =
    input.projectId ??
    (input.result?.project_id as string | undefined) ??
    null;
  if (!projectId) {
    throw new AppError("BAD_REQUEST", "project_id required on analysis callback.");
  }

  const { data: latest } = await supabase
    .from("requirement_versions")
    .select("version_number")
    .eq("project_id", projectId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersion =
    ((latest as { version_number?: number } | null)?.version_number ?? 0) + 1;

  const { data: approved } = await supabase
    .from("requirement_versions")
    .select("id, version_number, payload")
    .eq("project_id", projectId)
    .eq("status", "approved")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  let previousPayload: RequirementsPayload | null = null;
  let previousId: string | null = null;
  let previousNumber: number | null = null;
  if (approved) {
    const row = approved as {
      id: string;
      version_number: number;
      payload: unknown;
    };
    previousId = row.id;
    previousNumber = row.version_number;
    try {
      previousPayload = validateRequirementsPayload(row.payload);
    } catch {
      previousPayload = emptyRequirementsPayload();
    }
  }

  // Optional change-detection pass via workflow result or local compute
  const changeSummary =
    (input.result?.change_summary as Record<string, unknown> | undefined) ??
    detectRequirementChanges({
      previous: previousPayload,
      previousVersionId: previousId,
      previousVersionNumber: previousNumber,
      proposed: payload,
    });

  const facts = payload.factsAndAssumptions.filter(
    (f) => f.kind === "confirmed_fact",
  );
  const assumptions = payload.factsAndAssumptions.filter(
    (f) => f.kind === "ai_assumption",
  );

  const { data: version, error: versionError } = await supabase
    .from("requirement_versions")
    .insert({
      client_id: input.clientId,
      project_id: projectId,
      version_number: nextVersion,
      parent_version_id: previousId,
      status: "pending_review",
      payload,
      source_transcript_ids: transcriptId ? [transcriptId] : [],
      conflicts: payload.conflictingInstructions,
      missing_information: payload.missingInformation,
      assumptions,
      confirmed_facts: facts,
      change_summary: changeSummary,
      analysis_status: "proposed",
      prompt_ref: (input.result?.prompt_ref as string | undefined) ?? null,
      model_ref: (input.result?.model_ref as string | undefined) ?? null,
      provider_ref: (input.result?.provider_ref as string | undefined) ?? null,
      context_hash: (input.result?.context_hash as string | undefined) ?? null,
    })
    .select("*")
    .single();

  if (versionError || !version) {
    throw new AppError("INTERNAL", "Failed to save proposed requirements.", {
      cause: versionError,
    });
  }

  if (jobId) {
    await supabase
      .from("requirement_analysis_jobs")
      .update({
        status: "proposed",
        requirement_version_id: (version as { id: string }).id,
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
  }

  // Record fingerprint so unchanged transcripts are not re-analyzed
  if (transcriptId) {
    let contextHash =
      (input.result?.context_hash as string | undefined) ?? null;
    if (!contextHash && jobId) {
      const { data: jobMeta } = await supabase
        .from("requirement_analysis_jobs")
        .select("context_summary")
        .eq("id", jobId)
        .maybeSingle();
      contextHash =
        (
          jobMeta as {
            context_summary?: { contextHash?: string };
          } | null
        )?.context_summary?.contextHash ?? null;
    }
    if (contextHash) {
      await supabase
        .from("transcripts")
        .update({
          last_analyzed_context_hash: contextHash,
          last_analyzed_at: new Date().toISOString(),
        })
        .eq("id", transcriptId)
        .eq("client_id", input.clientId);
    }
  }

  // Fire change-detection workflow for audit trail (idempotent per version)
  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "requirements.change_detection",
      clientId: input.clientId,
      projectId,
      idempotencyKey: `requirements-changes:${(version as { id: string }).id}`,
      workflowPath: N8N_WEBHOOK_PATHS.requirementsChangeDetection,
      payload: {
        requirement_version_id: (version as { id: string }).id,
        change_summary: changeSummary,
        previous_version_id: previousId,
      },
    }).catch(() => undefined);
  }

  return version as RequirementVersionRow;
}

export async function approveRequirementVersion(input: {
  versionId: string;
  actor: SessionUser;
}) {
  const supabase = await requireUserSupabase();
  const version = await getRequirementVersion(input.versionId);

  if (version.status !== "pending_review" && version.status !== "draft") {
    throw new AppError(
      "CONFLICT",
      "Only pending_review/draft versions can be approved.",
    );
  }

  // Preserve prior approved version by superseding — never mutate its payload.
  await supabase
    .from("requirement_versions")
    .update({ status: "superseded" })
    .eq("project_id", version.project_id)
    .eq("status", "approved");

  const { data, error } = await supabase
    .from("requirement_versions")
    .update({
      status: "approved",
      analysis_status: "approved",
      approved_by: input.actor.id,
      approved_at: new Date().toISOString(),
      payload: version.edited_payload
        ? validateRequirementsPayload(version.edited_payload)
        : version.payload,
    })
    .eq("id", input.versionId)
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to approve requirements.", {
      cause: error,
    });
  }

  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "requirements.approval",
      clientId: version.client_id,
      projectId: version.project_id,
      idempotencyKey: `requirements-approve:${input.versionId}`,
      workflowPath: N8N_WEBHOOK_PATHS.requirementsApproval,
      payload: {
        requirement_version_id: input.versionId,
        decision: "approved",
        actor_user_id: input.actor.id,
      },
    }).catch(() => undefined);
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: version.client_id,
    action: "requirements.approved",
    resource_type: "requirement_versions",
    resource_id: input.versionId,
    metadata: { version_number: version.version_number },
  });

  return data as RequirementVersionRow;
}

export async function rejectRequirementVersion(input: {
  versionId: string;
  actor: SessionUser;
  reason?: string | null;
}) {
  const supabase = await requireUserSupabase();
  const version = await getRequirementVersion(input.versionId);

  if (version.status !== "pending_review" && version.status !== "draft") {
    throw new AppError("CONFLICT", "Only pending versions can be rejected.");
  }

  const { data, error } = await supabase
    .from("requirement_versions")
    .update({
      status: "draft",
      analysis_status: "rejected",
      rejected_by: input.actor.id,
      rejected_at: new Date().toISOString(),
      rejection_reason: input.reason ?? null,
    })
    .eq("id", input.versionId)
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to reject requirements.", {
      cause: error,
    });
  }

  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "requirements.approval",
      clientId: version.client_id,
      projectId: version.project_id,
      idempotencyKey: `requirements-reject:${input.versionId}:${Date.now()}`,
      workflowPath: N8N_WEBHOOK_PATHS.requirementsApproval,
      payload: {
        requirement_version_id: input.versionId,
        decision: "rejected",
        reason: input.reason ?? null,
        actor_user_id: input.actor.id,
      },
    }).catch(() => undefined);
  }

  return data as RequirementVersionRow;
}

export async function editRequirementVersion(input: {
  versionId: string;
  actor: SessionUser;
  payload: unknown;
}) {
  const supabase = await requireUserSupabase();
  const version = await getRequirementVersion(input.versionId);

  if (version.status === "approved" || version.status === "superseded") {
    throw new AppError(
      "CONFLICT",
      "Approved/superseded requirements are immutable. Create a new analysis cycle instead.",
    );
  }

  const parsed = validateRequirementsPayload(input.payload);

  const { data, error } = await supabase
    .from("requirement_versions")
    .update({
      edited_payload: parsed,
      payload: parsed,
      conflicts: parsed.conflictingInstructions,
      missing_information: parsed.missingInformation,
      assumptions: parsed.factsAndAssumptions.filter(
        (f) => f.kind === "ai_assumption",
      ),
      confirmed_facts: parsed.factsAndAssumptions.filter(
        (f) => f.kind === "confirmed_fact",
      ),
      status: "pending_review",
      analysis_status: "proposed",
    })
    .eq("id", input.versionId)
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to edit requirements.", {
      cause: error,
    });
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: version.client_id,
    action: "requirements.edited",
    resource_type: "requirement_versions",
    resource_id: input.versionId,
    metadata: {},
  });

  return data as RequirementVersionRow;
}

export async function getRequirementReviewBundle(versionId: string) {
  const proposed = await getRequirementVersion(versionId);
  const previous = await getLatestApprovedRequirements(proposed.project_id);

  let previousPayload: RequirementsPayload | null = null;
  if (previous) {
    try {
      previousPayload = validateRequirementsPayload(previous.payload);
    } catch {
      previousPayload = emptyRequirementsPayload();
    }
  }

  let proposedPayload: RequirementsPayload;
  try {
    proposedPayload = validateRequirementsPayload(
      proposed.edited_payload ?? proposed.payload,
    );
  } catch {
    proposedPayload = emptyRequirementsPayload();
  }

  const changes =
    (proposed.change_summary as Record<string, unknown> | null) ??
    detectRequirementChanges({
      previous: previousPayload,
      previousVersionId: previous?.id ?? null,
      previousVersionNumber: previous?.version_number ?? null,
      proposed: proposedPayload,
    });

  return {
    previous,
    proposed,
    changes,
    conflicts: proposed.conflicts,
    missingInformation: proposed.missing_information,
    assumptions: proposed.assumptions,
    confirmedFacts: proposed.confirmed_facts,
  };
}
