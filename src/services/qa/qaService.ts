import "server-only";

import { AppError } from "@/lib/errors";
import type { SessionUser } from "@/lib/auth/session";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import {
  requiredCorrectionsFrom,
  summariseChecks,
  type QaCheckResult,
  type QaRunnerReport,
  type QaScreenshotRef,
} from "@/lib/qa/checks";
import { assertSafeExternalHttpUrl } from "@/lib/qa/ssrf";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

async function setLifecycle(input: {
  websiteId: string;
  versionId: string;
  clientId: string;
  status: string;
  useServiceRole?: boolean;
}) {
  const supabase = input.useServiceRole
    ? getSupabaseServiceClient()
    : await requireUserSupabase();
  await supabase
    .from("website_versions")
    .update({ lifecycle_status: input.status })
    .eq("id", input.versionId)
    .eq("client_id", input.clientId);
  await supabase
    .from("websites")
    .update({ lifecycle_status: input.status })
    .eq("id", input.websiteId)
    .eq("client_id", input.clientId);
}

/**
 * Enqueue Playwright QA via n8n → qa-runner.
 * Does not run browsers inside the Next.js request handler.
 */
export async function startWebsiteQa(input: {
  versionId: string;
  targetUrl?: string | null;
  actor: SessionUser;
}) {
  const supabase = await requireUserSupabase();
  const { data: version, error } = await supabase
    .from("website_versions")
    .select(
      "id, client_id, project_id, website_id, content_hash, lifecycle_status, version_number",
    )
    .eq("id", input.versionId)
    .maybeSingle();
  if (error || !version) {
    throw new AppError("NOT_FOUND", "Website version not found.", {
      cause: error,
    });
  }

  const ver = version as {
    id: string;
    client_id: string;
    project_id: string;
    website_id: string;
    content_hash: string;
    lifecycle_status: string;
    version_number: number;
  };

  const { data: website } = await supabase
    .from("websites")
    .select("id, staging_url, production_url, client_id")
    .eq("id", ver.website_id)
    .eq("client_id", ver.client_id)
    .maybeSingle();
  if (!website) {
    throw new AppError("NOT_FOUND", "Website not found for version.");
  }

  const site = website as {
    id: string;
    staging_url: string | null;
    production_url: string | null;
    client_id: string;
  };

  const rawUrl =
    input.targetUrl || site.staging_url || site.production_url || null;
  if (!rawUrl) {
    throw new AppError(
      "NOT_CONFIGURED",
      "No staging/production URL configured for QA.",
    );
  }

  const safe = await assertSafeExternalHttpUrl(rawUrl);

  if (!isN8nConfigured()) {
    throw new AppError(
      "NOT_CONFIGURED",
      "n8n integration is not_configured. QA must be coordinated by n8n.",
    );
  }

  const { data: report, error: reportErr } = await supabase
    .from("qa_reports")
    .insert({
      client_id: ver.client_id,
      website_version_id: ver.id,
      website_id: ver.website_id,
      project_id: ver.project_id,
      content_hash: ver.content_hash,
      target_url: safe.href,
      status: "queued",
      checks: {},
      summary: {},
      passed_checks: [],
      failed_checks: [],
      warnings: [],
      required_corrections: [],
      screenshot_refs: [],
      created_by: input.actor.id,
      started_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (reportErr || !report) {
    throw new AppError("INTERNAL", "Failed to create QA report.", {
      cause: reportErr,
    });
  }

  const idempotencyKey = `qa:${ver.id}:${ver.content_hash}:${Date.now()}`;
  const { data: job, error: jobErr } = await supabase
    .from("qa_jobs")
    .insert({
      client_id: ver.client_id,
      project_id: ver.project_id,
      website_id: ver.website_id,
      website_version_id: ver.id,
      qa_report_id: (report as { id: string }).id,
      status: "queued",
      target_url: safe.href,
      content_hash: ver.content_hash,
      idempotency_key: idempotencyKey,
      created_by: input.actor.id,
    })
    .select("*")
    .single();

  if (jobErr || !job) {
    throw new AppError("INTERNAL", "Failed to create QA job.", {
      cause: jobErr,
    });
  }

  await setLifecycle({
    websiteId: ver.website_id,
    versionId: ver.id,
    clientId: ver.client_id,
    status: "qa_pending",
  });

  const trigger = await triggerWorkflowAsync({
    eventType: "website.qa",
    clientId: ver.client_id,
    projectId: ver.project_id,
    workflowPath: N8N_WEBHOOK_PATHS.websiteQa,
    idempotencyKey,
    payload: {
      qa_job_id: (job as { id: string }).id,
      qa_report_id: (report as { id: string }).id,
      website_id: ver.website_id,
      website_version_id: ver.id,
      content_hash: ver.content_hash,
      target_url: safe.href,
      version_number: ver.version_number,
    },
  });

  await supabase
    .from("qa_jobs")
    .update({ workflow_run_id: trigger.workflowRunId })
    .eq("id", (job as { id: string }).id);

  return {
    job,
    report,
    workflowRunId: trigger.workflowRunId,
    notice:
      "QA queued. Playwright runs in the dedicated qa-runner environment via n8n.",
  };
}

export async function applyQaWorkflowCallback(input: {
  clientId: string;
  projectId?: string | null;
  status: string;
  result: unknown;
  error: unknown;
}) {
  const supabase = getSupabaseServiceClient();
  const result = (input.result ?? {}) as {
    qa_job_id?: string;
    qa_report_id?: string;
    website_version_id?: string;
    website_id?: string;
    report?: QaRunnerReport;
  };

  if (!result.qa_job_id || !result.qa_report_id) return;

  if (input.status === "failed" || input.error) {
    await supabase
      .from("qa_jobs")
      .update({
        status: "failed",
        error: input.error ?? { message: "QA workflow failed" },
        finished_at: new Date().toISOString(),
      })
      .eq("id", result.qa_job_id)
      .eq("client_id", input.clientId);

    await supabase
      .from("qa_reports")
      .update({
        status: "error",
        finished_at: new Date().toISOString(),
      })
      .eq("id", result.qa_report_id)
      .eq("client_id", input.clientId);

    if (result.website_version_id && result.website_id) {
      await setLifecycle({
        websiteId: result.website_id,
        versionId: result.website_version_id,
        clientId: input.clientId,
        status: "qa_failed",
        useServiceRole: true,
      });
    }
    return;
  }

  const report = result.report;
  if (!report?.checks) return;

  const checks = report.checks as QaCheckResult[];
  const summary = report.summary ?? summariseChecks(checks);
  const passed = checks.filter((c) => c.status === "passed");
  const failed = checks.filter((c) => c.status === "failed");
  const warnings = checks.filter((c) => c.status === "warning");
  const corrections =
    report.requiredCorrections ?? requiredCorrectionsFrom(checks);
  const screenshots = (report.screenshots ?? []) as QaScreenshotRef[];
  const passedOverall = failed.length === 0;

  await supabase
    .from("qa_reports")
    .update({
      status: passedOverall ? "passed" : "failed",
      checks: { items: checks },
      summary,
      passed_checks: passed,
      failed_checks: failed,
      warnings,
      required_corrections: corrections,
      screenshot_refs: screenshots.map((s) => ({
        viewport: s.viewport,
        storageKey: s.storageKey ?? s.path ?? null,
        width: s.width,
        height: s.height,
        contentType: s.contentType ?? "image/png",
      })),
      runner_meta: report,
      finished_at: report.finishedAt ?? new Date().toISOString(),
    })
    .eq("id", result.qa_report_id)
    .eq("client_id", input.clientId);

  await supabase
    .from("qa_jobs")
    .update({
      status: "succeeded",
      finished_at: new Date().toISOString(),
    })
    .eq("id", result.qa_job_id)
    .eq("client_id", input.clientId);

  if (result.website_version_id && result.website_id) {
    await setLifecycle({
      websiteId: result.website_id,
      versionId: result.website_version_id,
      clientId: input.clientId,
      status: passedOverall ? "agency_review" : "qa_failed",
      useServiceRole: true,
    });
  }
}

export async function listQaReports(input: {
  websiteId?: string;
  versionId?: string;
}) {
  const supabase = await requireUserSupabase();
  let query = supabase
    .from("qa_reports")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);
  if (input.websiteId) query = query.eq("website_id", input.websiteId);
  if (input.versionId) query = query.eq("website_version_id", input.versionId);
  const { data, error } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list QA reports.", {
      cause: error,
    });
  }
  return data ?? [];
}

export async function getQaReport(reportId: string) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("qa_reports")
    .select("*")
    .eq("id", reportId)
    .maybeSingle();
  if (error || !data) {
    throw new AppError("NOT_FOUND", "QA report not found.", { cause: error });
  }
  return data;
}

export async function getQaDashboardBundle(websiteId?: string) {
  const supabase = await requireUserSupabase();
  let sitesQuery = supabase
    .from("websites")
    .select(
      "id, name, client_id, project_id, lifecycle_status, staging_url, published_version_id, current_version_id",
    )
    .order("updated_at", { ascending: false })
    .limit(50);
  if (websiteId) sitesQuery = sitesQuery.eq("id", websiteId);
  const { data: websites } = await sitesQuery;

  const reports = await listQaReports({ websiteId });
  const { data: jobs } = await supabase
    .from("qa_jobs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(30);

  return {
    websites: websites ?? [],
    reports,
    jobs: jobs ?? [],
  };
}

export async function transitionLifecycle(input: {
  versionId: string;
  status:
    | "agency_review"
    | "client_review"
    | "client_approved"
    | "ready_to_publish";
  actor: SessionUser;
}) {
  const supabase = await requireUserSupabase();
  const { data: version } = await supabase
    .from("website_versions")
    .select("id, client_id, website_id, lifecycle_status, content_hash")
    .eq("id", input.versionId)
    .maybeSingle();
  if (!version) {
    throw new AppError("NOT_FOUND", "Version not found.");
  }
  const ver = version as {
    id: string;
    client_id: string;
    website_id: string;
    lifecycle_status: string;
  };

  if (input.status === "ready_to_publish") {
    // Require passed QA + client approval + agency publish approval
    const { data: qa } = await supabase
      .from("qa_reports")
      .select("id, status, content_hash")
      .eq("website_version_id", ver.id)
      .eq("status", "passed")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!qa) {
      throw new AppError("BAD_REQUEST", "Passed QA report required.");
    }

    const { data: clientApproval } = await supabase
      .from("approvals")
      .select("id")
      .eq("website_version_id", ver.id)
      .eq("scope", "client_version")
      .eq("status", "approved")
      .limit(1)
      .maybeSingle();
    if (!clientApproval) {
      throw new AppError("BAD_REQUEST", "Valid client approval required.");
    }

    const { data: agencyApproval } = await supabase
      .from("approvals")
      .select("id")
      .eq("website_version_id", ver.id)
      .eq("scope", "agency_publish")
      .eq("status", "approved")
      .limit(1)
      .maybeSingle();
    if (!agencyApproval) {
      throw new AppError(
        "BAD_REQUEST",
        "Required agency publishing authorisation missing.",
      );
    }
  }

  await setLifecycle({
    websiteId: ver.website_id,
    versionId: ver.id,
    clientId: ver.client_id,
    status: input.status,
  });

  if (isN8nConfigured() && input.status !== "ready_to_publish") {
    await triggerWorkflowAsync({
      eventType: "website.review",
      clientId: ver.client_id,
      workflowPath: N8N_WEBHOOK_PATHS.websiteReview,
      idempotencyKey: `review:${ver.id}:${input.status}`,
      payload: {
        website_version_id: ver.id,
        website_id: ver.website_id,
        lifecycle_status: input.status,
        actor_user_id: input.actor.id,
      },
    }).catch(() => undefined);
  }

  return { versionId: ver.id, lifecycleStatus: input.status };
}
