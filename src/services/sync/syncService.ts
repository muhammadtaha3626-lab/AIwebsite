import "server-only";

import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";
import type { SessionUser } from "@/lib/auth/session";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import { mapElementorExportToPatches } from "@/lib/sync/elementorMap";
import {
  checkOptimisticConcurrency,
  detectSimultaneousConflicts,
} from "@/lib/sync/occ";
import {
  applyComponentPatches,
  changedFieldSummaries,
} from "@/lib/sync/patch";
import type {
  ChangeSource,
  ComponentPatch,
  EditorIdentity,
} from "@/lib/sync/types";
import { hashWebsiteJson } from "@/lib/versions/integrity";
import type { WebsiteDocument } from "@/lib/website-schema/schema";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import { createImmutableWebsiteVersion } from "@/services/versions/versionService";

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

function asDocument(json: unknown): WebsiteDocument {
  return json as WebsiteDocument;
}

async function loadLatestVersion(websiteId: string, useServiceRole = false) {
  const supabase = useServiceRole
    ? getSupabaseServiceClient()
    : await requireUserSupabase();
  const { data: website, error: wErr } = await supabase
    .from("websites")
    .select("id, client_id, project_id, current_version_id, active_version_id")
    .eq("id", websiteId)
    .maybeSingle();
  if (wErr || !website) {
    throw new AppError("NOT_FOUND", "Website not found.", { cause: wErr });
  }

  const versionId =
    (website as { current_version_id?: string | null }).current_version_id ??
    (website as { active_version_id?: string | null }).active_version_id;

  let version = null as Record<string, unknown> | null;
  if (versionId) {
    const { data } = await supabase
      .from("website_versions")
      .select("*")
      .eq("id", versionId)
      .maybeSingle();
    version = data as Record<string, unknown> | null;
  }
  if (!version) {
    const { data } = await supabase
      .from("website_versions")
      .select("*")
      .eq("website_id", websiteId)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    version = data as Record<string, unknown> | null;
  }
  if (!version) {
    throw new AppError("NOT_FOUND", "No website version to sync against.");
  }

  return {
    website: website as {
      id: string;
      client_id: string;
      project_id: string;
      current_version_id: string | null;
      active_version_id: string | null;
    },
    version,
    supabase,
  };
}

async function recordSyncEvent(input: {
  clientId: string;
  projectId: string;
  websiteId: string;
  changeSource: ChangeSource;
  baseVersionId: string | null;
  currentVersionId: string | null;
  resultVersionId?: string | null;
  componentIds: string[];
  changedFields: unknown;
  contentHash: string | null;
  editorIdentity: EditorIdentity;
  elementorExport?: unknown;
  patches?: ComponentPatch[];
  status: string;
  idempotencyKey?: string | null;
  suppressToken?: string | null;
  createdBy?: string | null;
  notes?: string | null;
  useServiceRole?: boolean;
}) {
  const supabase = input.useServiceRole
    ? getSupabaseServiceClient()
    : await requireUserSupabase();

  if (input.idempotencyKey) {
    const { data: existing } = await supabase
      .from("website_sync_events")
      .select("*")
      .eq("website_id", input.websiteId)
      .eq("idempotency_key", input.idempotencyKey)
      .maybeSingle();
    if (existing) {
      return { event: existing, duplicate: true as const };
    }
  }

  const { data, error } = await supabase
    .from("website_sync_events")
    .insert({
      client_id: input.clientId,
      project_id: input.projectId,
      website_id: input.websiteId,
      change_source: input.changeSource,
      base_version_id: input.baseVersionId,
      current_version_id: input.currentVersionId,
      result_version_id: input.resultVersionId ?? null,
      component_ids: input.componentIds,
      changed_fields: input.changedFields,
      content_hash: input.contentHash,
      editor_identity: input.editorIdentity,
      elementor_export: input.elementorExport ?? null,
      patches: input.patches ?? [],
      status: input.status,
      idempotency_key: input.idempotencyKey ?? null,
      suppress_token: input.suppressToken ?? null,
      created_by: input.createdBy ?? null,
      notes: input.notes ?? null,
    })
    .select("*")
    .single();

  if (error?.code === "23505" && input.idempotencyKey) {
    const { data: again } = await supabase
      .from("website_sync_events")
      .select("*")
      .eq("website_id", input.websiteId)
      .eq("idempotency_key", input.idempotencyKey)
      .maybeSingle();
    if (again) return { event: again, duplicate: true as const };
  }

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to record sync event.", {
      cause: error,
    });
  }
  return { event: data, duplicate: false as const };
}

export async function isSyncSuppressed(input: {
  websiteId: string;
  token?: string | null;
  useServiceRole?: boolean;
}): Promise<boolean> {
  if (!input.token) return false;
  const supabase = input.useServiceRole
    ? getSupabaseServiceClient()
    : await requireUserSupabase();
  const { data } = await supabase
    .from("website_sync_suppressions")
    .select("id, expires_at")
    .eq("website_id", input.websiteId)
    .eq("token", input.token)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return Boolean(data);
}

export async function createSyncSuppression(input: {
  websiteId: string;
  clientId: string;
  applyJobId?: string | null;
  ttlSeconds?: number;
  useServiceRole?: boolean;
}) {
  const token = randomUUID();
  const expires = new Date(
    Date.now() + (input.ttlSeconds ?? 120) * 1000,
  ).toISOString();
  const supabase = input.useServiceRole
    ? getSupabaseServiceClient()
    : await requireUserSupabase();
  await supabase.from("website_sync_suppressions").insert({
    website_id: input.websiteId,
    client_id: input.clientId,
    token,
    apply_job_id: input.applyJobId ?? null,
    expires_at: expires,
  });
  return { token, expiresAt: expires };
}

/**
 * Ingest a supported Elementor save event.
 * Maps supported changes → website JSON patches; saves important edits as new versions.
 */
export async function ingestElementorSave(input: {
  siteKey: string;
  projectId: string;
  websiteId?: string | null;
  baseVersionId: string;
  contentHash?: string | null;
  components?: Array<{ id: string; type: string; data?: unknown }>;
  elementorData: unknown;
  platformIdMap?: Record<string, string>;
  editorIdentity?: EditorIdentity;
  idempotencyKey: string;
  suppressToken?: string | null;
}) {
  const supabase = getSupabaseServiceClient();
  let site = null as {
    id: string;
    client_id: string;
    project_id: string;
    wp_site_key: string | null;
  } | null;

  if (input.websiteId) {
    const { data } = await supabase
      .from("websites")
      .select("*")
      .eq("id", input.websiteId)
      .eq("project_id", input.projectId)
      .maybeSingle();
    site = data as typeof site;
  }
  if (!site) {
    const { data } = await supabase
      .from("websites")
      .select("*")
      .eq("wp_site_key", input.siteKey)
      .eq("project_id", input.projectId)
      .maybeSingle();
    site = data as typeof site;
  }
  if (!site) {
    throw new AppError("NOT_FOUND", "Website not found for Elementor save.");
  }
  if (site.project_id !== input.projectId) {
    throw new AppError("FORBIDDEN", "Project ownership mismatch.");
  }
  if (site.wp_site_key && site.wp_site_key !== input.siteKey) {
    throw new AppError("FORBIDDEN", "Site key mismatch.");
  }

  if (
    await isSyncSuppressed({
      websiteId: site.id,
      token: input.suppressToken,
      useServiceRole: true,
    })
  ) {
    return recordSyncEvent({
      clientId: site.client_id,
      projectId: site.project_id,
      websiteId: site.id,
      changeSource: "elementor",
      baseVersionId: input.baseVersionId,
      currentVersionId: null,
      componentIds: [],
      changedFields: [],
      contentHash: input.contentHash ?? null,
      editorIdentity: input.editorIdentity ?? { source: "elementor" },
      elementorExport: input.elementorData,
      status: "loop_suppressed",
      idempotencyKey: input.idempotencyKey,
      suppressToken: input.suppressToken,
      notes: "Webhook feedback loop suppressed.",
      useServiceRole: true,
    });
  }

  const { version: current } = await loadLatestVersion(site.id, true);
  const baseId = input.baseVersionId;
  let baseDoc: WebsiteDocument;
  if (baseId === (current.id as string)) {
    baseDoc = asDocument(current.website_json);
  } else {
    const { data: baseRow } = await supabase
      .from("website_versions")
      .select("website_json")
      .eq("id", baseId)
      .eq("website_id", site.id)
      .maybeSingle();
    if (!baseRow) {
      throw new AppError("BAD_REQUEST", "baseVersionId not found for website.");
    }
    baseDoc = asDocument((baseRow as { website_json: unknown }).website_json);
  }

  const currentDoc = asDocument(current.website_json);
  const mapped = mapElementorExportToPatches({
    websiteJson: currentDoc,
    elementorData: input.elementorData,
    platformIdMap: input.platformIdMap,
  });

  if (mapped.blockedDestructive) {
    const recorded = await recordSyncEvent({
      clientId: site.client_id,
      projectId: site.project_id,
      websiteId: site.id,
      changeSource: "elementor",
      baseVersionId: baseId,
      currentVersionId: current.id as string,
      componentIds: mapped.supportedComponentIds,
      changedFields: mapped.blockReasons,
      contentHash: input.contentHash ?? null,
      editorIdentity: input.editorIdentity ?? { source: "elementor" },
      elementorExport: input.elementorData,
      patches: mapped.patches,
      status: "blocked_unsupported",
      idempotencyKey: input.idempotencyKey,
      notes: mapped.blockReasons.join("; "),
      useServiceRole: true,
    });
    return {
      ...recorded,
      blocked: true,
      reasons: mapped.blockReasons,
    };
  }

  if (mapped.patches.length === 0) {
    return recordSyncEvent({
      clientId: site.client_id,
      projectId: site.project_id,
      websiteId: site.id,
      changeSource: "elementor",
      baseVersionId: baseId,
      currentVersionId: current.id as string,
      componentIds: mapped.supportedComponentIds,
      changedFields: [],
      contentHash: (current.content_hash as string) ?? null,
      editorIdentity: input.editorIdentity ?? { source: "elementor" },
      elementorExport: input.elementorData,
      status: "accepted",
      idempotencyKey: input.idempotencyKey,
      notes: "No supported component changes detected.",
      useServiceRole: true,
    });
  }

  const occ = checkOptimisticConcurrency({
    baseVersionId: baseId,
    currentVersionId: current.id as string,
    currentHash: current.content_hash as string,
    baseDocument: baseDoc,
    currentDocument: currentDoc,
    proposedPatches: mapped.patches,
  });

  if (occ.stale && occ.blocked) {
    const recorded = await recordSyncEvent({
      clientId: site.client_id,
      projectId: site.project_id,
      websiteId: site.id,
      changeSource: "elementor",
      baseVersionId: baseId,
      currentVersionId: current.id as string,
      componentIds: mapped.supportedComponentIds,
      changedFields: occ.conflictingFields,
      contentHash: current.content_hash as string,
      editorIdentity: input.editorIdentity ?? { source: "elementor" },
      elementorExport: input.elementorData,
      patches: mapped.patches,
      status: "conflict",
      idempotencyKey: input.idempotencyKey,
      useServiceRole: true,
    });
    await supabase.from("website_sync_conflicts").insert({
      client_id: site.client_id,
      project_id: site.project_id,
      website_id: site.id,
      sync_event_id: (recorded.event as { id: string }).id,
      base_version_id: baseId,
      current_version_id: current.id as string,
      proposed_patches: mapped.patches,
      conflicting_fields: occ.conflictingFields,
      status: "open",
    });
    return { ...recorded, conflict: true, conflictingFields: occ.conflictingFields };
  }

  const patchesToApply =
    occ.stale && !occ.blocked ? occ.safePatches : mapped.patches;
  const { document, applied, blocked } = applyComponentPatches(
    currentDoc,
    patchesToApply,
  );
  if (blocked.length && applied.length === 0) {
    return recordSyncEvent({
      clientId: site.client_id,
      projectId: site.project_id,
      websiteId: site.id,
      changeSource: "elementor",
      baseVersionId: baseId,
      currentVersionId: current.id as string,
      componentIds: mapped.supportedComponentIds,
      changedFields: blocked,
      contentHash: current.content_hash as string,
      editorIdentity: input.editorIdentity ?? { source: "elementor" },
      elementorExport: input.elementorData,
      patches: mapped.patches,
      status: "blocked_unsupported",
      idempotencyKey: input.idempotencyKey,
      notes: blocked.join("; "),
      useServiceRole: true,
    });
  }

  // Mark elementor source on touched components
  for (const p of applied) {
    const cmp = document.components.find((c) => c.id === p.componentId);
    if (cmp) {
      cmp.meta = { ...(cmp.meta ?? {}), source: "elementor" };
    }
  }

  const created = await createImmutableWebsiteVersion({
    clientId: site.client_id,
    projectId: site.project_id,
    websiteId: site.id,
    websiteJson: document,
    origin: "elementor_sync",
    provider: null,
    model: null,
    parentVersionId: current.id as string,
    sourceVersionId: current.id as string,
    elementorData: input.elementorData,
    designTokens: document.designTokens,
    idempotencyKey: `elementor-save:${input.idempotencyKey}`,
    createdBy: null,
    useServiceRole: true,
    triggerSnapshotWorkflow: true,
  });

  const contentHash = hashWebsiteJson(document);
  const recorded = await recordSyncEvent({
    clientId: site.client_id,
    projectId: site.project_id,
    websiteId: site.id,
    changeSource: "elementor",
    baseVersionId: baseId,
    currentVersionId: current.id as string,
    resultVersionId: (created.version as { id: string }).id,
    componentIds: applied.map((p) => p.componentId),
    changedFields: changedFieldSummaries(applied),
    contentHash,
    editorIdentity: input.editorIdentity ?? { source: "elementor" },
    elementorExport: input.elementorData,
    patches: applied,
    status: created.duplicate ? "duplicate" : "merged",
    idempotencyKey: input.idempotencyKey,
    useServiceRole: true,
  });

  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "website.elementor_change",
      clientId: site.client_id,
      projectId: site.project_id,
      workflowPath: N8N_WEBHOOK_PATHS.elementorChangeCapture,
      idempotencyKey: `n8n-el-capture:${input.idempotencyKey}`,
      payload: {
        website_id: site.id,
        sync_event_id: (recorded.event as { id: string }).id,
        result_version_id: (created.version as { id: string }).id,
        component_ids: applied.map((p) => p.componentId),
        content_hash: contentHash,
      },
    }).catch(() => undefined);
  }

  return {
    ...recorded,
    version: created.version,
    applied,
    notice:
      "Supported Elementor changes synced. Universal bidirectional Elementor compatibility is not claimed.",
  };
}

/**
 * Apply AI revision with OCC. Prefer component patches over full replace.
 */
export async function applyAiWebsiteRevision(input: {
  projectId: string;
  websiteId: string;
  baseVersionId: string;
  patches?: ComponentPatch[];
  proposedDocument?: WebsiteDocument | null;
  provider?: string | null;
  model?: string | null;
  actor: SessionUser;
  idempotencyKey?: string;
}) {
  const { website, version: current, supabase } = await loadLatestVersion(
    input.websiteId,
  );
  if (website.project_id !== input.projectId) {
    throw new AppError("FORBIDDEN", "Project/website mismatch.");
  }

  const { data: baseRow } = await supabase
    .from("website_versions")
    .select("*")
    .eq("id", input.baseVersionId)
    .eq("website_id", input.websiteId)
    .maybeSingle();
  if (!baseRow) {
    throw new AppError("BAD_REQUEST", "baseVersionId not found.");
  }

  const baseDoc = asDocument((baseRow as { website_json: unknown }).website_json);
  const currentDoc = asDocument(current.website_json);

  let proposedPatches = input.patches ?? [];
  if ((!proposedPatches.length) && input.proposedDocument) {
    const { diffComponentFields } = await import("@/lib/sync/patch");
    proposedPatches = diffComponentFields(baseDoc, input.proposedDocument);
  }
  if (!proposedPatches.length) {
    throw new AppError("BAD_REQUEST", "No component patches provided.");
  }

  const occ = checkOptimisticConcurrency({
    baseVersionId: input.baseVersionId,
    currentVersionId: current.id as string,
    currentHash: current.content_hash as string,
    baseDocument: baseDoc,
    currentDocument: currentDoc,
    proposedPatches,
  });

  if (occ.stale && occ.blocked) {
    const recorded = await recordSyncEvent({
      clientId: website.client_id,
      projectId: website.project_id,
      websiteId: website.id,
      changeSource: "ai",
      baseVersionId: input.baseVersionId,
      currentVersionId: current.id as string,
      componentIds: proposedPatches.map((p) => p.componentId),
      changedFields: occ.conflictingFields,
      contentHash: current.content_hash as string,
      editorIdentity: {
        source: "ai",
        userId: input.actor.id,
        provider: input.provider,
        model: input.model,
      },
      patches: proposedPatches,
      status: "conflict",
      idempotencyKey: input.idempotencyKey ?? null,
      createdBy: input.actor.id,
    });
    const { data: conflict } = await supabase
      .from("website_sync_conflicts")
      .insert({
        client_id: website.client_id,
        project_id: website.project_id,
        website_id: website.id,
        sync_event_id: (recorded.event as { id: string }).id,
        base_version_id: input.baseVersionId,
        current_version_id: current.id as string,
        proposed_patches: proposedPatches,
        conflicting_fields: occ.conflictingFields,
        status: "open",
      })
      .select("*")
      .single();

    if (isN8nConfigured()) {
      await triggerWorkflowAsync({
        eventType: "website.conflict_detection",
        clientId: website.client_id,
        projectId: website.project_id,
        workflowPath: N8N_WEBHOOK_PATHS.websiteConflictDetection,
        idempotencyKey: `conflict:${(recorded.event as { id: string }).id}`,
        payload: {
          website_id: website.id,
          conflict_id: (conflict as { id: string } | null)?.id,
          conflicting_fields: occ.conflictingFields,
        },
      }).catch(() => undefined);
    }

    throw new AppError(
      "CONFLICT",
      "AI revision conflicts with latest website state. Resolve in conflict UI.",
      {
        details: {
          conflictId: (conflict as { id: string } | null)?.id,
          conflictingFields: occ.conflictingFields,
          safePatches: occ.safePatches,
        },
      },
    );
  }

  const patchesToApply =
    occ.stale && !occ.blocked ? occ.safePatches : proposedPatches;
  const { document, applied, blocked } = applyComponentPatches(
    currentDoc,
    patchesToApply,
  );
  if (blocked.length && applied.length === 0) {
    throw new AppError(
      "BAD_REQUEST",
      `AI revision blocked: ${blocked.join("; ")}`,
    );
  }

  for (const p of applied) {
    const cmp = document.components.find((c) => c.id === p.componentId);
    if (cmp) {
      cmp.meta = {
        ...(cmp.meta ?? {}),
        source: "ai",
        locked: cmp.meta?.locked,
      };
    }
  }

  const idem =
    input.idempotencyKey ??
    `ai-revision:${input.websiteId}:${input.baseVersionId}:${hashWebsiteJson(document)}`;

  const created = await createImmutableWebsiteVersion({
    clientId: website.client_id,
    projectId: website.project_id,
    websiteId: website.id,
    websiteJson: document,
    origin: "ai_generate",
    provider: input.provider ?? null,
    model: input.model ?? null,
    parentVersionId: current.id as string,
    sourceVersionId: input.baseVersionId,
    designTokens: document.designTokens,
    elementorData: current.elementor_data,
    idempotencyKey: idem,
    createdBy: input.actor.id,
    triggerSnapshotWorkflow: true,
  });

  // Preserve prior Elementor data for unsupported structures when patches only
  const contentHash = hashWebsiteJson(document);
  const recorded = await recordSyncEvent({
    clientId: website.client_id,
    projectId: website.project_id,
    websiteId: website.id,
    changeSource: "ai",
    baseVersionId: input.baseVersionId,
    currentVersionId: current.id as string,
    resultVersionId: (created.version as { id: string }).id,
    componentIds: applied.map((p) => p.componentId),
    changedFields: changedFieldSummaries(applied),
    contentHash,
    editorIdentity: {
      source: "ai",
      userId: input.actor.id,
      provider: input.provider,
      model: input.model,
    },
    patches: applied,
    status: created.duplicate ? "duplicate" : "merged",
    idempotencyKey: input.idempotencyKey ?? idem,
    createdBy: input.actor.id,
  });

  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "website.ai_revision",
      clientId: website.client_id,
      projectId: website.project_id,
      workflowPath: N8N_WEBHOOK_PATHS.aiWebsiteRevision,
      idempotencyKey: `n8n-ai-rev:${idem}`,
      payload: {
        website_id: website.id,
        result_version_id: (created.version as { id: string }).id,
        provider: input.provider,
        model: input.model,
        component_ids: applied.map((p) => p.componentId),
        content_hash: contentHash,
      },
    }).catch(() => undefined);

    await triggerWorkflowAsync({
      eventType: "website.sync_orchestrate",
      clientId: website.client_id,
      projectId: website.project_id,
      workflowPath: N8N_WEBHOOK_PATHS.websiteSyncOrchestrator,
      idempotencyKey: `n8n-sync-orch:${idem}`,
      payload: {
        website_id: website.id,
        result_version_id: (created.version as { id: string }).id,
        direction: "ai_to_elementor",
        suppress_loop: true,
      },
    }).catch(() => undefined);
  }

  // Register suppress token so WP apply does not echo back
  const suppression = await createSyncSuppression({
    websiteId: website.id,
    clientId: website.client_id,
    ttlSeconds: 180,
  });

  return {
    version: created.version,
    event: recorded.event,
    applied,
    suppressToken: suppression.token,
    staleMerged: occ.stale && !occ.blocked,
  };
}

export async function listSyncConflicts(input: {
  websiteId?: string;
  status?: string;
}) {
  const supabase = await requireUserSupabase();
  let query = supabase
    .from("website_sync_conflicts")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (input.websiteId) query = query.eq("website_id", input.websiteId);
  if (input.status) query = query.eq("status", input.status);
  else query = query.eq("status", "open");
  const { data, error } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list sync conflicts.", {
      cause: error,
    });
  }
  return data ?? [];
}

export async function getSyncConflict(conflictId: string) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("website_sync_conflicts")
    .select("*")
    .eq("id", conflictId)
    .maybeSingle();
  if (error || !data) {
    throw new AppError("NOT_FOUND", "Conflict not found.", { cause: error });
  }
  return data;
}

export async function resolveSyncConflict(input: {
  conflictId: string;
  resolution:
    | "keep_manual"
    | "accept_ai"
    | "reject"
    | "mixed";
  /** Per-field choices when resolution=mixed: "manual" | "ai" */
  fieldResolutions?: Array<{
    componentId: string;
    fieldPath: string;
    choice: "manual" | "ai";
  }>;
  actor: SessionUser;
}) {
  const supabase = await requireUserSupabase();
  const conflict = (await getSyncConflict(input.conflictId)) as {
    id: string;
    client_id: string;
    project_id: string;
    website_id: string;
    base_version_id: string;
    current_version_id: string;
    proposed_patches: ComponentPatch[];
    conflicting_fields: unknown;
    status: string;
  };

  if (conflict.status !== "open") {
    throw new AppError("BAD_REQUEST", "Conflict is already resolved.");
  }

  if (input.resolution === "reject") {
    await supabase
      .from("website_sync_conflicts")
      .update({
        status: "rejected",
        resolved_by: input.actor.id,
        resolved_at: new Date().toISOString(),
        resolutions: [{ action: "reject" }],
      })
      .eq("id", conflict.id);
    return { status: "rejected" as const, version: null };
  }

  if (input.resolution === "keep_manual") {
    await supabase
      .from("website_sync_conflicts")
      .update({
        status: "resolved_keep_manual",
        resolved_by: input.actor.id,
        resolved_at: new Date().toISOString(),
        resolutions: [{ action: "keep_manual" }],
        result_version_id: conflict.current_version_id,
      })
      .eq("id", conflict.id);
    return {
      status: "resolved_keep_manual" as const,
      versionId: conflict.current_version_id,
    };
  }

  const { data: current } = await supabase
    .from("website_versions")
    .select("*")
    .eq("id", conflict.current_version_id)
    .single();
  if (!current) {
    throw new AppError("NOT_FOUND", "Current version missing.");
  }

  let patches = (conflict.proposed_patches ?? []) as ComponentPatch[];

  if (input.resolution === "mixed") {
    const choices = new Map(
      (input.fieldResolutions ?? []).map((f) => [
        `${f.componentId}::${f.fieldPath}`,
        f.choice,
      ]),
    );
    patches = patches.filter((p) => {
      const key = `${p.componentId}::${p.fieldPath || p.operation}`;
      const choice = choices.get(key);
      // Default keep manual for unresolved conflict keys
      if (choice === "manual") return false;
      if (choice === "ai") return true;
      // Non-conflicting patches from original proposal: keep
      const wasConflict = (
        conflict.conflicting_fields as Array<{
          componentId: string;
          fieldPath: string;
        }>
      )?.some(
        (c) =>
          c.componentId === p.componentId &&
          c.fieldPath === (p.fieldPath || p.operation),
      );
      return !wasConflict;
    });
  }

  const currentDoc = asDocument(
    (current as { website_json: unknown }).website_json,
  );
  const { document, applied, blocked } = applyComponentPatches(
    currentDoc,
    patches,
  );
  if (blocked.length && applied.length === 0) {
    throw new AppError(
      "BAD_REQUEST",
      `Resolution blocked: ${blocked.join("; ")}`,
    );
  }

  const created = await createImmutableWebsiteVersion({
    clientId: conflict.client_id,
    projectId: conflict.project_id,
    websiteId: conflict.website_id,
    websiteJson: document,
    origin: "manual",
    parentVersionId: conflict.current_version_id,
    sourceVersionId: conflict.base_version_id,
    designTokens: document.designTokens,
    elementorData: (current as { elementor_data: unknown }).elementor_data,
    idempotencyKey: `conflict-resolve:${conflict.id}:${input.resolution}`,
    createdBy: input.actor.id,
    triggerSnapshotWorkflow: true,
  });

  const status =
    input.resolution === "accept_ai"
      ? "resolved_accept_ai"
      : "resolved_mixed";

  await supabase
    .from("website_sync_conflicts")
    .update({
      status,
      resolved_by: input.actor.id,
      resolved_at: new Date().toISOString(),
      resolutions: input.fieldResolutions ?? [{ action: input.resolution }],
      result_version_id: (created.version as { id: string }).id,
    })
    .eq("id", conflict.id);

  await recordSyncEvent({
    clientId: conflict.client_id,
    projectId: conflict.project_id,
    websiteId: conflict.website_id,
    changeSource: "conflict_resolution",
    baseVersionId: conflict.base_version_id,
    currentVersionId: conflict.current_version_id,
    resultVersionId: (created.version as { id: string }).id,
    componentIds: applied.map((p) => p.componentId),
    changedFields: changedFieldSummaries(applied),
    contentHash: hashWebsiteJson(document),
    editorIdentity: {
      source: "conflict_resolution",
      userId: input.actor.id,
    },
    patches: applied,
    status: "merged",
    idempotencyKey: `conflict-event:${conflict.id}`,
    createdBy: input.actor.id,
  });

  return {
    status,
    version: created.version,
    applied,
  };
}

export { detectSimultaneousConflicts };
