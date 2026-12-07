import "server-only";

import { AppError } from "@/lib/errors";
import type { GenerationMode } from "@/lib/ai/generationSchemas";
import {
  AI_CONTEXT_LIMITS,
  DETERMINISTIC_ONLY_TASKS,
  estimateTokensFromChars,
  hashContent,
  sliceWebsiteContext,
  summariseApprovedRequirements,
  truncateText,
  type GenerationAiContext,
} from "@/lib/ai/tokenEfficiency";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";
import {
  getClientScopedCache,
  putClientScopedCache,
} from "./contextCacheService";

/**
 * Build token-efficient AI generation context.
 * Originals stay in DB/Drive — only summaries/excerpts go to n8n → AI.
 */
export async function buildGenerationAiContext(input: {
  clientId: string;
  projectId: string;
  requirementVersionId: string;
  requirementPayload: unknown;
  requirementVersionNumber?: number;
  mode: GenerationMode;
  instructions?: string | null;
  baseWebsiteVersionId?: string | null;
  targetPageId?: string | null;
  targetComponentId?: string | null;
  useServiceRole?: boolean;
}): Promise<GenerationAiContext> {
  const supabase = input.useServiceRole
    ? getSupabaseServiceClient()
    : await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }

  const reqSummary = summariseApprovedRequirements(input.requirementPayload);
  const instructions = truncateText(
    input.instructions ?? "",
    AI_CONTEXT_LIMITS.maxInstructionsChars,
  );

  // Brand guidelines (approved only) — capped
  const { data: brand } = await supabase
    .from("brand_blueprints")
    .select("id, version_number, payload")
    .eq("project_id", input.projectId)
    .eq("status", "approved")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  let brandGuidelines: GenerationAiContext["brandGuidelines"] = null;
  if (brand) {
    const raw = JSON.stringify((brand as { payload: unknown }).payload ?? {});
    const truncated = raw.length > AI_CONTEXT_LIMITS.maxBrandChars;
    brandGuidelines = {
      truncated,
      text: truncateText(raw, AI_CONTEXT_LIMITS.maxBrandChars),
    };
  }

  // Relevant transcript excerpts only (not full history)
  const { data: transcripts } = await supabase
    .from("transcripts")
    .select("id, extracted_text_preview, captured_at")
    .eq("client_id", input.clientId)
    .eq("project_id", input.projectId)
    .in("status", ["stored", "linked", "processed"])
    .order("captured_at", { ascending: false })
    .limit(AI_CONTEXT_LIMITS.maxPriorTranscripts);

  const transcriptExcerpts = (
    (transcripts ?? []) as Array<{
      id: string;
      extracted_text_preview: string | null;
      captured_at: string | null;
    }>
  ).map((t) => ({
    id: t.id,
    preview: truncateText(
      t.extracted_text_preview ?? "",
      AI_CONTEXT_LIMITS.maxTranscriptExcerptChars,
    ),
    capturedAt: t.captured_at,
  }));

  // Current website version — sliced for page/component revisions
  let currentWebsite: GenerationAiContext["currentWebsite"] = null;
  if (input.baseWebsiteVersionId) {
    const { data: base } = await supabase
      .from("website_versions")
      .select("id, version_number, content_hash, website_json, project_id")
      .eq("id", input.baseWebsiteVersionId)
      .eq("project_id", input.projectId)
      .maybeSingle();

    if (!base) {
      throw new AppError(
        "NOT_FOUND",
        "Base website version not found for project.",
      );
    }

    const row = base as {
      id: string;
      version_number: number;
      content_hash: string | null;
      website_json: unknown;
    };

    const slice = sliceWebsiteContext({
      websiteJson: row.website_json,
      mode: input.mode,
      targetPageId: input.targetPageId,
      targetComponentId: input.targetComponentId,
    });

    currentWebsite = {
      versionId: row.id,
      versionNumber: row.version_number,
      contentHash: row.content_hash,
      slice,
    };
  }

  const fingerprint = {
    clientId: input.clientId,
    projectId: input.projectId,
    requirementVersionId: input.requirementVersionId,
    reqSummaryText: reqSummary.text,
    brand: brandGuidelines?.text ?? null,
    transcriptIds: transcriptExcerpts.map((t) => t.id),
    transcriptPreviews: transcriptExcerpts.map((t) => t.preview),
    websiteVersionId: currentWebsite?.versionId ?? null,
    websiteContentHash: currentWebsite?.contentHash ?? null,
    sliceScope: currentWebsite?.slice.scope ?? null,
    sliceChars: currentWebsite?.slice.charCount ?? 0,
    mode: input.mode,
    instructions,
    targetPageId: input.targetPageId ?? null,
    targetComponentId: input.targetComponentId ?? null,
  };
  const contextHash = hashContent(fingerprint);

  const cached = await getClientScopedCache({
    clientId: input.clientId,
    projectId: input.projectId,
    cacheKind: "generation_context",
    contentHash: contextHash,
    useServiceRole: input.useServiceRole,
  });

  if (cached?.payload && cached.payload.schemaVersion === "1.0.0") {
    const cachedClientId = cached.payload.clientId;
    const cachedProjectId = cached.payload.projectId;
    // Never reuse another client's (or project's) cached AI context
    if (
      cachedClientId === input.clientId &&
      cachedProjectId === input.projectId
    ) {
      return {
        ...(cached.payload as unknown as GenerationAiContext),
        clientId: input.clientId,
        projectId: input.projectId,
        fromCache: true,
        estimatedTokens:
          cached.tokenEstimate ??
          (cached.payload.estimatedTokens as number | undefined) ??
          0,
      };
    }
  }

  const charCount =
    reqSummary.text.length +
    (brandGuidelines?.text.length ?? 0) +
    transcriptExcerpts.reduce((n, t) => n + t.preview.length, 0) +
    (currentWebsite?.slice.charCount ?? 0) +
    instructions.length;

  const context: GenerationAiContext = {
    schemaVersion: "1.0.0",
    clientId: input.clientId,
    projectId: input.projectId,
    contextHash,
    estimatedTokens: estimateTokensFromChars(charCount),
    fromCache: false,
    latestApprovedRequirement: {
      id: input.requirementVersionId,
      versionNumber: input.requirementVersionNumber ?? 0,
      summary: reqSummary.summary,
      truncated: reqSummary.truncated,
    },
    brandGuidelines,
    transcriptExcerpts,
    currentWebsite,
    requestedChange: {
      mode: input.mode,
      instructions: instructions || null,
      targetPageId: input.targetPageId ?? null,
      targetComponentId: input.targetComponentId ?? null,
    },
    preserveOutsideAi: {
      note: "Original requirement payloads, full transcripts, and full website JSON remain in Supabase/Drive — not sent to the AI provider.",
      originalRequirementVersionId: input.requirementVersionId,
      originalWebsiteVersionId: input.baseWebsiteVersionId ?? null,
    },
    deterministicReminder: DETERMINISTIC_ONLY_TASKS,
  };

  await putClientScopedCache({
    clientId: input.clientId,
    projectId: input.projectId,
    cacheKind: "generation_context",
    contentHash: contextHash,
    payload: context as unknown as Record<string, unknown>,
    tokenEstimate: context.estimatedTokens,
    ttlHours: AI_CONTEXT_LIMITS.cacheTtlHours,
    useServiceRole: input.useServiceRole,
  });

  return context;
}
