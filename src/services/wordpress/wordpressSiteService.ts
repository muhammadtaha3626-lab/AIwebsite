import "server-only";

import { AppError } from "@/lib/errors";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import type { SessionUser } from "@/lib/auth/session";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import { randomUUID } from "node:crypto";

export type WebsiteRow = {
  id: string;
  client_id: string;
  project_id: string;
  name: string;
  status: string;
  staging_url: string | null;
  production_url: string | null;
  wp_site_key: string | null;
  wp_base_url: string | null;
  wp_connection_status: string;
  wp_environment: string;
  wp_compatibility: unknown;
  wp_last_health_at: string | null;
  wp_live_native_edit_verified: boolean;
  last_apply_error: unknown;
  last_apply_warnings: unknown;
  active_version_id: string | null;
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

export async function listWebsites(input: {
  clientId?: string;
  projectId?: string;
}) {
  const supabase = await requireUserSupabase();
  let query = supabase.from("websites").select("*").order("updated_at", {
    ascending: false,
  });
  if (input.clientId) query = query.eq("client_id", input.clientId);
  if (input.projectId) query = query.eq("project_id", input.projectId);
  const { data, error } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list websites.", { cause: error });
  }
  return (data ?? []) as WebsiteRow[];
}

export async function getWebsite(websiteId: string) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("websites")
    .select("*")
    .eq("id", websiteId)
    .maybeSingle();
  if (error || !data) {
    throw new AppError("NOT_FOUND", "Website not found.", { cause: error });
  }
  return data as WebsiteRow;
}

export async function getWebsiteBundle(websiteId: string) {
  const website = await getWebsite(websiteId);
  const supabase = await requireUserSupabase();

  const [{ data: pages }, { data: jobs }, { data: versions }] = await Promise.all([
    supabase
      .from("wordpress_page_maps")
      .select("*")
      .eq("website_id", websiteId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("wordpress_apply_jobs")
      .select("*")
      .eq("website_id", websiteId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("website_versions")
      .select(
        "id, version_number, content_hash, origin, provider, model, created_at",
      )
      .eq("website_id", websiteId)
      .order("version_number", { ascending: false })
      .limit(20),
  ]);

  return {
    website,
    pages: pages ?? [],
    jobs: jobs ?? [],
    versions: versions ?? [],
    liveNativeEditTest: website.wp_live_native_edit_verified
      ? "verified"
      : "pending_manual",
    notice: website.wp_live_native_edit_verified
      ? null
      : "Native Elementor editing is not live-verified on this connection. Complete MANUAL_NATIVE_EDIT.md before claiming success.",
  };
}

export async function associateWordpressSite(input: {
  websiteId: string;
  baseUrl: string;
  environment?: "staging" | "draft";
  actor: SessionUser;
}) {
  const website = await getWebsite(input.websiteId);
  if (input.environment === ("production" as string)) {
    throw new AppError(
      "BAD_REQUEST",
      "Generation targets staging/draft only. Do not associate production for apply jobs.",
    );
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(input.baseUrl);
  } catch {
    throw new AppError("BAD_REQUEST", "Invalid WordPress base URL.");
  }
  if (!["http:", "https:"].includes(baseUrl.protocol)) {
    throw new AppError("BAD_REQUEST", "WordPress URL must be http(s).");
  }

  const siteKey = website.wp_site_key || randomUUID();
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("websites")
    .update({
      wp_site_key: siteKey,
      wp_base_url: baseUrl.origin,
      wp_environment: input.environment ?? "staging",
      wp_connection_status: "not_configured",
      staging_url: baseUrl.origin,
      wp_live_native_edit_verified: false,
    })
    .eq("id", input.websiteId)
    .eq("client_id", website.client_id)
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to associate WordPress site.", {
      cause: error,
    });
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: website.client_id,
    action: "website.wordpress.associated",
    resource_type: "websites",
    resource_id: input.websiteId,
    metadata: { baseUrl: baseUrl.origin, siteKey },
  });

  return {
    website: data as WebsiteRow,
    identityPayload: {
      site_key: siteKey,
      client_id: website.client_id,
      project_id: website.project_id,
      website_id: website.id,
      environment: input.environment ?? "staging",
    },
    note: "Push identityPayload to WP POST /wp-json/aiwp-wp/v1/identity. HMAC secret stays in n8n/wp-config — never expose to the browser.",
  };
}

export async function ensureWebsiteForProject(input: {
  clientId: string;
  projectId: string;
  name?: string;
  actor: SessionUser;
}) {
  const supabase = await requireUserSupabase();
  const { data: existing } = await supabase
    .from("websites")
    .select("*")
    .eq("project_id", input.projectId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing) return existing as WebsiteRow;

  const { data, error } = await supabase
    .from("websites")
    .insert({
      client_id: input.clientId,
      project_id: input.projectId,
      name: input.name ?? "Website",
      status: "draft",
    })
    .select("*")
    .single();
  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to create website.", { cause: error });
  }
  return data as WebsiteRow;
}

export async function startWordpressApplyJob(input: {
  websiteId: string;
  jobType: "website_generate" | "page_update" | "asset_sync" | "preview";
  websiteVersionId?: string | null;
  wpPostId?: number | null;
  actor: SessionUser;
}) {
  const website = await getWebsite(input.websiteId);
  if (!website.wp_base_url || !website.wp_site_key) {
    throw new AppError(
      "NOT_CONFIGURED",
      "WordPress site is not associated. Configure staging URL and site key first.",
    );
  }
  if (website.wp_environment === "production") {
    throw new AppError(
      "FORBIDDEN",
      "Apply jobs cannot target production environment.",
    );
  }
  if (!isN8nConfigured()) {
    throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
  }

  const supabase = await requireUserSupabase();
  let versionPayload: unknown = null;
  const versionId = input.websiteVersionId ?? website.active_version_id;
  if (input.jobType === "website_generate" || input.jobType === "page_update") {
    if (!versionId) {
      throw new AppError(
        "BAD_REQUEST",
        "websiteVersionId required for generate/update jobs.",
      );
    }
    const { data: version } = await supabase
      .from("website_versions")
      .select("*")
      .eq("id", versionId)
      .eq("project_id", website.project_id)
      .maybeSingle();
    if (!version) {
      throw new AppError("NOT_FOUND", "Website version not found for project.");
    }
    if ((version as { client_id: string }).client_id !== website.client_id) {
      throw new AppError("FORBIDDEN", "Cross-client version apply blocked.");
    }
    versionPayload = (version as { website_json: unknown }).website_json;
  }

  const pathByType = {
    website_generate: N8N_WEBHOOK_PATHS.wordpressWebsiteGeneration,
    page_update: N8N_WEBHOOK_PATHS.wordpressPageUpdate,
    asset_sync: N8N_WEBHOOK_PATHS.wordpressAssetSync,
    preview: N8N_WEBHOOK_PATHS.wordpressPreviewGeneration,
  } as const;

  const eventByType = {
    website_generate: "wordpress.website_generate",
    page_update: "wordpress.page_update",
    asset_sync: "wordpress.asset_sync",
    preview: "wordpress.preview",
  } as const;

  const { data: job, error } = await supabase
    .from("wordpress_apply_jobs")
    .insert({
      client_id: website.client_id,
      project_id: website.project_id,
      website_id: website.id,
      website_version_id: versionId ?? null,
      job_type: input.jobType,
      status: "queued",
      created_by: input.actor.id,
      warnings: [],
    })
    .select("*")
    .single();

  if (error || !job) {
    throw new AppError("INTERNAL", "Failed to create WordPress apply job.", {
      cause: error,
    });
  }

  const trigger = await triggerWorkflowAsync({
    eventType: eventByType[input.jobType],
    clientId: website.client_id,
    projectId: website.project_id,
    idempotencyKey: `wp-${input.jobType}:${(job as { id: string }).id}`,
    workflowPath: pathByType[input.jobType],
    payload: {
      apply_job_id: (job as { id: string }).id,
      website_id: website.id,
      client_id: website.client_id,
      project_id: website.project_id,
      wp_base_url: website.wp_base_url,
      wp_site_key: website.wp_site_key,
      website_version_id: versionId,
      website_json: versionPayload,
      wp_post_id: input.wpPostId ?? null,
      environment: website.wp_environment,
      forbid_production_publish: true,
      live_native_edit_verified: website.wp_live_native_edit_verified,
    },
  });

  await supabase
    .from("wordpress_apply_jobs")
    .update({
      status: "running",
      workflow_run_id:
        "workflowRunId" in trigger ? trigger.workflowRunId : null,
    })
    .eq("id", (job as { id: string }).id);

  return {
    job: { ...(job as object), status: "running" },
    notice: website.wp_live_native_edit_verified
      ? null
      : "Job accepted. Native Elementor editing remains pending_manual until checklist passes.",
  };
}

export async function applyWordpressWorkflowCallback(input: {
  clientId: string;
  projectId?: string | null;
  status: "succeeded" | "failed" | "running";
  result?: Record<string, unknown>;
  error?: { message: string; code?: string } | null;
}) {
  const supabase = getSupabaseServiceClient();
  const jobId = input.result?.apply_job_id as string | undefined;
  if (!jobId) return;

  if (input.status === "running") {
    await supabase
      .from("wordpress_apply_jobs")
      .update({ status: "running" })
      .eq("id", jobId);
    return;
  }

  if (input.status === "failed") {
    await supabase
      .from("wordpress_apply_jobs")
      .update({
        status: "failed",
        error: input.error ?? { message: "WordPress apply failed" },
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    const websiteId = input.result?.website_id as string | undefined;
    if (websiteId) {
      await supabase
        .from("websites")
        .update({
          last_apply_error: input.error ?? { message: "failed" },
          wp_connection_status: "error",
        })
        .eq("id", websiteId)
        .eq("client_id", input.clientId);
    }
    return;
  }

  const { data: job } = await supabase
    .from("wordpress_apply_jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) return;

  const websiteId = (job as { website_id: string }).website_id;
  const pages = (input.result?.pages as Array<Record<string, unknown>>) ?? [];
  const warnings = (input.result?.warnings as unknown[]) ?? [];

  for (const page of pages) {
    const platformPageId = String(page.pageId ?? page.platform_page_id ?? "");
    const wpPostId = Number(page.postId ?? page.wp_post_id ?? 0);
    if (!platformPageId || !wpPostId) continue;
    await supabase.from("wordpress_page_maps").upsert(
      {
        client_id: input.clientId,
        project_id: (job as { project_id: string }).project_id,
        website_id: websiteId,
        platform_page_id: platformPageId,
        wp_post_id: wpPostId,
        elementor_edit_url: (page.elementorUrl as string) ?? null,
        preview_url: (page.previewUrl as string) ?? null,
        content_hash: (page.contentHash as string) ?? null,
        status: "draft",
      },
      { onConflict: "website_id,platform_page_id" },
    );
  }

  await supabase
    .from("wordpress_apply_jobs")
    .update({
      status: "succeeded",
      result: input.result ?? {},
      warnings,
      finished_at: new Date().toISOString(),
      error: null,
    })
    .eq("id", jobId);

  await supabase
    .from("websites")
    .update({
      status: "staging",
      wp_connection_status: input.result?.live_verified
        ? "configured"
        : "degraded",
      wp_compatibility: input.result?.compatibility ?? {},
      wp_last_health_at: new Date().toISOString(),
      last_apply_warnings: warnings,
      last_apply_error: null,
      active_version_id:
        (job as { website_version_id: string | null }).website_version_id,
    })
    .eq("id", websiteId)
    .eq("client_id", input.clientId);
}
