import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";
import {
  estimateGenerationCost,
  normaliseProviderUsage,
} from "@/lib/ai/costEstimate";
import type { GenerationMode } from "@/lib/ai/generationSchemas";
import {
  validateAiGenerationResponse,
  type AiProvider,
} from "@/lib/ai/responseContract";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import type { SessionUser } from "@/lib/auth/session";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";
import {
  assertAiBudgetAllows,
  resolveAiLimits,
} from "@/services/ai/budgetService";
import { buildGenerationAiContext } from "@/services/ai/generationContextBuilder";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import { createImmutableWebsiteVersion } from "@/services/versions/versionService";
import { assertProviderModelAllowed } from "./providerCatalog";

export type GenerationJobRow = {
  id: string;
  client_id: string;
  project_id: string;
  website_id: string | null;
  provider: string;
  model: string;
  prompt_version: string | null;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  idempotency_key: string | null;
  input_refs: Record<string, unknown>;
  token_usage: unknown;
  cost_estimate: unknown;
  error: unknown;
  n8n_execution_id: string | null;
  requirement_version_id: string | null;
  base_website_version_id: string | null;
  result_version_id: string | null;
  generation_mode: GenerationMode;
  instructions: string | null;
  target_page_id: string | null;
  target_component_id: string | null;
  validation_attempts: number;
  max_validation_attempts: number;
  created_by: string | null;
  created_at: string;
  finished_at: string | null;
};

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

export async function listGenerationJobs(input: {
  projectId: string;
  status?: string;
  page?: number;
  pageSize?: number;
}) {
  const supabase = await requireUserSupabase();
  const page = input.page ?? 1;
  const pageSize = input.pageSize ?? 20;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("ai_generation_jobs")
    .select("*", { count: "exact" })
    .eq("project_id", input.projectId)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (input.status) query = query.eq("status", input.status);

  const { data, error, count } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list generation jobs.", {
      cause: error,
    });
  }

  return {
    items: (data ?? []) as GenerationJobRow[],
    total: count ?? 0,
    page,
    pageSize,
  };
}

export async function getGenerationJob(jobId: string) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("ai_generation_jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();

  if (error || !data) {
    throw new AppError("NOT_FOUND", "Generation job not found.", {
      cause: error,
    });
  }
  return data as GenerationJobRow;
}

export async function startGenerationJob(input: {
  clientId: string;
  projectId: string;
  provider: AiProvider;
  model: string;
  requirementVersionId: string;
  mode: GenerationMode;
  instructions?: string | null;
  baseWebsiteVersionId?: string | null;
  targetPageId?: string | null;
  targetComponentId?: string | null;
  websiteId?: string | null;
  idempotencyKey?: string;
  actor: SessionUser;
  /** Explicit multi-provider alternatives only — never auto-call all three. */
  requestAlternatives?: boolean;
  alternativeProviders?: Array<{ provider: AiProvider; model: string }>;
}) {
  const primary = await startSingleProviderGenerationJob({
    ...input,
    provider: input.provider,
    model: input.model,
  });

  const alternatives: Array<
    Awaited<ReturnType<typeof startSingleProviderGenerationJob>>
  > = [];

  if (input.requestAlternatives) {
    const alts = input.alternativeProviders ?? [];
    if (alts.length === 0) {
      throw new AppError(
        'BAD_REQUEST',
        'requestAlternatives requires an explicit alternativeProviders list.',
      );
    }
    for (const alt of alts) {
      alternatives.push(
        await startSingleProviderGenerationJob({
          ...input,
          provider: alt.provider,
          model: alt.model,
          idempotencyKey: undefined,
        }),
      );
    }
  }

  return {
    ...primary,
    alternatives: alternatives.length ? alternatives : undefined,
    singleProviderOnly: !input.requestAlternatives,
  };
}

async function startSingleProviderGenerationJob(input: {
  clientId: string;
  projectId: string;
  provider: AiProvider;
  model: string;
  requirementVersionId: string;
  mode: GenerationMode;
  instructions?: string | null;
  baseWebsiteVersionId?: string | null;
  targetPageId?: string | null;
  targetComponentId?: string | null;
  websiteId?: string | null;
  idempotencyKey?: string;
  actor: SessionUser;
}) {
  if (String(input.provider).toLowerCase() === 'cursor') {
    throw new AppError(
      'BAD_REQUEST',
      'Cursor must never be used as a runtime AI provider.',
    );
  }

  const providerRow = await assertProviderModelAllowed({
    provider: input.provider,
    model: input.model,
  });

  const supabase = await requireUserSupabase();

  // Approved requirements only — full payload stays in DB; AI gets summary only
  const { data: req, error: reqError } = await supabase
    .from('requirement_versions')
    .select('id, project_id, client_id, status, payload, version_number')
    .eq('id', input.requirementVersionId)
    .eq('project_id', input.projectId)
    .eq('client_id', input.clientId)
    .maybeSingle();

  if (reqError || !req) {
    throw new AppError('NOT_FOUND', 'Requirement version not found for project.');
  }
  if ((req as { status: string }).status !== 'approved') {
    throw new AppError(
      'CONFLICT',
      'Only approved requirement versions can be used for generation.',
    );
  }

  if (
    input.mode === 'revise_design' ||
    input.mode === 'page' ||
    input.mode === 'component'
  ) {
    if (!input.baseWebsiteVersionId) {
      throw new AppError(
        'BAD_REQUEST',
        'baseWebsiteVersionId is required for this generation mode.',
      );
    }
  }

  const reqRow = req as {
    id: string;
    payload: unknown;
    version_number: number;
  };

  const aiContext = await buildGenerationAiContext({
    clientId: input.clientId,
    projectId: input.projectId,
    requirementVersionId: input.requirementVersionId,
    requirementPayload: reqRow.payload,
    requirementVersionNumber: reqRow.version_number,
    mode: input.mode,
    instructions: input.instructions,
    baseWebsiteVersionId: input.baseWebsiteVersionId,
    targetPageId: input.targetPageId,
    targetComponentId: input.targetComponentId,
  });

  const limits = await resolveAiLimits({ projectId: input.projectId });
  await assertAiBudgetAllows({
    projectId: input.projectId,
    clientId: input.clientId,
    estimatedPromptTokens: aiContext.estimatedTokens,
    limits,
  });

  const idempotencyKey =
    input.idempotencyKey ??
    `gen:${input.projectId}:${input.provider}:${input.model}:${input.mode}:${input.requirementVersionId}:${input.baseWebsiteVersionId ?? "new"}:${createHash("sha256").update(input.instructions ?? "").digest("hex").slice(0, 8)}:${aiContext.contextHash.slice(0, 12)}`;

  const { data: existing } = await supabase
    .from('ai_generation_jobs')
    .select('*')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (existing) {
    return {
      job: existing as GenerationJobRow,
      duplicate: true as const,
      liveVerified: providerRow.live_verified,
      integrationStatus: providerRow.integration_status,
      contextHash: aiContext.contextHash,
      estimatedTokens: aiContext.estimatedTokens,
      fromCache: aiContext.fromCache,
    };
  }

  if (!isN8nConfigured()) {
    throw new AppError('NOT_CONFIGURED', 'n8n integration is not_configured.');
  }

  const { data: job, error: jobError } = await supabase
    .from('ai_generation_jobs')
    .insert({
      client_id: input.clientId,
      project_id: input.projectId,
      website_id: input.websiteId ?? null,
      provider: input.provider,
      model: input.model,
      prompt_version: 'aiwp-website-gen-v1',
      status: 'queued',
      idempotency_key: idempotencyKey,
      requirement_version_id: input.requirementVersionId,
      base_website_version_id: input.baseWebsiteVersionId ?? null,
      generation_mode: input.mode,
      instructions: input.instructions ?? null,
      target_page_id: input.targetPageId ?? null,
      target_component_id: input.targetComponentId ?? null,
      max_validation_attempts: limits.max_validation_attempts,
      created_by: input.actor.id,
      input_refs: {
        requirementVersionId: input.requirementVersionId,
        baseWebsiteVersionId: input.baseWebsiteVersionId ?? null,
        targetPageId: input.targetPageId ?? null,
        targetComponentId: input.targetComponentId ?? null,
        liveVerified: providerRow.live_verified,
        integrationStatus: providerRow.integration_status,
        maxTokensPerJob: limits.max_tokens_per_job,
        maxTokensPerDay: limits.max_tokens_per_day,
        maxEstimatedCostUsdPerDay: limits.max_estimated_cost_usd_per_day,
        maxTriggerAttempts: limits.max_trigger_attempts,
        contextHash: aiContext.contextHash,
        estimatedPromptTokens: aiContext.estimatedTokens,
        contextFromCache: aiContext.fromCache,
        websiteSliceScope: aiContext.currentWebsite?.slice.scope ?? null,
        originalsPreservedOutsideAi: true,
      },
    })
    .select('*')
    .single();

  if (jobError || !job) {
    throw new AppError('INTERNAL', 'Failed to create generation job.', {
      cause: jobError,
    });
  }

  const jobRow = job as GenerationJobRow;

  // Token-efficient payload: bounded ai_context only — no full requirement_payload / full website JSON
  const trigger = await triggerWorkflowAsync({
    eventType: 'website.generate',
    clientId: input.clientId,
    projectId: input.projectId,
    idempotencyKey: `workflow:${idempotencyKey}`,
    workflowPath: N8N_WEBHOOK_PATHS.websiteGenerationOrchestrator,
    maxTriggerAttempts: limits.max_trigger_attempts,
    payload: {
      generation_job_id: jobRow.id,
      provider: input.provider,
      model: input.model,
      mode: input.mode,
      instructions: aiContext.requestedChange.instructions,
      requirement_version_id: input.requirementVersionId,
      base_website_version_id: input.baseWebsiteVersionId ?? null,
      target_page_id: input.targetPageId ?? null,
      target_component_id: input.targetComponentId ?? null,
      website_id: input.websiteId ?? null,
      ai_context: aiContext,
      call_selected_provider_only: true,
      max_validation_attempts: limits.max_validation_attempts,
      max_trigger_attempts: limits.max_trigger_attempts,
      max_tokens_per_job: limits.max_tokens_per_job,
      schema_version: '1.0.0',
      contract_version: '1.0.0',
      forbid_providers: ['cursor'],
      shared_schema: true,
      track_token_usage: true,
    },
  });

  await supabase
    .from('ai_generation_jobs')
    .update({
      status: 'running',
      workflow_run_id:
        'workflowRunId' in trigger ? trigger.workflowRunId : null,
      n8n_execution_id:
        'n8nExecutionId' in trigger
          ? ((trigger as { n8nExecutionId?: string }).n8nExecutionId ?? null)
          : null,
    })
    .eq('id', jobRow.id);

  await supabase.from('audit_logs').insert({
    actor_user_id: input.actor.id,
    client_id: input.clientId,
    action: 'generation.requested',
    resource_type: 'ai_generation_jobs',
    resource_id: jobRow.id,
    metadata: {
      provider: input.provider,
      model: input.model,
      mode: input.mode,
      liveVerified: providerRow.live_verified,
      contextHash: aiContext.contextHash,
      estimatedTokens: aiContext.estimatedTokens,
      fromCache: aiContext.fromCache,
    },
  });

  return {
    job: await getGenerationJob(jobRow.id),
    duplicate: false as const,
    liveVerified: providerRow.live_verified,
    integrationStatus: providerRow.integration_status,
    contextHash: aiContext.contextHash,
    estimatedTokens: aiContext.estimatedTokens,
    fromCache: aiContext.fromCache,
    notice: providerRow.live_verified
      ? null
      : 'Provider model is enabled but not live-verified — do not treat results as a successful live integration until verified.',
  };
}

export async function retryGenerationJob(input: {
  jobId: string;
  actor: SessionUser;
}) {
  const job = await getGenerationJob(input.jobId);
  if (job.status !== "failed") {
    throw new AppError("CONFLICT", "Only failed jobs can be retried.");
  }

  return startGenerationJob({
    clientId: job.client_id,
    projectId: job.project_id,
    provider: job.provider as AiProvider,
    model: job.model,
    requirementVersionId: job.requirement_version_id!,
    mode: job.generation_mode,
    instructions: job.instructions,
    baseWebsiteVersionId: job.base_website_version_id,
    targetPageId: job.target_page_id,
    targetComponentId: job.target_component_id,
    websiteId: job.website_id,
    idempotencyKey: `${job.idempotency_key}:retry:${Date.now()}`,
    actor: input.actor,
  });
}

export async function applyGenerationWorkflowCallback(input: {
  clientId: string;
  projectId?: string | null;
  status: "succeeded" | "failed" | "running";
  result?: Record<string, unknown>;
  error?: { message: string; code?: string } | null;
}) {
  const supabase = getSupabaseServiceClient();
  const jobId = input.result?.generation_job_id as string | undefined;
  if (!jobId) return;

  if (input.status === "running") {
    await supabase
      .from("ai_generation_jobs")
      .update({ status: "running" })
      .eq("id", jobId);
    return;
  }

  if (input.status === "failed") {
    await supabase
      .from("ai_generation_jobs")
      .update({
        status: "failed",
        error: input.error ?? { message: "generation failed" },
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    return;
  }

  const { data: jobRow } = await supabase
    .from("ai_generation_jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();

  if (!jobRow) return;
  const job = jobRow as GenerationJobRow;

  let contract;
  try {
    contract = validateAiGenerationResponse(input.result?.ai_response ?? {});
  } catch (error) {
    await supabase
      .from("ai_generation_jobs")
      .update({
        status: "failed",
        error: {
          code: "CONTRACT_VALIDATION",
          message:
            error instanceof Error
              ? error.message
              : "AI response failed shared contract validation",
        },
        finished_at: new Date().toISOString(),
        validation_attempts:
          (input.result?.validation_attempts as number | undefined) ??
          job.validation_attempts,
      })
      .eq("id", jobId);
    return;
  }

  if (String(contract.provider).toLowerCase() === "cursor") {
    await supabase
      .from("ai_generation_jobs")
      .update({
        status: "failed",
        error: {
          code: "FORBIDDEN_PROVIDER",
          message: "Cursor must never be used as a runtime AI provider.",
        },
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    return;
  }

  const attempts =
    contract.validation.attempt ||
    (input.result?.validation_attempts as number | undefined) ||
    1;

  if (!contract.validation.ok || !contract.website || contract.status === "failed") {
    await supabase
      .from("ai_generation_jobs")
      .update({
        status: "failed",
        error: contract.error ?? {
          code: "VALIDATION_FAILED",
          message: "Website JSON failed validation after bounded retries.",
          details: contract.validation.errors,
        },
        token_usage: contract.tokenUsage,
        cost_estimate: contract.costEstimate,
        validation_attempts: attempts,
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    return;
  }

  const websiteDoc = contract.website;

  // Ensure website row
  let websiteId = job.website_id;
  if (!websiteId) {
    const { data: existingSite } = await supabase
      .from("websites")
      .select("id")
      .eq("project_id", job.project_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingSite) {
      websiteId = (existingSite as { id: string }).id;
    } else {
      const { data: created, error: siteError } = await supabase
        .from("websites")
        .insert({
          client_id: job.client_id,
          project_id: job.project_id,
          name: websiteDoc.siteSettings.name,
          status: "draft",
        })
        .select("id")
        .single();
      if (siteError || !created) {
        await supabase
          .from("ai_generation_jobs")
          .update({
            status: "failed",
            error: { code: "WEBSITE_CREATE", message: "Failed to create website row" },
            finished_at: new Date().toISOString(),
          })
          .eq("id", jobId);
        return;
      }
      websiteId = (created as { id: string }).id;
    }
  }

  const usage =
    contract.tokenUsage ??
    normaliseProviderUsage(
      contract.provider,
      (input.result?.raw_usage as Record<string, unknown> | undefined) ?? null,
    );
  const cost =
    contract.costEstimate ??
    estimateGenerationCost({ provider: contract.provider, tokenUsage: usage });

  let version;
  try {
    const created = await createImmutableWebsiteVersion({
      clientId: job.client_id,
      projectId: job.project_id,
      websiteId,
      websiteJson: websiteDoc,
      origin: "ai_generate",
      provider: contract.provider,
      model: contract.model,
      promptRef: job.prompt_version,
      requirementVersionId: job.requirement_version_id,
      parentVersionId: job.base_website_version_id,
      sourceVersionId: job.base_website_version_id,
      designTokens: websiteDoc.designTokens,
      stylingSettings: websiteDoc.responsiveSettings,
      generationJobId: jobId,
      idempotencyKey: `gen-job:${jobId}`,
      useServiceRole: true,
      triggerSnapshotWorkflow: true,
    });
    version = created.version;
  } catch (error) {
    await supabase
      .from("ai_generation_jobs")
      .update({
        status: "failed",
        error: {
          code: "VERSION_PERSIST",
          message:
            error instanceof Error
              ? error.message
              : "Failed to persist immutable website version",
        },
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    return;
  }

  await supabase
    .from("ai_generation_jobs")
    .update({
      status: "succeeded",
      website_id: websiteId,
      result_version_id: version.id,
      token_usage: usage,
      cost_estimate: cost,
      validation_attempts: attempts,
      finished_at: new Date().toISOString(),
      error: null,
      input_refs: {
        ...((job.input_refs as Record<string, unknown>) ?? {}),
        resultContentHash: version.content_hash,
        integrityChecksum: version.integrity_checksum,
        liveIntegrationClaim: false,
      },
    })
    .eq("id", jobId);
}

/** Minimal fixture website for tests — not a live provider result. */
export function buildFixtureWebsiteDocument(input: {
  projectId: string;
  websiteId?: string;
}) {
  const websiteId = input.websiteId ?? `site_${randomUUID().slice(0, 8)}`;
  return {
    schemaVersion: "1.0.0" as const,
    websiteId,
    projectId: input.projectId,
    siteSettings: { name: "Fixture Site", locale: "en" },
    designTokens: {
      colors: { primary: "#0B3D91" },
      typography: { fontFamilies: { heading: "Georgia", body: "system-ui" }, scales: {} },
      spacing: { unit: 8 },
      radii: {},
      shadows: {},
    },
    navigation: {
      items: [{ id: "nav_home", label: "Home", pageId: "page_home", children: [] }],
    },
    pages: [
      {
        id: "page_home",
        slug: "/",
        title: "Home",
        sectionIds: ["sec_hero"],
        seo: { title: "Home", description: "Fixture home page" },
      },
    ],
    sections: [
      {
        id: "sec_hero",
        pageId: "page_home",
        type: "section",
        componentIds: ["cmp_heading", "cmp_text", "cmp_cta"],
        props: {},
        styles: {},
      },
    ],
    components: [
      {
        id: "cmp_heading",
        type: "heading" as const,
        props: { text: "Welcome", level: 1 },
        styles: {},
        childrenIds: [],
      },
      {
        id: "cmp_text",
        type: "text" as const,
        props: { text: "Generated from fixture — not a live provider call." },
        styles: {},
        childrenIds: [],
      },
      {
        id: "cmp_cta",
        type: "button" as const,
        props: { label: "Contact", url: "/contact" },
        styles: {},
        childrenIds: [],
      },
    ],
    content: {},
    assetReferences: [],
    responsiveSettings: { breakpoints: { md: 960 }, mobileFirst: true },
    seo: { title: "Fixture Site", description: "Test fixture" },
    warnings: ["fixture_only"],
    unsupportedComponents: [],
  };
}
