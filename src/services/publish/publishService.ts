import "server-only";

import { AppError } from "@/lib/errors";
import type { SessionUser } from "@/lib/auth/session";
import { isAgencyRole } from "@/lib/auth/roles";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import {
  evaluatePublishGates,
  type PublishGateFailure,
} from "@/lib/qa/publishGates";
import { assertSafeExternalHttpUrl } from "@/lib/qa/ssrf";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";

export type { PublishGateFailure };
export { evaluatePublishGates };

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

export async function grantAgencyPublishAuthorisation(input: {
  versionId: string;
  contentHash: string;
  actor: SessionUser;
  comment?: string | null;
}) {
  if (!isAgencyRole(input.actor.role)) {
    throw new AppError("FORBIDDEN", "Agency role required.");
  }
  const supabase = await requireUserSupabase();
  const { data: version } = await supabase
    .from("website_versions")
    .select("id, client_id, project_id, website_id, content_hash")
    .eq("id", input.versionId)
    .maybeSingle();
  if (!version) {
    throw new AppError("NOT_FOUND", "Version not found.");
  }
  const ver = version as {
    id: string;
    client_id: string;
    project_id: string;
    website_id: string;
    content_hash: string;
  };
  if (ver.content_hash !== input.contentHash) {
    throw new AppError(
      "CONFLICT",
      "Content hash mismatch — cannot authorise a modified version.",
    );
  }

  const { data, error } = await supabase
    .from("approvals")
    .insert({
      client_id: ver.client_id,
      website_version_id: ver.id,
      content_hash: input.contentHash,
      approver_user_id: input.actor.id,
      scope: "agency_publish",
      status: "approved",
      decision: "approved",
      comment: input.comment ?? null,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to record agency authorisation.", {
      cause: error,
    });
  }

  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "website.publishing_authorisation",
      clientId: ver.client_id,
      projectId: ver.project_id,
      workflowPath: N8N_WEBHOOK_PATHS.publishingAuthorisation,
      idempotencyKey: `agency-auth:${ver.id}:${(data as { id: string }).id}`,
      payload: {
        approval_id: (data as { id: string }).id,
        website_version_id: ver.id,
        content_hash: input.contentHash,
        website_id: ver.website_id,
      },
    }).catch(() => undefined);
  }

  return data;
}

/**
 * Start publish: verify all gates, create pre-publish backup, enqueue n8n publish.
 */
export async function startPublish(input: {
  versionId: string;
  contentHash: string;
  environment: "staging" | "production";
  actor: SessionUser;
  idempotencyKey?: string;
}) {
  if (!isAgencyRole(input.actor.role)) {
    throw new AppError("FORBIDDEN", "Only authorised agency users may publish.");
  }

  const supabase = await requireUserSupabase();
  const { data: version } = await supabase
    .from("website_versions")
    .select("*")
    .eq("id", input.versionId)
    .maybeSingle();
  if (!version) {
    throw new AppError("NOT_FOUND", "Website version not found.");
  }
  const ver = version as {
    id: string;
    client_id: string;
    project_id: string;
    website_id: string;
    content_hash: string;
    lifecycle_status: string;
    website_json: unknown;
  };

  const { data: website } = await supabase
    .from("websites")
    .select("*")
    .eq("id", ver.website_id)
    .eq("client_id", ver.client_id)
    .maybeSingle();
  if (!website) {
    throw new AppError("NOT_FOUND", "Website not found.");
  }
  const site = website as {
    id: string;
    client_id: string;
    project_id: string;
    staging_url: string | null;
    production_url: string | null;
    published_version_id: string | null;
  };

  const [{ data: clientApproval }, { data: agencyApproval }, { data: qa }] =
    await Promise.all([
      supabase
        .from("approvals")
        .select("id, status, content_hash, website_version_id")
        .eq("website_version_id", ver.id)
        .eq("scope", "client_version")
        .eq("status", "approved")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("approvals")
        .select("id, status, content_hash, website_version_id")
        .eq("website_version_id", ver.id)
        .eq("scope", "agency_publish")
        .eq("status", "approved")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("qa_reports")
        .select("id, status, content_hash")
        .eq("website_version_id", ver.id)
        .eq("status", "passed")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  const gates = evaluatePublishGates({
    actorIsAgency: isAgencyRole(input.actor.role),
    websiteClientId: site.client_id,
    versionClientId: ver.client_id,
    websiteId: site.id,
    versionWebsiteId: ver.website_id,
    versionId: ver.id,
    lifecycleStatus: ver.lifecycle_status,
    storedContentHash: ver.content_hash,
    requestedContentHash: input.contentHash,
    clientApproval: clientApproval as never,
    agencyApproval: agencyApproval as never,
    qaReport: qa as never,
    environment: input.environment,
  });

  if (!gates.ok) {
    throw new AppError(
      "FORBIDDEN",
      gates.failures[0]?.message ?? "Publish gates failed.",
      { details: { failures: gates.failures } },
    );
  }

  if (!isN8nConfigured()) {
    throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
  }

  // Pre-publishing backup
  const { data: backup, error: backupErr } = await supabase
    .from("backups")
    .insert({
      client_id: ver.client_id,
      scope: `pre_publish:${site.id}:${ver.id}`,
      storage_target: "drive_backups",
      status: "pending",
      integrity: {
        website_version_id: ver.id,
        content_hash: ver.content_hash,
        previous_published_version_id: site.published_version_id,
      },
    })
    .select("*")
    .single();

  if (backupErr || !backup) {
    throw new AppError("INTERNAL", "Failed to create pre-publishing backup.", {
      cause: backupErr,
    });
  }

  const idem =
    input.idempotencyKey ??
    `publish:${ver.id}:${input.contentHash}:${input.environment}`;

  const { data: job, error: jobErr } = await supabase
    .from("publish_jobs")
    .insert({
      client_id: ver.client_id,
      project_id: ver.project_id,
      website_id: site.id,
      website_version_id: ver.id,
      content_hash: input.contentHash,
      environment: input.environment,
      status: "queued",
      client_approval_id: (clientApproval as { id: string }).id,
      agency_approval_id: (agencyApproval as { id: string }).id,
      qa_report_id: (qa as { id: string }).id,
      backup_id: (backup as { id: string }).id,
      idempotency_key: idem,
      created_by: input.actor.id,
    })
    .select("*")
    .single();

  if (jobErr?.code === "23505") {
    const { data: existing } = await supabase
      .from("publish_jobs")
      .select("*")
      .eq("idempotency_key", idem)
      .maybeSingle();
    if (existing) return { job: existing, duplicate: true as const };
  }
  if (jobErr || !job) {
    throw new AppError("INTERNAL", "Failed to create publish job.", {
      cause: jobErr,
    });
  }

  await supabase
    .from("website_versions")
    .update({ lifecycle_status: "publishing" })
    .eq("id", ver.id);
  await supabase
    .from("websites")
    .update({ lifecycle_status: "publishing" })
    .eq("id", site.id);

  // Authorisation workflow then publishing workflow
  await triggerWorkflowAsync({
    eventType: "website.publishing_authorisation",
    clientId: ver.client_id,
    projectId: ver.project_id,
    workflowPath: N8N_WEBHOOK_PATHS.publishingAuthorisation,
    idempotencyKey: `pub-auth:${(job as { id: string }).id}`,
    payload: {
      publish_job_id: (job as { id: string }).id,
      website_version_id: ver.id,
      content_hash: input.contentHash,
      environment: input.environment,
      backup_id: (backup as { id: string }).id,
    },
  }).catch(() => undefined);

  const trigger = await triggerWorkflowAsync({
    eventType: "website.publish",
    clientId: ver.client_id,
    projectId: ver.project_id,
    workflowPath: N8N_WEBHOOK_PATHS.websitePublishing,
    idempotencyKey: idem,
    payload: {
      publish_job_id: (job as { id: string }).id,
      website_id: site.id,
      website_version_id: ver.id,
      content_hash: input.contentHash,
      environment: input.environment,
      backup_id: (backup as { id: string }).id,
      client_approval_id: (clientApproval as { id: string }).id,
      agency_approval_id: (agencyApproval as { id: string }).id,
      qa_report_id: (qa as { id: string }).id,
      // Publish only the approved website state (version snapshot)
      approved_state: true,
    },
  });

  await supabase
    .from("publish_jobs")
    .update({ workflow_run_id: trigger.workflowRunId, status: "publishing" })
    .eq("id", (job as { id: string }).id);

  return {
    job,
    backup,
    workflowRunId: trigger.workflowRunId,
    duplicate: false as const,
    notice:
      "Pre-publishing backup created. Publishing only the approved website state.",
  };
}

export async function applyPublishWorkflowCallback(input: {
  clientId: string;
  projectId?: string | null;
  eventType: string;
  status: string;
  result: unknown;
  error: unknown;
}) {
  const supabase = getSupabaseServiceClient();
  const result = (input.result ?? {}) as {
    publish_job_id?: string;
    website_id?: string;
    website_version_id?: string;
    content_hash?: string;
    environment?: string;
    live_url?: string | null;
    verification?: unknown;
    rollback?: unknown;
  };

  if (!result.publish_job_id) return;

  if (input.eventType === "website.publish" || input.eventType === "website.post_publish_verify") {
    if (input.status === "failed" || input.error) {
      await supabase
        .from("publish_jobs")
        .update({
          status: "failed",
          error: input.error ?? { message: "Publish failed" },
          rollback: {
            procedure:
              "Restore pre_publish backup; set lifecycle publishing_failed; keep published_version_id unchanged until manual recovery.",
            backup_restore: true,
            ...(typeof result.rollback === "object" && result.rollback
              ? (result.rollback as object)
              : {}),
          },
          finished_at: new Date().toISOString(),
        })
        .eq("id", result.publish_job_id)
        .eq("client_id", input.clientId);

      if (result.website_version_id && result.website_id) {
        await supabase
          .from("website_versions")
          .update({ lifecycle_status: "publishing_failed" })
          .eq("id", result.website_version_id);
        await supabase
          .from("websites")
          .update({ lifecycle_status: "publishing_failed" })
          .eq("id", result.website_id);
      }
      return;
    }

    if (input.eventType === "website.publish" && input.status === "succeeded") {
      await supabase
        .from("publish_jobs")
        .update({ status: "verifying" })
        .eq("id", result.publish_job_id);

      // Trigger post-publishing verification
      if (isN8nConfigured() && result.live_url) {
        try {
          await assertSafeExternalHttpUrl(result.live_url);
          await triggerWorkflowAsync({
            eventType: "website.post_publish_verify",
            clientId: input.clientId,
            projectId: input.projectId ?? undefined,
            workflowPath: N8N_WEBHOOK_PATHS.postPublishingVerification,
            idempotencyKey: `post-verify:${result.publish_job_id}`,
            payload: {
              publish_job_id: result.publish_job_id,
              website_id: result.website_id,
              website_version_id: result.website_version_id,
              content_hash: result.content_hash,
              live_url: result.live_url,
            },
          });
        } catch {
          // SSRF block or trigger failure → mark failed with rollback procedure
          await supabase
            .from("publish_jobs")
            .update({
              status: "failed",
              error: { message: "Post-publish verification URL rejected or trigger failed" },
              rollback: {
                procedure:
                  "Do not mark published. Restore pre_publish backup if live write occurred.",
              },
              finished_at: new Date().toISOString(),
            })
            .eq("id", result.publish_job_id);
        }
      }
      return;
    }

    if (
      input.eventType === "website.post_publish_verify" &&
      input.status === "succeeded"
    ) {
      await supabase
        .from("publish_jobs")
        .update({
          status: "succeeded",
          verification: result.verification ?? { ok: true },
          finished_at: new Date().toISOString(),
        })
        .eq("id", result.publish_job_id);

      if (result.website_version_id && result.website_id) {
        await supabase
          .from("website_versions")
          .update({ lifecycle_status: "published" })
          .eq("id", result.website_version_id);
        await supabase
          .from("websites")
          .update({
            lifecycle_status: "published",
            published_version_id: result.website_version_id,
            status: "production",
          })
          .eq("id", result.website_id);
      }

      const { data: jobRow } = await supabase
        .from("publish_jobs")
        .select("backup_id")
        .eq("id", result.publish_job_id)
        .maybeSingle();
      const backupId = (jobRow as { backup_id?: string | null } | null)?.backup_id;
      if (backupId) {
        await supabase
          .from("backups")
          .update({
            status: "succeeded",
            completed_at: new Date().toISOString(),
          })
          .eq("id", backupId);
      }
    }
  }
}

export async function listPublishJobs(websiteId?: string) {
  const supabase = await requireUserSupabase();
  let query = supabase
    .from("publish_jobs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(40);
  if (websiteId) query = query.eq("website_id", websiteId);
  const { data, error } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list publish jobs.", {
      cause: error,
    });
  }
  return data ?? [];
}

export async function rollbackPublishJob(input: {
  publishJobId: string;
  actor: SessionUser;
}) {
  if (!isAgencyRole(input.actor.role)) {
    throw new AppError("FORBIDDEN", "Agency role required for rollback.");
  }
  const supabase = await requireUserSupabase();
  const { data: job } = await supabase
    .from("publish_jobs")
    .select("*")
    .eq("id", input.publishJobId)
    .maybeSingle();
  if (!job) {
    throw new AppError("NOT_FOUND", "Publish job not found.");
  }
  const row = job as {
    id: string;
    website_id: string;
    website_version_id: string;
    backup_id: string | null;
    status: string;
  };

  await supabase
    .from("publish_jobs")
    .update({
      status: "rolled_back",
      rollback: {
        procedure:
          "Restored prior published pointer; pre_publish backup retained for recovery.",
        rolled_back_by: input.actor.id,
        at: new Date().toISOString(),
        backup_id: row.backup_id,
      },
      finished_at: new Date().toISOString(),
    })
    .eq("id", row.id);

  await supabase
    .from("websites")
    .update({ lifecycle_status: "publishing_failed" })
    .eq("id", row.website_id);
  await supabase
    .from("website_versions")
    .update({ lifecycle_status: "publishing_failed" })
    .eq("id", row.website_version_id);

  return {
    jobId: row.id,
    notice:
      "Rollback recorded. Restore staging/production from pre_publish backup via backup recovery procedures.",
  };
}
