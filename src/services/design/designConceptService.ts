import "server-only";

import { createHash } from "node:crypto";
import { AppError } from "@/lib/errors";
import {
  designProviderLabel,
  normalizeDesignProvider,
  type DesignProvider,
} from "@/lib/design/providerRotation";
import { getSupabaseServiceClient } from "@/lib/supabase/server";
import { applySurgicalHtmlRevision } from "@/lib/design/surgicalHtmlRevision";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import type { Database } from "@/types/database";

export type DesignConceptRow =
  Database["public"]["Tables"]["design_concepts"]["Row"];

function hashContent(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

/**
 * Create + enqueue a design concept from Google Meet **notes** (Drive folder
 * "Google Meet"). n8n workflow 53 pulls notes and returns PNG/SVG previews.
 * Does not use paid Meet transcripts or historical dashboard uploads.
 */
export async function enqueueDesignConceptFromMeetNotes(input: {
  clientId: string;
  projectId?: string | null;
  meetingId: string;
  title?: string | null;
  joinUrl?: string | null;
  externalMeetingId?: string | null;
  actorUserId?: string | null;
}): Promise<{ conceptId: string; triggered: boolean; accepted: boolean; reason: string }> {
  const supabase = getSupabaseServiceClient();

  const { data: existing } = await supabase
    .from("design_concepts")
    .select("id, status")
    .eq("meeting_id", input.meetingId)
    .eq("source", "google_meet_notes")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (
    existing &&
    [
      "queued",
      "generating",
      "rendering",
      "ready",
      "awaiting_approval",
      "approved",
    ].includes(existing.status)
  ) {
    return {
      conceptId: existing.id,
      triggered: false,
      accepted: true,
      reason: `Design concept already ${existing.status}.`,
    };
  }

  const { data: maxRow } = await supabase
    .from("design_concepts")
    .select("version_number")
    .eq("meeting_id", input.meetingId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const versionNumber = (maxRow?.version_number ?? 0) + 1;
  const contentHash = hashContent([
    input.meetingId,
    String(versionNumber),
    "google_meet_notes",
  ]);

  const { data: concept, error } = await supabase
    .from("design_concepts")
    .insert({
      client_id: input.clientId,
      project_id: input.projectId ?? null,
      meeting_id: input.meetingId,
      transcript_id: null,
      version_number: versionNumber,
      source: "google_meet_notes",
      status: "queued",
      title: "Website design concept",
      summary: "Queued from Google Meet notes (Drive folder Google Meet)",
      content_hash: contentHash,
      provider: "anthropic",
      prompt_version: "design-concept-notes-v1",
      live_ai: false,
      render_mode: "stub",
      design_spec: {
        source: "google_meet_notes",
        drive_folder_name: "Google Meet",
      },
    })
    .select("id")
    .single();

  if (error || !concept) {
    throw new AppError("INTERNAL", "Failed to create design concept.", {
      cause: error,
    });
  }

  let triggered = false;
  let reason = "Design concept queued; n8n is not_configured.";
  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "design.concept.from_meet_notes",
      clientId: input.clientId,
      projectId: input.projectId ?? null,
      jobId: concept.id,
      idempotencyKey: `design-concept-notes:${concept.id}:${Date.now()}`,
      workflowPath: N8N_WEBHOOK_PATHS.meetNotesDesignConcept,
      payload: {
        design_concept_id: concept.id,
        meeting_id: input.meetingId,
        title: input.title ?? null,
        join_url: input.joinUrl ?? null,
        external_meeting_id: input.externalMeetingId ?? null,
        drive_folder_name: "Google Meet",
        content_hash: contentHash,
        provider: "anthropic",
        model: "claude-sonnet-4-5",
        prompt_version: "design-concept-notes-v1",
      },
    });
    triggered = true;
    reason = "Meet notes → design concept workflow triggered.";

    await supabase
      .from("design_concepts")
      .update({ status: "generating", updated_at: new Date().toISOString() })
      .eq("id", concept.id);

    const { data: meetingRow } = await supabase
      .from("meetings")
      .select("provider_meta")
      .eq("id", input.meetingId)
      .maybeSingle();
    const existingMeta =
      meetingRow &&
      typeof (meetingRow as { provider_meta?: unknown }).provider_meta ===
        "object" &&
      (meetingRow as { provider_meta: Record<string, unknown> }).provider_meta
        ? (meetingRow as { provider_meta: Record<string, unknown> }).provider_meta
        : {};

    await supabase
      .from("meetings")
      .update({
        auto_fetch_status: "pending",
        provider_meta: {
          ...existingMeta,
          notes_design_concept_id: concept.id,
          notes_design_requested_at: new Date().toISOString(),
        },
      })
      .eq("id", input.meetingId);
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actorUserId ?? null,
    client_id: input.clientId,
    action: "design_concept.enqueued_meet_notes",
    resource_type: "design_concepts",
    resource_id: concept.id,
    metadata: {
      meeting_id: input.meetingId,
      triggered,
    },
  });

  return { conceptId: concept.id, triggered, accepted: true, reason };
}

/**
 * Columns for Design Review list — omits multi-MB HTML / preview / design_spec.
 * Prefer the fuller set; fall back when a live DB has not applied later migrations.
 */
const DESIGN_CONCEPT_LIST_SELECTS = [
  [
    "id",
    "client_id",
    "project_id",
    "meeting_id",
    "transcript_id",
    "version_number",
    "parent_concept_id",
    "source",
    "status",
    "title",
    "summary",
    "render_mode",
    "content_hash",
    "provider",
    "model",
    "prompt_version",
    "live_ai",
    "error_message",
    "decision_feedback",
    "client_email",
    "drive_transcript_file_id",
    "drive_transcript_file_name",
    "design_version_label",
    "approval_status",
    // phase1 holds Drive transcript ids + ai_backend when top-level columns are null.
    // Without this, Design Review splits one run into solo:* groups and Grok columns go empty.
    "design_spec",
    "created_at",
    "updated_at",
  ].join(","),
  // Base table only (20261201010000) — always safe if design_concepts exists.
  [
    "id",
    "client_id",
    "project_id",
    "meeting_id",
    "transcript_id",
    "version_number",
    "parent_concept_id",
    "source",
    "status",
    "title",
    "summary",
    "render_mode",
    "content_hash",
    "provider",
    "model",
    "prompt_version",
    "live_ai",
    "error_message",
    "decision_feedback",
    "design_spec",
    "created_at",
    "updated_at",
  ].join(","),
] as const;

const DESIGN_CONCEPT_DETAIL_MAX_IDS = 12;

/** Preview hydrate — HTML + images only; skips multi-MB design_spec / WordPress packs. */
const DESIGN_CONCEPT_DETAIL_COLUMNS = [
  "id",
  "client_id",
  "project_id",
  "meeting_id",
  "transcript_id",
  "version_number",
  "parent_concept_id",
  "source",
  "status",
  "title",
  "summary",
  "render_mode",
  "content_hash",
  "provider",
  "model",
  "prompt_version",
  "live_ai",
  "error_message",
  "decision_feedback",
  "client_email",
  "drive_transcript_file_id",
  "drive_transcript_file_name",
  "design_version_label",
  "approval_status",
  "created_at",
  "updated_at",
  "prototype_html",
  "desktop_preview_data_url",
  "mobile_preview_data_url",
].join(",");

type HydrateOptions = {
  /**
   * `list` — metadata only (no HTML / previews / design_spec).
   * `preview` — HTML + preview images; skip WordPress packs from design_spec.
   * `full` — include design_spec-derived WordPress / production fields.
   */
  mode?: "list" | "preview" | "full";
  /** @deprecated Prefer `mode`. When false, behaves like `list`. */
  includeHeavy?: boolean;
};

function hydrateDesignConceptRow(
  row: DesignConceptRow,
  options: HydrateOptions = {},
): DesignConceptRow & Record<string, unknown> {
  const mode: "list" | "preview" | "full" =
    options.mode ??
    (options.includeHeavy === false ? "list" : "full");
  const includeSpec = mode === "full";
  const includePreviews = mode === "preview" || mode === "full";
  const spec =
    includeSpec && row.design_spec && typeof row.design_spec === "object"
      ? (row.design_spec as Record<string, unknown>)
      : {};
  const phase1 =
    spec.phase1 && typeof spec.phase1 === "object"
      ? (spec.phase1 as Record<string, unknown>)
      : {};

  const modelLower = String(row.model || "")
    .trim()
    .toLowerCase();
  const aiBackendFromModel =
    modelLower.startsWith("cursor-") || modelLower === "cursor-agent"
      ? "cursor"
      : modelLower.startsWith("claude-") || modelLower.startsWith("claude_")
        ? "api"
        : null;

  const base: DesignConceptRow & Record<string, unknown> = {
    ...row,
    client_email:
      (row as { client_email?: string | null }).client_email ??
      (typeof phase1.client_email === "string" ? phase1.client_email : null),
    design_version_label:
      (row as { design_version_label?: string | null }).design_version_label ??
      (typeof phase1.design_version_label === "string"
        ? phase1.design_version_label
        : null),
    drive_transcript_file_id:
      (row as { drive_transcript_file_id?: string | null })
        .drive_transcript_file_id ??
      (typeof phase1.drive_transcript_file_id === "string"
        ? phase1.drive_transcript_file_id
        : null),
    drive_transcript_file_name:
      (row as { drive_transcript_file_name?: string | null })
        .drive_transcript_file_name ??
      (typeof phase1.drive_transcript_file_name === "string"
        ? phase1.drive_transcript_file_name
        : null),
    approval_status: (() => {
      const fromRow = (row as { approval_status?: string | null })
        .approval_status;
      if (
        fromRow === "pending" ||
        fromRow === "approved" ||
        fromRow === "rejected"
      ) {
        return fromRow;
      }
      if (
        phase1.approval_status === "pending" ||
        phase1.approval_status === "approved" ||
        phase1.approval_status === "rejected"
      ) {
        return phase1.approval_status;
      }
      if (row.status === "approved" || row.status === "rejected") {
        return row.status;
      }
      return "pending" as const;
    })(),
    design_provider:
      normalizeDesignProvider(row.provider) ??
      normalizeDesignProvider(phase1.design_provider) ??
      normalizeDesignProvider(phase1.provider) ??
      "anthropic",
    design_provider_label: designProviderLabel(
      normalizeDesignProvider(row.provider) ??
        normalizeDesignProvider(phase1.design_provider) ??
        normalizeDesignProvider(phase1.provider) ??
        "anthropic",
    ),
    ai_backend:
      (typeof phase1.ai_backend === "string" ? phase1.ai_backend : null) ??
      (typeof (row as { ai_backend?: string | null }).ai_backend === "string"
        ? (row as { ai_backend?: string | null }).ai_backend
        : null) ??
      aiBackendFromModel,
    n8n_resume_url:
      (row as { n8n_resume_url?: string | null }).n8n_resume_url ??
      (typeof phase1.n8n_resume_url === "string"
        ? phase1.n8n_resume_url
        : null),
  };

  if (mode === "list") {
    // Keep only phase1 metadata for batching (transcript id / ai_backend). Drop HTML blobs.
    const slimPhase1: Record<string, string> = {};
    for (const key of [
      "client_email",
      "drive_transcript_file_id",
      "drive_transcript_file_name",
      "drive_client_folder_id",
      "drive_design_folder_id",
      "design_version_label",
      "design_provider",
      "provider",
      "ai_backend",
      "approval_status",
      "parent_concept_id",
    ] as const) {
      const value = phase1[key];
      if (typeof value === "string" && value.trim()) {
        slimPhase1[key] = value;
      }
    }
    const slimSpec =
      Object.keys(slimPhase1).length > 0
        ? ({ phase1: slimPhase1 } as DesignConceptRow["design_spec"])
        : ({} as DesignConceptRow["design_spec"]);
    return {
      ...base,
      design_spec: slimSpec,
      prototype_html: null,
      desktop_preview_data_url: null,
      mobile_preview_data_url: null,
      wordpress_package: null,
      production_html: null,
      production_css: null,
      production_javascript: null,
      wordpress_custom_html: null,
      wordpress_upload: null,
      wordpress_page_url: null,
      wordpress_edit_url: null,
      preview_loaded: false,
    };
  }

  const html = includePreviews ? (row.prototype_html ?? null) : null;
  const hasHtml = Boolean(typeof html === "string" && html.trim());
  // When HTML exists, drop base64 PNGs so the API response stays small.
  const desktop =
    includePreviews && !hasHtml ? (row.desktop_preview_data_url ?? null) : null;
  const mobile =
    includePreviews && !hasHtml ? (row.mobile_preview_data_url ?? null) : null;

  if (mode === "preview") {
    return {
      ...base,
      design_spec: {},
      prototype_html: html,
      desktop_preview_data_url: desktop,
      mobile_preview_data_url: mobile,
      wordpress_package: null,
      production_html: null,
      production_css: null,
      production_javascript: null,
      wordpress_custom_html: null,
      wordpress_upload: null,
      wordpress_page_url: null,
      wordpress_edit_url: null,
      preview_loaded: true,
    };
  }

  return {
    ...base,
    prototype_html: html,
    desktop_preview_data_url: desktop,
    mobile_preview_data_url: mobile,
    wordpress_package:
      phase1.wordpress_package && typeof phase1.wordpress_package === "object"
        ? phase1.wordpress_package
        : null,
    production_html:
      typeof phase1.production_html === "string"
        ? phase1.production_html
        : null,
    production_css:
      typeof phase1.production_css === "string" ? phase1.production_css : null,
    production_javascript:
      typeof phase1.production_javascript === "string"
        ? phase1.production_javascript
        : null,
    wordpress_custom_html:
      typeof phase1.wordpress_custom_html === "string"
        ? phase1.wordpress_custom_html
        : null,
    wordpress_upload:
      phase1.wordpress_upload && typeof phase1.wordpress_upload === "object"
        ? phase1.wordpress_upload
        : null,
    wordpress_page_url:
      typeof phase1.wordpress_page_url === "string"
        ? phase1.wordpress_page_url
        : null,
    wordpress_edit_url:
      typeof phase1.wordpress_edit_url === "string"
        ? phase1.wordpress_edit_url
        : null,
    preview_loaded: true,
  };
}

/**
 * Finish generating revisions that are actually simple rename/add-nav edits.
 * Loads only the stuck candidates (not the whole list) and runs off the request path.
 */
async function recoverStuckSurgicalRevisionsByIds(
  conceptIds: string[],
): Promise<void> {
  if (!conceptIds.length) return;
  const supabase = getSupabaseServiceClient();
  const { data } = await supabase
    .from("design_concepts")
    .select(
      "id, client_id, parent_concept_id, status, design_spec, prototype_html, desktop_preview_data_url, mobile_preview_data_url, render_mode",
    )
    .in("id", conceptIds.slice(0, 3))
    .in("status", ["generating", "queued", "rendering"]);

  const candidates = (data ?? []) as DesignConceptRow[];
  for (const row of candidates) {
    const spec =
      row.design_spec && typeof row.design_spec === "object"
        ? (row.design_spec as Record<string, unknown>)
        : {};
    const phase1 =
      spec.phase1 && typeof spec.phase1 === "object"
        ? (spec.phase1 as Record<string, unknown>)
        : {};
    const feedback = asString(phase1.rejection_feedback);
    if (!feedback) continue;

    let html = asString(row.prototype_html);
    let desktop = asString(row.desktop_preview_data_url);
    let mobile = asString(row.mobile_preview_data_url);
    let renderMode = row.render_mode;
    if (!html && row.parent_concept_id) {
      const { data: parent } = await supabase
        .from("design_concepts")
        .select(
          "prototype_html,desktop_preview_data_url,mobile_preview_data_url,render_mode",
        )
        .eq("id", row.parent_concept_id)
        .maybeSingle();
      html = asString(parent?.prototype_html);
      desktop = desktop || asString(parent?.desktop_preview_data_url);
      mobile = mobile || asString(parent?.mobile_preview_data_url);
      renderMode = renderMode || parent?.render_mode || "live";
    }
    if (!html) continue;

    const surgical = applySurgicalHtmlRevision(html, feedback);
    if (!surgical.applied || !surgical.html) continue;

    const readyAt = new Date().toISOString();
    const nextHash = hashContent([row.id, surgical.html, feedback, readyAt]);
    const { data: readyRow } = await supabase
      .from("design_concepts")
      .update({
        status: "ready",
        summary: surgical.summary,
        prototype_html: surgical.html,
        desktop_preview_data_url: desktop,
        mobile_preview_data_url: mobile,
        render_mode: renderMode || "live",
        live_ai: true,
        content_hash: nextHash,
        error_message: null,
        updated_at: readyAt,
        design_spec: {
          ...spec,
          phase1: {
            ...phase1,
            approval_status: "pending",
            regenerate_requested: false,
            cursor_revision_pending: false,
            surgical_local: true,
            surgical_summary: surgical.summary,
            unstuck_at: readyAt,
          },
        },
      })
      .eq("id", row.id)
      .in("status", ["generating", "queued", "rendering"])
      .select("*")
      .maybeSingle();

    if (!readyRow) continue;

    if (row.parent_concept_id && row.client_id) {
      try {
        await supabase.from("design_concept_messages").insert({
          concept_id: row.parent_concept_id,
          client_id: row.client_id,
          role: "assistant",
          body: `${surgical.summary} Please review the updated preview.`,
          revision_concept_id: row.id,
          created_by: null,
        });
      } catch {
        // Chat table may be unavailable; concept update still counts.
      }
    }
  }
}

export async function listDesignConcepts(input: {
  clientId?: string;
  limit?: number;
}): Promise<DesignConceptRow[]> {
  const supabase = getSupabaseServiceClient();
  const limit = input.limit ?? 50;
  let data: unknown = null;
  let lastError: unknown = null;

  for (const columns of DESIGN_CONCEPT_LIST_SELECTS) {
    let query = supabase
      .from("design_concepts")
      .select(columns)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (input.clientId) {
      query = query.eq("client_id", input.clientId);
    }

    const result = await query;
    if (!result.error) {
      data = result.data;
      lastError = null;
      break;
    }
    lastError = result.error;
  }

  // Last resort: pull * then strip heavy fields in-process (slower, but restores UI).
  if (lastError) {
    let query = supabase
      .from("design_concepts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (input.clientId) {
      query = query.eq("client_id", input.clientId);
    }
    const result = await query;
    if (result.error) {
      const detail =
        typeof lastError === "object" &&
        lastError &&
        "message" in lastError &&
        typeof (lastError as { message?: unknown }).message === "string"
          ? (lastError as { message: string }).message
          : "unknown database error";
      throw new AppError(
        "INTERNAL",
        `Failed to list design concepts. (${detail})`,
        { cause: result.error },
      );
    }
    data = result.data;
  }

  const rows = ((data ?? []) as unknown as DesignConceptRow[]).map((row) =>
    hydrateDesignConceptRow(row, { mode: "list" }),
  ) as DesignConceptRow[];

  const stuckIds = rows
    .filter((row) =>
      ["generating", "queued", "rendering"].includes(row.status),
    )
    .slice(0, 3)
    .map((row) => row.id);

  // Never block the list on surgical recovery (was up to 2.5s).
  if (stuckIds.length) {
    void recoverStuckSurgicalRevisionsByIds(stuckIds).catch(() => undefined);
  }

  return rows;
}

/**
 * Preview payloads for the visible Design Review batch only.
 * Caps IDs so a client cannot pull unbounded HTML blobs.
 * Omits design_spec; drops base64 preview images when HTML is present.
 */
export async function getDesignConceptsByIds(input: {
  ids: string[];
  clientId?: string;
}): Promise<DesignConceptRow[]> {
  const ids = Array.from(
    new Set(input.ids.map((id) => id.trim()).filter(Boolean)),
  ).slice(0, DESIGN_CONCEPT_DETAIL_MAX_IDS);

  if (!ids.length) return [];

  const supabase = getSupabaseServiceClient();
  let data: unknown = null;
  let error: unknown = null;

  {
    let query = supabase
      .from("design_concepts")
      .select(DESIGN_CONCEPT_DETAIL_COLUMNS)
      .in("id", ids);
    if (input.clientId) {
      query = query.eq("client_id", input.clientId);
    }
    const result = await query;
    if (!result.error) {
      data = result.data;
    } else {
      error = result.error;
      let fallback = supabase.from("design_concepts").select("*").in("id", ids);
      if (input.clientId) {
        fallback = fallback.eq("client_id", input.clientId);
      }
      const full = await fallback;
      if (full.error) {
        throw new AppError(
          "INTERNAL",
          "Failed to load design concept details.",
          { cause: full.error },
        );
      }
      data = full.data;
      error = null;
    }
  }

  if (error) {
    throw new AppError("INTERNAL", "Failed to load design concept details.", {
      cause: error,
    });
  }

  return ((data ?? []) as unknown as DesignConceptRow[]).map(
    (row) => hydrateDesignConceptRow(row, { mode: "preview" }) as DesignConceptRow,
  );
}

export async function getDesignConcept(
  conceptId: string,
): Promise<DesignConceptRow> {
  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase
    .from("design_concepts")
    .select("*")
    .eq("id", conceptId)
    .maybeSingle();

  if (error) {
    throw new AppError("INTERNAL", "Failed to load design concept.", {
      cause: error,
    });
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Design concept not found.");
  }
  return hydrateDesignConceptRow(data as DesignConceptRow) as DesignConceptRow;
}

const DECIDABLE_STATUSES = new Set(["ready", "awaiting_approval"]);

export type DesignDecisionResult = {
  concept: DesignConceptRow;
  nextProvider: DesignProvider | null;
  nextProviderLabel: string | null;
  resumedWait: boolean;
  regenerating: boolean;
  packagingTriggered: boolean;
};

export async function decideDesignConcept(input: {
  conceptId: string;
  clientId: string;
  actorUserId: string;
  decision: "approved" | "rejected";
  feedback?: string | null;
  expectedContentHash: string;
}): Promise<DesignDecisionResult> {
  const supabase = getSupabaseServiceClient();
  const concept = await getDesignConcept(input.conceptId);

  if (concept.client_id !== input.clientId) {
    throw new AppError("FORBIDDEN", "Design concept client mismatch.");
  }
  if (!DECIDABLE_STATUSES.has(concept.status)) {
    throw new AppError(
      "CONFLICT",
      `Design concept is ${concept.status}; only ready/awaiting_approval concepts can be decided.`,
    );
  }
  if (
    !concept.content_hash ||
    concept.content_hash !== input.expectedContentHash
  ) {
    throw new AppError(
      "CONFLICT",
      "Content hash mismatch — concept may have changed.",
    );
  }

  const currentProvider =
    normalizeDesignProvider(concept.provider) ??
    normalizeDesignProvider(
      (concept as { design_provider?: string }).design_provider,
    ) ??
    "anthropic";
  const nextStatus = input.decision === "approved" ? "approved" : "rejected";
  const existingSpec =
    concept.design_spec && typeof concept.design_spec === "object"
      ? (concept.design_spec as Record<string, unknown>)
      : {};
  const existingPhase1 =
    existingSpec.phase1 && typeof existingSpec.phase1 === "object"
      ? (existingSpec.phase1 as Record<string, unknown>)
      : {};
  const resumeUrl =
    typeof existingPhase1.n8n_resume_url === "string"
      ? existingPhase1.n8n_resume_url
      : (concept as { n8n_resume_url?: string | null }).n8n_resume_url || null;

  const { data, error } = await supabase
    .from("design_concepts")
    .update({
      status: nextStatus,
      decision_feedback: input.feedback?.trim() || null,
      decided_by: input.actorUserId,
      decided_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      design_spec: {
        ...existingSpec,
        phase1: {
          ...existingPhase1,
          approval_status: input.decision,
          decided_at: new Date().toISOString(),
          previous_provider: currentProvider,
          next_provider: null,
          regenerate_requested: false,
        },
      },
    })
    .eq("id", input.conceptId)
    .in("status", ["ready", "awaiting_approval"])
    .eq("content_hash", input.expectedContentHash)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new AppError("INTERNAL", "Failed to record design decision.", {
      cause: error,
    });
  }
  if (!data) {
    throw new AppError(
      "CONFLICT",
      "Design decision not applied (already decided or hash changed).",
    );
  }

  let resumedWait = false;
  if (resumeUrl) {
    try {
      // n8n Wait (webhook) resumes on GET by default; query carries the decision.
      const resume = new URL(resumeUrl);
      resume.searchParams.set("decision", input.decision);
      resume.searchParams.set("conceptId", input.conceptId);
      resume.searchParams.set("contentHash", input.expectedContentHash);
      resume.searchParams.set("previousProvider", currentProvider);
      resume.searchParams.set("parentConceptId", input.conceptId);
      if (input.feedback?.trim()) {
        resume.searchParams.set("feedback", input.feedback.trim().slice(0, 1500));
      }

      const resumeRes = await fetch(resume.toString(), {
        method: "GET",
        headers: {
          "ngrok-skip-browser-warning": "true",
          Accept: "application/json",
        },
      });
      resumedWait = resumeRes.ok;
      if (!resumedWait) {
        // Fallback for Wait nodes configured for POST.
        const postRes = await fetch(resumeUrl, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "ngrok-skip-browser-warning": "true",
          },
          body: JSON.stringify({
            decision: input.decision,
            feedback: input.feedback?.trim() || null,
            conceptId: input.conceptId,
            contentHash: input.expectedContentHash,
            previousProvider: currentProvider,
            parentConceptId: input.conceptId,
          }),
        });
        resumedWait = postRes.ok;
      }
    } catch {
      resumedWait = false;
    }
  }

  // Parallel Claude/ChatGPT/Gemini concepts are created up front. Rejecting one
  // records feedback only — it does not auto-spawn the next provider.
  let regenerating = false;
  let packagingTriggered = false;
  let siblingsSuperseded = 0;
  const webhookBase =
    process.env.N8N_BASE_URL?.replace(/\/$/, "") ||
    "https://n8n.bestechvision.com";

  // Approve: package + upload existing concept when Wait resume is spent (no new design version).
  if (input.decision === "approved" && !resumedWait) {
    const prototypeHtml = asString(concept.prototype_html);
    const requirements =
      existingSpec.requirements && typeof existingSpec.requirements === "object"
        ? existingSpec.requirements
        : existingPhase1.requirements &&
            typeof existingPhase1.requirements === "object"
          ? existingPhase1.requirements
          : null;
    const designVersionLabel =
      asString(concept.design_version_label) ||
      asString(existingPhase1.design_version_label);
    const payload = {
      clientEmail:
        asString(existingPhase1.client_email) ||
        asString((concept as { client_email?: string }).client_email),
      clientFolderId: asString(existingPhase1.drive_client_folder_id),
      transcriptFileId: asString(existingPhase1.drive_transcript_file_id),
      transcriptFileName: asString(existingPhase1.drive_transcript_file_name),
      generationsFolderId: asString(existingPhase1.drive_generation_folder_id),
      meetingId: concept.meeting_id,
      projectId: concept.project_id,
      clientId: concept.client_id,
      decision: "approved" as const,
      approveExisting: true,
      forceApprovePackage: true,
      approvedConceptId: input.conceptId,
      previousConceptId: input.conceptId,
      parentConceptId: input.conceptId,
      designProvider: currentProvider,
      previousProvider: currentProvider,
      versionNumber:
        typeof concept.version_number === "number" ? concept.version_number : 1,
      contentHash: input.expectedContentHash,
      ...(prototypeHtml ? { prototypeHtml } : {}),
      ...(designVersionLabel ? { designVersionLabel } : {}),
      ...(requirements ? { requirements } : {}),
      ...(asString(concept.title) ? { title: asString(concept.title) } : {}),
    };

    if (
      payload.clientEmail &&
      payload.clientFolderId &&
      payload.transcriptFileId
    ) {
      try {
        const packRes = await fetch(
          `${webhookBase}/webhook/${N8N_WEBHOOK_PATHS.transcriptToWebsiteDesign}`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "ngrok-skip-browser-warning": "true",
            },
            body: JSON.stringify(payload),
          },
        );
        packagingTriggered = packRes.ok;
      } catch {
        packagingTriggered = false;
      }
    }
  } else if (input.decision === "approved" && resumedWait) {
    packagingTriggered = true;
  }

  if (input.decision === "approved") {
    siblingsSuperseded = await supersedeSiblingDesignConcepts({
      approvedConceptId: input.conceptId,
      clientId: input.clientId,
      actorUserId: input.actorUserId,
      driveTranscriptFileId: asString(existingPhase1.drive_transcript_file_id),
      meetingId: concept.meeting_id,
    });
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actorUserId,
    client_id: input.clientId,
    action: `design_concept.${input.decision}`,
    resource_type: "design_concepts",
    resource_id: input.conceptId,
    metadata: {
      content_hash: input.expectedContentHash,
      feedback: input.feedback ?? null,
      previous_provider: currentProvider,
      next_provider: null,
      resumed_wait: resumedWait,
      regenerating,
      packaging_triggered: packagingTriggered,
      siblings_superseded: siblingsSuperseded,
    },
  });

  return {
    concept: hydrateDesignConceptRow(data as DesignConceptRow) as DesignConceptRow,
    nextProvider: null,
    nextProviderLabel: null,
    resumedWait,
    regenerating,
    packagingTriggered,
  };
}

async function supersedeSiblingDesignConcepts(input: {
  approvedConceptId: string;
  clientId: string;
  actorUserId: string;
  driveTranscriptFileId: string | null;
  meetingId: string | null;
}): Promise<number> {
  const supabase = getSupabaseServiceClient();
  let query = supabase
    .from("design_concepts")
    .select("id, status, design_spec")
    .eq("client_id", input.clientId)
    .neq("id", input.approvedConceptId)
    .in("status", ["ready", "awaiting_approval", "generating", "rendering", "queued"]);

  if (input.meetingId) {
    query = query.eq("meeting_id", input.meetingId);
  }

  const { data: candidates, error } = await query;
  if (error || !candidates?.length) return 0;

  const siblingIds = candidates
    .filter((row) => {
      if (!input.driveTranscriptFileId) return Boolean(input.meetingId);
      const spec =
        row.design_spec && typeof row.design_spec === "object"
          ? (row.design_spec as Record<string, unknown>)
          : {};
      const phase1 =
        spec.phase1 && typeof spec.phase1 === "object"
          ? (spec.phase1 as Record<string, unknown>)
          : {};
      return (
        asString(phase1.drive_transcript_file_id) === input.driveTranscriptFileId
      );
    })
    .map((row) => row.id);

  if (!siblingIds.length) return 0;

  const decidedAt = new Date().toISOString();
  const { data: updated, error: updateError } = await supabase
    .from("design_concepts")
    .update({
      status: "rejected",
      decision_feedback: "Superseded by approved parallel design concept.",
      decided_by: input.actorUserId,
      decided_at: decidedAt,
      updated_at: decidedAt,
    })
    .in("id", siblingIds)
    .in("status", ["ready", "awaiting_approval", "generating", "rendering", "queued"])
    .select("id");

  if (updateError) {
    throw new AppError("INTERNAL", "Failed to supersede sibling design concepts.", {
      cause: updateError,
    });
  }

  return updated?.length ?? 0;
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function asUuid(value: unknown): string | null {
  const text = asString(value);
  if (!text) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    text,
  )
    ? text
    : null;
}

async function resolveDashboardClientId(input: {
  clientId?: string | null;
  clientEmail?: string | null;
  driveClientFolderId?: string | null;
}): Promise<string> {
  const supabase = getSupabaseServiceClient();
  const clientId = asUuid(input.clientId);
  if (clientId) {
    const { data } = await supabase
      .from("clients")
      .select("id")
      .eq("id", clientId)
      .maybeSingle();
    if (data?.id) return data.id;
  }

  const email = asString(input.clientEmail)?.toLowerCase() ?? null;
  if (email) {
    const { data } = await supabase
      .from("clients")
      .select("id")
      .eq("email_normalized", email)
      .maybeSingle();
    if (data?.id) {
      if (input.driveClientFolderId) {
        await supabase
          .from("clients")
          .update({
            google_drive_folder_id: input.driveClientFolderId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", data.id)
          .is("google_drive_folder_id", null);
      }
      return data.id;
    }

    const { data: created, error } = await supabase
      .from("clients")
      .insert({
        email,
        display_name: email,
        status: "active",
        provisioning_status: "ready",
        google_drive_folder_id: input.driveClientFolderId ?? null,
      })
      .select("id")
      .single();

    if (error || !created) {
      throw new AppError(
        "INTERNAL",
        "Failed to resolve or create dashboard client for design concept.",
        { cause: error },
      );
    }
    return created.id;
  }

  throw new AppError(
    "BAD_REQUEST",
    "Design callback missing client_id and client_email.",
  );
}

async function resolveOptionalMeetingId(
  meetingId: string | null,
): Promise<string | null> {
  const id = asUuid(meetingId);
  if (!id) return null;
  const supabase = getSupabaseServiceClient();
  const { data } = await supabase
    .from("meetings")
    .select("id")
    .eq("id", id)
    .maybeSingle();
  return data?.id ?? null;
}

async function resolveOptionalProjectId(
  projectId: string | null,
): Promise<string | null> {
  const id = asUuid(projectId);
  if (!id) return null;
  const supabase = getSupabaseServiceClient();
  const { data } = await supabase
    .from("projects")
    .select("id")
    .eq("id", id)
    .maybeSingle();
  return data?.id ?? null;
}

export async function applyDesignConceptWorkflowCallback(input: {
  eventType: string;
  clientId?: string | null;
  projectId?: string | null;
  status: "succeeded" | "failed" | "running";
  result?: Record<string, unknown>;
  error?: { message: string; code?: string } | null;
  n8nExecutionId?: string | null;
}) {
  if (
    input.eventType !== "design.concept.generate" &&
    input.eventType !== "design.concept.ready" &&
    input.eventType !== "design.concept.from_meet_notes" &&
    input.eventType !== "design.concept.from_client_drive_transcript"
  ) {
    return;
  }

  const supabase = getSupabaseServiceClient();
  const result = input.result ?? {};
  const isDriveTranscript =
    input.eventType === "design.concept.from_client_drive_transcript";

  let conceptId = asUuid(result.design_concept_id);

  if (!conceptId && isDriveTranscript && result.create_if_missing === true) {
    const clientEmail = asString(result.client_email);
    const driveTranscriptFileId = asString(result.drive_transcript_file_id);
    const driveClientFolderId = asString(result.drive_client_folder_id);
    if (!driveTranscriptFileId) {
      throw new AppError(
        "BAD_REQUEST",
        "drive_transcript_file_id required to create design concept.",
      );
    }

    const provider =
      normalizeDesignProvider(result.provider) ??
      normalizeDesignProvider(result.design_provider) ??
      "anthropic";
    const modelHint = asString(result.model) || "";
    const aiBackend =
      asString(result.ai_backend) ||
      (modelHint.toLowerCase().startsWith("cursor-") ||
      modelHint.toLowerCase() === "cursor-agent"
        ? "cursor"
        : modelHint.toLowerCase().startsWith("claude")
          ? "api"
          : "cursor");

    // Prefer content_hash / design_spec until Drive columns are migrated live.
    // Hash includes provider + ai_backend so Grok Claude and Anthropic-key Claude stay distinct.
    const contentHash =
      asString(result.content_hash) ??
      hashContent([
        driveTranscriptFileId,
        asString(result.design_version_label) || "v1",
        provider,
        aiBackend,
        "client_drive_transcript",
      ]);

    const { data: existingByHash } = await supabase
      .from("design_concepts")
      .select("id, status")
      .eq("content_hash", contentHash)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let existingByTranscript = existingByHash;
    if (!existingByTranscript?.id) {
      const { data: bySpec } = await supabase
        .from("design_concepts")
        .select("id, status, provider, model, design_spec")
        .filter(
          "design_spec->phase1->>drive_transcript_file_id",
          "eq",
          driveTranscriptFileId,
        )
        .order("created_at", { ascending: false })
        .limit(20);
      const match = (bySpec ?? []).find((row) => {
        const phase1 =
          row.design_spec &&
          typeof row.design_spec === "object" &&
          (row.design_spec as { phase1?: Record<string, unknown> }).phase1 &&
          typeof (row.design_spec as { phase1?: Record<string, unknown> })
            .phase1 === "object"
            ? ((row.design_spec as { phase1: Record<string, unknown> })
                .phase1 as Record<string, unknown>)
            : {};
        const rowProvider =
          normalizeDesignProvider(row.provider) ??
          normalizeDesignProvider(phase1.design_provider);
        if (rowProvider !== provider) return false;
        const rowModel = String(row.model || "").toLowerCase();
        const rowBackend =
          (typeof phase1.ai_backend === "string" ? phase1.ai_backend : null) ||
          (rowModel.startsWith("cursor-") || rowModel === "cursor-agent"
            ? "cursor"
            : rowModel.startsWith("claude")
              ? "api"
              : "cursor");
        return rowBackend === aiBackend;
      });
      existingByTranscript = match ?? null;
    }

    const canReuseExisting =
      Boolean(existingByTranscript?.id) &&
      existingByTranscript?.status &&
      !["rejected", "failed", "approved"].includes(
        String(existingByTranscript.status),
      ) &&
      result.force_new_version !== true;

    if (canReuseExisting && existingByTranscript?.id) {
      conceptId = existingByTranscript.id;
    } else {
      const dashboardClientId = await resolveDashboardClientId({
        clientId: input.clientId,
        clientEmail,
        driveClientFolderId,
      });
      const meetingId = await resolveOptionalMeetingId(
        asString(result.meeting_id),
      );
      const projectId = await resolveOptionalProjectId(
        asString(input.projectId) ?? asString(result.project_id),
      );
      // Allocate a meeting-scoped version so parallel providers never collide
      // on UNIQUE (meeting_id, version_number). Provider ordinal keeps
      // simultaneous Claude/ChatGPT/Gemini (+ Anthropic-key Claude) inserts distinct.
      const providerOrdinal =
        provider === "openai"
          ? 2
          : provider === "gemini"
            ? 3
            : aiBackend === "api"
              ? 4
              : 1;
      let versionNumber = providerOrdinal;
      if (meetingId) {
        const { data: maxRow } = await supabase
          .from("design_concepts")
          .select("version_number")
          .eq("meeting_id", meetingId)
          .order("version_number", { ascending: false })
          .limit(1)
          .maybeSingle();
        versionNumber = (maxRow?.version_number ?? 0) + providerOrdinal;
      } else if (
        typeof result.version_number === "number" &&
        result.version_number > 0
      ) {
        versionNumber = Math.floor(result.version_number);
      }
      const parentConceptId = asUuid(result.parent_concept_id);

      // Live DB may not have Drive columns yet (client_email, drive_*,
      // approval_status, design_version_label). Keep those in design_spec.phase1.
      const { data: created, error } = await supabase
        .from("design_concepts")
        .insert({
          client_id: dashboardClientId,
          project_id: projectId,
          meeting_id: meetingId,
          version_number: versionNumber,
          parent_concept_id: parentConceptId,
          // Live constraint may still only allow google_meet until migration runs.
          source: "google_meet",
          status: "generating",
          title: asString(result.title) || "Website design concept",
          summary:
            asString(result.summary) ||
            "Queued from client Drive meeting transcript",
          content_hash: contentHash,
          provider,
          model: asString(result.model),
          prompt_version: "design-concept-drive-transcript-v1",
          live_ai: false,
          render_mode: "stub",
          design_spec: {
            source: "client_drive_transcript",
            meeting_ref: asString(result.meeting_id),
            phase1: {
              client_email: clientEmail,
              drive_client_folder_id: driveClientFolderId,
              drive_transcript_file_id: driveTranscriptFileId,
              drive_transcript_file_name: asString(
                result.drive_transcript_file_name,
              ),
              drive_generation_folder_id: asString(
                result.drive_generation_folder_id,
              ),
              drive_design_folder_id: asString(result.drive_design_folder_id),
              design_version_label: asString(result.design_version_label),
              design_provider: provider,
              provider,
              ai_backend: aiBackend,
              parent_concept_id: parentConceptId,
              rejection_feedback: asString(result.rejection_feedback),
              approval_status: "pending",
            },
          },
        })
        .select("id")
        .single();

      if (error || !created) {
        throw new AppError(
          "INTERNAL",
          `Failed to create design concept.${error?.message ? ` ${error.message}` : ""}`,
          { cause: error },
        );
      }
      conceptId = created.id;
    }
  }

  if (!conceptId) return;

  // Approved branch: production HTML/CSS/JS WordPress package callback.
  const hasWordpressPackage =
    (result.wordpress_package &&
      typeof result.wordpress_package === "object") ||
    asString(result.production_html) ||
    asString(result.wordpress_custom_html);
  if (hasWordpressPackage && input.status === "succeeded") {
    const { data: existing } = await supabase
      .from("design_concepts")
      .select("id, design_spec, status, title, summary")
      .eq("id", conceptId)
      .maybeSingle();
    if (!existing?.id) return;

    const existingSpec =
      existing.design_spec && typeof existing.design_spec === "object"
        ? (existing.design_spec as Record<string, unknown>)
        : {};
    const existingPhase1 =
      existingSpec.phase1 && typeof existingSpec.phase1 === "object"
        ? (existingSpec.phase1 as Record<string, unknown>)
        : {};
    const pack =
      result.wordpress_package && typeof result.wordpress_package === "object"
        ? (result.wordpress_package as Record<string, unknown>)
        : {
            html: asString(result.production_html),
            css: asString(result.production_css),
            javascript: asString(result.production_javascript),
            custom_html: asString(result.wordpress_custom_html),
            readme: asString(result.wordpress_readme),
            files: [],
          };

    // Do not overwrite prototype_html with multi-file pack.html (links to
    // style.css). iframe srcDoc cannot load those files, so the Design Review
    // preview looked unstyled after approval. Production assets live in
    // design_spec.phase1 only; the interactive prototype stays as-is.
    await supabase
      .from("design_concepts")
      .update({
        status: "approved",
        title: asString(result.title) || existing.title,
        summary:
          asString(result.summary) ||
          existing.summary ||
          "Approved design packaged for WordPress upload",
        design_spec: {
          ...existingSpec,
          phase1: {
            ...existingPhase1,
            approval_status: "approved",
            wordpress_package: pack,
            production_html:
              asString(result.production_html) ||
              (typeof pack.html === "string" ? pack.html : null),
            production_css:
              asString(result.production_css) ||
              (typeof pack.css === "string" ? pack.css : null),
            production_javascript:
              asString(result.production_javascript) ||
              (typeof pack.javascript === "string" ? pack.javascript : null),
            wordpress_custom_html:
              asString(result.wordpress_custom_html) ||
              (typeof pack.custom_html === "string" ? pack.custom_html : null),
            wordpress_upload:
              result.wordpress_upload &&
              typeof result.wordpress_upload === "object"
                ? (result.wordpress_upload as Record<string, unknown>)
                : existingPhase1.wordpress_upload ?? null,
            wordpress_page_url:
              asString(result.wordpress_page_url) ||
              asString(
                result.wordpress_upload &&
                  typeof result.wordpress_upload === "object"
                  ? ((result.wordpress_upload as Record<string, unknown>)
                      .link as string | null)
                  : null,
              ) ||
              (typeof existingPhase1.wordpress_page_url === "string"
                ? existingPhase1.wordpress_page_url
                : null),
            wordpress_edit_url:
              asString(result.wordpress_edit_url) ||
              asString(
                result.wordpress_upload &&
                  typeof result.wordpress_upload === "object"
                  ? ((result.wordpress_upload as Record<string, unknown>)
                      .editLink as string | null)
                  : null,
              ) ||
              (typeof existingPhase1.wordpress_edit_url === "string"
                ? existingPhase1.wordpress_edit_url
                : null),
            workflow_status:
              asString(result.workflow_status) ||
              (result.wordpress_upload &&
              typeof result.wordpress_upload === "object" &&
              (result.wordpress_upload as { ok?: boolean }).ok
                ? "approved_uploaded_to_wordpress"
                : "approved_production_ready"),
          },
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", conceptId);
    return;
  }

  if (input.status === "running") {
    await supabase
      .from("design_concepts")
      .update({
        status: "generating",
        updated_at: new Date().toISOString(),
      })
      .eq("id", conceptId);
    return;
  }

  if (input.status === "failed") {
    await supabase
      .from("design_concepts")
      .update({
        status: "failed",
        error_message: input.error?.message ?? "Design concept failed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", conceptId);

    const failedMeetingId = await resolveOptionalMeetingId(
      asString(result.meeting_id),
    );
    if (failedMeetingId) {
      const code = input.error?.code;
      await supabase
        .from("meetings")
        .update({
          auto_fetch_status:
            code === "NOT_AVAILABLE" ? "unavailable" : "failed",
        })
        .eq("id", failedMeetingId);
    }
    return;
  }

  const prototypeHtml = asString(result.prototype_html);
  const desktop = asString(result.desktop_preview_data_url);
  const mobile = asString(result.mobile_preview_data_url);
  const renderMode =
    (asString(result.render_mode) as "live" | "stub" | "failed" | null) ??
    "stub";
  const liveAi = Boolean(result.live_ai);
  const title = asString(result.title) || "Website design concept";
  const summary =
    asString(result.summary) ||
    (isDriveTranscript
      ? "Design concept awaiting approval"
      : "Design concept ready for review");
  const designSpecRaw =
    result.design_spec && typeof result.design_spec === "object"
      ? (result.design_spec as Record<string, unknown>)
      : {};
  const meetingRef =
    asString(result.meeting_id) ?? asString(designSpecRaw.meeting_ref);
  const designSpec = {
    ...designSpecRaw,
    ...(meetingRef ? { meeting_ref: meetingRef } : {}),
    ...(isDriveTranscript
      ? {
          source: "client_drive_transcript",
          phase1: {
            client_email: asString(result.client_email),
            drive_client_folder_id: asString(result.drive_client_folder_id),
            drive_transcript_file_id: asString(result.drive_transcript_file_id),
            drive_transcript_file_name: asString(
              result.drive_transcript_file_name,
            ),
            drive_generation_folder_id: asString(
              result.drive_generation_folder_id,
            ),
            drive_design_folder_id: asString(result.drive_design_folder_id),
            drive_png_file_id: asString(result.drive_png_file_id),
            design_version_label: asString(result.design_version_label),
            design_provider:
              normalizeDesignProvider(result.provider) ??
              normalizeDesignProvider(result.design_provider) ??
              "anthropic",
            provider:
              normalizeDesignProvider(result.provider) ??
              normalizeDesignProvider(result.design_provider) ??
              "anthropic",
            ai_backend:
              asString(result.ai_backend) ||
              (String(asString(result.model) || "")
                .toLowerCase()
                .startsWith("cursor-")
                ? "cursor"
                : String(asString(result.model) || "")
                      .toLowerCase()
                      .startsWith("claude")
                  ? "api"
                  : null),
            parent_concept_id: asString(result.parent_concept_id),
            rejection_feedback: asString(result.rejection_feedback),
            n8n_execution_id:
              asString(input.n8nExecutionId) ??
              asString(result.n8n_execution_id),
            n8n_resume_url: asString(result.n8n_resume_url),
            approval_status: "pending",
          },
        }
      : {}),
  } as Database["public"]["Tables"]["design_concepts"]["Row"]["design_spec"];
  const model = asString(result.model);
  const providerForRow =
    normalizeDesignProvider(result.provider) ??
    normalizeDesignProvider(result.design_provider);
  const contentHash =
    asString(result.content_hash) ??
    hashContent([conceptId, prototypeHtml ?? "", desktop ?? ""]);
  // Live DB status check may not include awaiting_approval yet — use ready
  // (UI treats ready as reviewable; approval_status lives in design_spec.phase1).
  const nextStatus = "ready";

  const updatePayload: Database["public"]["Tables"]["design_concepts"]["Update"] =
    {
      status: nextStatus,
      title,
      summary,
      prototype_html: prototypeHtml,
      desktop_preview_data_url: desktop,
      mobile_preview_data_url: mobile,
      render_mode: renderMode,
      live_ai: liveAi,
      model,
      ...(providerForRow ? { provider: providerForRow } : {}),
      design_spec: designSpec,
      content_hash: contentHash,
      error_message: null,
      decided_by: null,
      decided_at: null,
      decision_feedback: null,
      updated_at: new Date().toISOString(),
    };

  await supabase
    .from("design_concepts")
    .update(updatePayload)
    .eq("id", conceptId)
    .in("status", [
      "queued",
      "generating",
      "rendering",
      "failed",
      "ready",
      "awaiting_approval",
    ]);

  const meetingId = await resolveOptionalMeetingId(asString(result.meeting_id));
  if (meetingId) {
    const { data: meetingRow } = await supabase
      .from("meetings")
      .select("provider_meta")
      .eq("id", meetingId)
      .maybeSingle();
    const existingMeta =
      meetingRow &&
      typeof (meetingRow as { provider_meta?: unknown }).provider_meta ===
        "object" &&
      (meetingRow as { provider_meta: Record<string, unknown> }).provider_meta
        ? (meetingRow as { provider_meta: Record<string, unknown> }).provider_meta
        : {};
    await supabase
      .from("meetings")
      .update({
        auto_fetch_status: "succeeded",
        provider_meta: {
          ...existingMeta,
          notes_design_concept_id: conceptId,
          notes_file_id: result.notes_drive_file_id ?? null,
          notes_file_name: result.notes_file_name ?? null,
          notes_fetched_at: new Date().toISOString(),
          drive_transcript_file_id: asString(result.drive_transcript_file_id),
        },
      })
      .eq("id", meetingId);
  }

  // Close open revision chat turns with an assistant reply when a child version lands.
  try {
    const { data: conceptRow } = await supabase
      .from("design_concepts")
      .select("client_id, parent_concept_id")
      .eq("id", conceptId)
      .maybeSingle();
    const parentConceptId =
      asUuid(result.parent_concept_id) ||
      asUuid(conceptRow?.parent_concept_id) ||
      null;
    if (parentConceptId && conceptRow?.client_id) {
      const { data: existingAssistant } = await supabase
        .from("design_concept_messages")
        .select("id")
        .eq("revision_concept_id", conceptId)
        .eq("role", "assistant")
        .limit(1)
        .maybeSingle();
      if (!existingAssistant?.id) {
        await supabase.from("design_concept_messages").insert({
          concept_id: parentConceptId,
          client_id: conceptRow.client_id,
          role: "assistant",
          body: "Updated design based on your request. Please review and approve when ready.",
          revision_concept_id: conceptId,
          created_by: null,
        });
      }
    }
  } catch {
    // Chat table may not be migrated yet; design update must still succeed.
  }
}

const REVISABLE_STATUSES = new Set([
  "ready",
  "awaiting_approval",
  "approved",
]);

export type DesignConceptMessageRow =
  Database["public"]["Tables"]["design_concept_messages"]["Row"];

export type ReviseDesignConceptResult = {
  parentConcept: DesignConceptRow;
  revisionConcept: DesignConceptRow;
  message: DesignConceptMessageRow;
  messages: DesignConceptMessageRow[];
  triggered: boolean;
  wasApproved: boolean;
};

/**
 * Collect concept ids in the same provider revision lineage (ancestors + descendants).
 */
async function collectDesignConceptLineageIds(
  rootConceptId: string,
): Promise<string[]> {
  const supabase = getSupabaseServiceClient();
  const { data: root } = await supabase
    .from("design_concepts")
    .select("id, parent_concept_id, provider, meeting_id, design_spec")
    .eq("id", rootConceptId)
    .maybeSingle();
  if (!root) return [rootConceptId];

  let cursor: string | null = root.id;
  const ancestors: string[] = [];
  const seen = new Set<string>();
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    ancestors.push(cursor);
    const { data: row } = await supabase
      .from("design_concepts")
      .select("id, parent_concept_id")
      .eq("id", cursor)
      .maybeSingle();
    cursor = row?.parent_concept_id ?? null;
  }
  const lineageRoot = ancestors[ancestors.length - 1] ?? rootConceptId;

  const ids = new Set<string>([lineageRoot]);
  let frontier = [lineageRoot];
  while (frontier.length) {
    const { data: children } = await supabase
      .from("design_concepts")
      .select("id")
      .in("parent_concept_id", frontier);
    const next: string[] = [];
    for (const child of children ?? []) {
      if (!ids.has(child.id)) {
        ids.add(child.id);
        next.push(child.id);
      }
    }
    frontier = next;
  }
  return [...ids];
}

export async function listDesignConceptMessages(input: {
  conceptId: string;
  clientId: string;
}): Promise<DesignConceptMessageRow[]> {
  const supabase = getSupabaseServiceClient();
  const concept = await getDesignConcept(input.conceptId);
  if (concept.client_id !== input.clientId) {
    throw new AppError("FORBIDDEN", "Design concept client mismatch.");
  }

  const lineageIds = await collectDesignConceptLineageIds(input.conceptId);
  const { data, error } = await supabase
    .from("design_concept_messages")
    .select("*")
    .eq("client_id", input.clientId)
    .or(
      `concept_id.in.(${lineageIds.join(",")}),revision_concept_id.in.(${lineageIds.join(",")})`,
    )
    .order("created_at", { ascending: true })
    .limit(200);

  if (error) {
    throw new AppError("INTERNAL", "Failed to list design concept messages.", {
      cause: error,
    });
  }

  // Deduplicate by id while preserving order.
  const seen = new Set<string>();
  const rows: DesignConceptMessageRow[] = [];
  for (const row of (data ?? []) as DesignConceptMessageRow[]) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    rows.push(row);
  }
  return rows;
}

export async function reviseDesignConcept(input: {
  conceptId: string;
  clientId: string;
  actorUserId: string;
  message: string;
  expectedContentHash: string;
}): Promise<ReviseDesignConceptResult> {
  const supabase = getSupabaseServiceClient();
  const message = input.message.trim();
  if (!message) {
    throw new AppError("BAD_REQUEST", "Revision message is required.");
  }
  if (message.length > 5000) {
    throw new AppError("BAD_REQUEST", "Revision message is too long.");
  }

  const concept = await getDesignConcept(input.conceptId);
  if (concept.client_id !== input.clientId) {
    throw new AppError("FORBIDDEN", "Design concept client mismatch.");
  }
  if (!REVISABLE_STATUSES.has(concept.status)) {
    throw new AppError(
      "CONFLICT",
      `Design concept is ${concept.status}; only ready, awaiting_approval, or approved concepts can be revised.`,
    );
  }
  if (
    !concept.content_hash ||
    concept.content_hash !== input.expectedContentHash
  ) {
    throw new AppError(
      "CONFLICT",
      "Content hash mismatch — concept may have changed.",
    );
  }

  const wasApproved = concept.status === "approved";
  const currentProvider =
    normalizeDesignProvider(concept.provider) ??
    normalizeDesignProvider(
      (concept as { design_provider?: string }).design_provider,
    ) ??
    "anthropic";

  const existingSpec =
    concept.design_spec && typeof concept.design_spec === "object"
      ? (concept.design_spec as Record<string, unknown>)
      : {};
  const existingPhase1 =
    existingSpec.phase1 && typeof existingSpec.phase1 === "object"
      ? (existingSpec.phase1 as Record<string, unknown>)
      : {};

  const decidedAt = new Date().toISOString();
  // Live schema keeps approval/drive fields in design_spec.phase1 only
  // (columns like approval_status / drive_* may not exist yet).
  // Do not filter content_hash in PostgREST — hashes contain ":" and can
  // break eq filters. Hash was already verified in JS above.
  // Strip heavy WordPress package blobs from the supersede write to avoid
  // oversized JSON payloads on approved concepts.
  const lightPhase1: Record<string, unknown> = { ...existingPhase1 };
  delete lightPhase1.wordpress_package;
  delete lightPhase1.production_html;
  delete lightPhase1.production_css;
  delete lightPhase1.production_javascript;
  delete lightPhase1.wordpress_custom_html;

  const supersedeSpec = {
    ...existingSpec,
    phase1: {
      ...lightPhase1,
      approval_status: "rejected",
      superseded_by_revision: true,
      regenerate_requested: true,
      next_provider: null,
      previous_provider: currentProvider,
      wordpress_package: null,
      production_html: null,
      production_css: null,
      production_javascript: null,
      wordpress_custom_html: null,
    },
  };

  const { data: supersededRows, error: supersedeError } = await supabase
    .from("design_concepts")
    .update({
      status: "rejected",
      decision_feedback: wasApproved
        ? "Superseded by chat revision — re-approval required."
        : "Superseded by chat revision.",
      decided_by: input.actorUserId,
      decided_at: decidedAt,
      updated_at: decidedAt,
      design_spec: supersedeSpec,
    })
    .eq("id", input.conceptId)
    .in("status", ["ready", "awaiting_approval", "approved"])
    .select("*");

  if (supersedeError) {
    throw new AppError(
      "INTERNAL",
      `Failed to supersede design concept.${supersedeError.message ? ` ${supersedeError.message}` : ""}`,
      { cause: supersedeError },
    );
  }
  const superseded = Array.isArray(supersededRows)
    ? supersededRows[0] ?? null
    : supersededRows;
  if (!superseded) {
    throw new AppError(
      "CONFLICT",
      "Revision not applied (concept was already changed). Refresh and try again.",
    );
  }

  const driveTranscriptFileId =
    asString(existingPhase1.drive_transcript_file_id) ||
    asString(
      (concept as { drive_transcript_file_id?: string }).drive_transcript_file_id,
    ) ||
    asString((existingSpec as { transcriptFileId?: unknown }).transcriptFileId);
  const clientEmail =
    asString(existingPhase1.client_email) ||
    asString((concept as { client_email?: string }).client_email) ||
    asString((existingSpec as { clientEmail?: unknown }).clientEmail);
  const driveClientFolderId =
    asString(existingPhase1.drive_client_folder_id) ||
    asString(
      (concept as { drive_client_folder_id?: string }).drive_client_folder_id,
    );
  const driveGenerationFolderId =
    asString(existingPhase1.drive_generation_folder_id) ||
    asString(
      (concept as { drive_generation_folder_id?: string })
        .drive_generation_folder_id,
    );
  const driveTranscriptFileName =
    asString(existingPhase1.drive_transcript_file_name) ||
    asString(
      (concept as { drive_transcript_file_name?: string })
        .drive_transcript_file_name,
    ) ||
    asString((existingSpec as { transcriptFileName?: unknown }).transcriptFileName);

  let maxVersion = concept.version_number;
  if (concept.meeting_id) {
    const { data: maxRow } = await supabase
      .from("design_concepts")
      .select("version_number")
      .eq("meeting_id", concept.meeting_id)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    maxVersion = maxRow?.version_number ?? concept.version_number;
  } else if (driveTranscriptFileId) {
    const { data: maxRow } = await supabase
      .from("design_concepts")
      .select("version_number")
      .eq("client_id", input.clientId)
      .filter(
        "design_spec->phase1->>drive_transcript_file_id",
        "eq",
        driveTranscriptFileId,
      )
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    maxVersion = maxRow?.version_number ?? concept.version_number;
  } else {
    const { data: maxRow } = await supabase
      .from("design_concepts")
      .select("version_number")
      .eq("client_id", input.clientId)
      .eq("provider", currentProvider)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    maxVersion = maxRow?.version_number ?? concept.version_number;
  }

  const providerOrdinal =
    currentProvider === "openai" ? 2 : currentProvider === "gemini" ? 3 : 1;
  const versionNumber = maxVersion + providerOrdinal;

  const contentHash = hashContent([
    input.conceptId,
    String(versionNumber),
    currentProvider,
    message,
    String(Date.now()),
  ]);

  const designVersionLabel =
    asString(existingPhase1.design_version_label) ||
    asString(
      (concept as { design_version_label?: string }).design_version_label,
    ) ||
    asString((existingSpec as { designVersionLabel?: unknown }).designVersionLabel) ||
    `Design_V${String(versionNumber).padStart(2, "0")}_${currentProvider.slice(0, 3)}_${String(Date.now()).slice(-4)}`;

  // Live constraint often only allows source=google_meet.
  const insertSource =
    concept.source === "google_meet" ||
    concept.source === "google_meet_notes" ||
    concept.source === "client_drive_transcript"
      ? "google_meet"
      : "google_meet";

  const { data: revision, error: insertError } = await supabase
    .from("design_concepts")
    .insert({
      client_id: input.clientId,
      project_id: concept.project_id,
      meeting_id: concept.meeting_id,
      transcript_id: concept.transcript_id,
      version_number: versionNumber,
      parent_concept_id: input.conceptId,
      source: insertSource,
      status: "generating",
      title: concept.title,
      summary: "Revising design from chat feedback…",
      content_hash: contentHash,
      provider: currentProvider,
      model: concept.model,
      prompt_version:
        concept.prompt_version || "design-concept-drive-transcript-v1",
      live_ai: concept.live_ai,
      render_mode: "stub",
      design_spec: {
        ...existingSpec,
        source: "client_drive_transcript",
        phase1: {
          ...existingPhase1,
          client_email: clientEmail,
          drive_client_folder_id: driveClientFolderId,
          drive_transcript_file_id: driveTranscriptFileId,
          drive_transcript_file_name: driveTranscriptFileName,
          drive_generation_folder_id: driveGenerationFolderId,
          design_version_label: designVersionLabel,
          approval_status: "pending",
          design_provider: currentProvider,
          provider: currentProvider,
          parent_concept_id: input.conceptId,
          revision_of: input.conceptId,
          rejection_feedback: message,
          regenerate_requested: true,
          superseded_by_revision: false,
          wordpress_package: null,
          production_html: null,
          production_css: null,
          production_javascript: null,
          wordpress_custom_html: null,
          wordpress_upload: null,
          wordpress_page_url: null,
          wordpress_edit_url: null,
          n8n_resume_url: null,
        },
      },
    })
    .select("*")
    .single();

  if (insertError || !revision) {
    // Best-effort restore so the unique slot is not left empty forever.
    await supabase
      .from("design_concepts")
      .update({
        status: wasApproved ? "approved" : concept.status,
        decision_feedback: concept.decision_feedback,
        decided_by: concept.decided_by,
        decided_at: concept.decided_at,
        updated_at: new Date().toISOString(),
        design_spec: existingSpec,
      })
      .eq("id", input.conceptId);
    throw new AppError(
      "INTERNAL",
      `Failed to create revision concept.${insertError?.message ? ` ${insertError.message}` : ""}`,
      { cause: insertError },
    );
  }

  // Point superseded parent at the new child (keep payload light).
  await supabase
    .from("design_concepts")
    .update({
      design_spec: {
        ...supersedeSpec,
        phase1: {
          ...(supersedeSpec.phase1 as Record<string, unknown>),
          superseded_by: revision.id,
        },
      },
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.conceptId);

  const { data: userMessage, error: messageError } = await supabase
    .from("design_concept_messages")
    .insert({
      concept_id: input.conceptId,
      client_id: input.clientId,
      role: "user",
      body: message,
      created_by: input.actorUserId,
      revision_concept_id: revision.id,
    })
    .select("*")
    .single();

  if (messageError || !userMessage) {
    throw new AppError(
      "INTERNAL",
      `Failed to save revision chat message.${messageError?.message ? ` ${messageError.message}` : ""}`,
      { cause: messageError },
    );
  }

  await supabase.from("design_concept_messages").insert({
    concept_id: input.conceptId,
    client_id: input.clientId,
    role: "system",
    body: wasApproved
      ? "Revision started. This design moved back to pending approval."
      : "Revision started. The same AI agent is updating this design.",
    created_by: null,
    revision_concept_id: revision.id,
  });

  const prototypeHtml = asString(concept.prototype_html);
  const requirements =
    existingSpec.requirements && typeof existingSpec.requirements === "object"
      ? existingSpec.requirements
      : existingPhase1.requirements &&
          typeof existingPhase1.requirements === "object"
        ? existingPhase1.requirements
        : null;

  const surgical = prototypeHtml
    ? applySurgicalHtmlRevision(prototypeHtml, message)
    : { html: "", applied: false, summary: "No HTML to revise." };

  let triggered = false;
  let localApplied = false;
  let revisionRow = revision as DesignConceptRow;

  if (surgical.applied && surgical.html) {
    const readyAt = new Date().toISOString();
    const nextHash = hashContent([
      revision.id,
      surgical.html,
      message,
      readyAt,
    ]);
    const readyPhase1 = {
      ...existingPhase1,
      client_email: clientEmail,
      drive_client_folder_id: driveClientFolderId,
      drive_transcript_file_id: driveTranscriptFileId,
      drive_transcript_file_name: driveTranscriptFileName,
      drive_generation_folder_id: driveGenerationFolderId,
      design_version_label: designVersionLabel,
      approval_status: "pending",
      design_provider: currentProvider,
      provider: currentProvider,
      parent_concept_id: input.conceptId,
      revision_of: input.conceptId,
      rejection_feedback: message,
      regenerate_requested: false,
      superseded_by_revision: false,
      surgical_local: true,
      surgical_summary: surgical.summary,
      cursor_revision_pending: false,
    };
    const { data: readyRow } = await supabase
      .from("design_concepts")
      .update({
        status: "ready",
        summary: surgical.summary,
        prototype_html: surgical.html,
        desktop_preview_data_url: concept.desktop_preview_data_url,
        mobile_preview_data_url: concept.mobile_preview_data_url,
        render_mode: concept.render_mode || "live",
        live_ai: true,
        content_hash: nextHash,
        error_message: null,
        updated_at: readyAt,
        design_spec: {
          ...existingSpec,
          source: "client_drive_transcript",
          phase1: readyPhase1,
        },
      })
      .eq("id", revision.id)
      .select("*")
      .single();
    if (readyRow) {
      revisionRow = readyRow as DesignConceptRow;
      localApplied = true;
      triggered = true;
      await supabase.from("design_concept_messages").insert({
        concept_id: input.conceptId,
        client_id: input.clientId,
        role: "assistant",
        body: `${surgical.summary} Please review the updated preview.`,
        revision_concept_id: revision.id,
        created_by: null,
      });
    }
  }

  if (!localApplied) {
    // No n8n. Keep prior HTML visible and queue for Cursor/Grok design agent.
    const queuedAt = new Date().toISOString();
    const cursorPayload = {
      clientEmail,
      clientFolderId: driveClientFolderId,
      transcriptFileId: driveTranscriptFileId,
      transcriptFileName: driveTranscriptFileName,
      generationsFolderId: driveGenerationFolderId,
      meetingId: concept.meeting_id,
      projectId: concept.project_id,
      clientId: input.clientId,
      design_concept_id: revision.id,
      skipParallelFanout: true,
      revisionMode: "surgical",
      designProvider: currentProvider,
      previousProvider: currentProvider,
      previousConceptId: input.conceptId,
      parentConceptId: input.conceptId,
      rejectionFeedback: message,
      versionNumber,
      contentHash,
      designVersionLabel,
      aiBackend: "cursor",
      designMode: "cursor-agent",
      ...(prototypeHtml
        ? { previousPrototypeHtml: prototypeHtml, prototypeHtml }
        : {}),
      ...(requirements ? { requirements } : {}),
      ...(asString(concept.title) ? { title: asString(concept.title) } : {}),
      ...(asString(concept.model) ? { model: asString(concept.model) } : {}),
      appBaseUrl:
        process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
        process.env.APP_BASE_URL?.replace(/\/$/, "") ||
        null,
    };

    const { data: queuedRow } = await supabase
      .from("design_concepts")
      .update({
        status: "generating",
        summary: "Queued for Cursor design agent…",
        ...(prototypeHtml
          ? {
              prototype_html: prototypeHtml,
              desktop_preview_data_url: concept.desktop_preview_data_url,
              mobile_preview_data_url: concept.mobile_preview_data_url,
            }
          : {}),
        error_message: null,
        updated_at: queuedAt,
        design_spec: {
          ...existingSpec,
          source: "client_drive_transcript",
          phase1: {
            ...existingPhase1,
            client_email: clientEmail,
            drive_client_folder_id: driveClientFolderId,
            drive_transcript_file_id: driveTranscriptFileId,
            drive_transcript_file_name: driveTranscriptFileName,
            drive_generation_folder_id: driveGenerationFolderId,
            design_version_label: designVersionLabel,
            approval_status: "pending",
            design_provider: currentProvider,
            provider: currentProvider,
            parent_concept_id: input.conceptId,
            revision_of: input.conceptId,
            rejection_feedback: message,
            regenerate_requested: true,
            cursor_revision_pending: true,
            cursor_revision_queued_at: queuedAt,
            cursor_revision_payload: cursorPayload,
          },
        },
      })
      .eq("id", revision.id)
      .select("*")
      .single();
    if (queuedRow) {
      revisionRow = queuedRow as DesignConceptRow;
    }

    const agentWebhook = (
      process.env.AIWP_DESIGN_AGENT_WEBHOOK_URL ||
      process.env.CURSOR_DESIGN_WEBHOOK_URL ||
      ""
    ).trim();

    if (agentWebhook) {
      try {
        const packRes = await fetch(agentWebhook, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(cursorPayload),
        });
        triggered = packRes.ok;
        if (!triggered) {
          const errText = await packRes.text().catch(() => "");
          await supabase
            .from("design_concepts")
            .update({
              error_message: `Cursor design agent webhook failed (${packRes.status}): ${errText.slice(0, 300)}`,
              updated_at: new Date().toISOString(),
            })
            .eq("id", revision.id);
        }
      } catch (err) {
        await supabase
          .from("design_concepts")
          .update({
            error_message:
              err instanceof Error
                ? err.message.slice(0, 500)
                : "Cursor design agent webhook failed",
            updated_at: new Date().toISOString(),
          })
          .eq("id", revision.id);
        triggered = false;
      }
    } else {
      // Payload is stored on the concept for Grok Automations / Cursor agent pickup.
      triggered = true;
    }

    await supabase.from("design_concept_messages").insert({
      concept_id: input.conceptId,
      client_id: input.clientId,
      role: "system",
      body: triggered
        ? "Complex change queued for the Cursor design agent. Preview will update when it finishes."
        : "Could not reach the Cursor design agent. Feedback is saved on this concept.",
      revision_concept_id: revision.id,
      created_by: null,
    });
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actorUserId,
    client_id: input.clientId,
    action: "design_concept.revised",
    resource_type: "design_concepts",
    resource_id: revision.id,
    metadata: {
      parent_concept_id: input.conceptId,
      provider: currentProvider,
      was_approved: wasApproved,
      triggered,
      local_applied: localApplied,
      surgical_summary: surgical.summary,
      feedback: message.slice(0, 500),
    },
  });

  const messages = await listDesignConceptMessages({
    conceptId: revision.id,
    clientId: input.clientId,
  });

  return {
    parentConcept: hydrateDesignConceptRow(
      superseded as DesignConceptRow,
    ) as DesignConceptRow,
    revisionConcept: hydrateDesignConceptRow(revisionRow) as DesignConceptRow,
    message: userMessage as DesignConceptMessageRow,
    messages,
    triggered,
    wasApproved,
  };
}
