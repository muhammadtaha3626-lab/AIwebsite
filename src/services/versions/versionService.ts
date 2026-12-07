import "server-only";

import { AppError } from "@/lib/errors";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import type { SessionUser } from "@/lib/auth/session";
import { compareWebsiteJson } from "@/lib/versions/compare";
import {
  buildAssetManifest,
  buildContentSnapshot,
  buildDependencyManifest,
  computeIntegrityChecksum,
  hashWebsiteJson,
  verifyIntegrityChecksum,
} from "@/lib/versions/integrity";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import type { SupabaseClient } from "@supabase/supabase-js";

export type WebsiteVersionRow = {
  id: string;
  client_id: string;
  website_id: string;
  project_id: string;
  version_number: number;
  parent_version_id: string | null;
  source_version_id: string | null;
  restored_from_version_id: string | null;
  origin: "ai_generate" | "elementor_sync" | "restore" | "import" | "manual";
  provider: string | null;
  model: string | null;
  prompt_ref: string | null;
  transcript_refs: string[];
  requirement_version_id: string | null;
  website_json: unknown;
  elementor_data: unknown;
  design_tokens: unknown;
  styling_settings: unknown;
  asset_refs: unknown;
  content_snapshot: unknown;
  asset_manifest: unknown;
  dependency_manifest: unknown;
  content_hash: string;
  integrity_checksum: string;
  preview_screenshot_refs: unknown;
  object_storage_snapshot_key: string | null;
  snapshot_drive_file_id: string | null;
  snapshot_storage_path: string | null;
  idempotency_key: string | null;
  created_by: string | null;
  created_at: string;
  immutable: boolean;
};

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

async function allocateVersionNumber(
  supabase: SupabaseClient,
  websiteId: string,
): Promise<number> {
  const { data, error } = await supabase.rpc(
    "allocate_website_version_number",
    { p_website_id: websiteId },
  );
  if (error || typeof data !== "number") {
    throw new AppError("INTERNAL", "Failed to allocate version number.", {
      cause: error,
    });
  }
  return data;
}

/**
 * Create an immutable website version snapshot.
 * Never overwrites existing versions. Idempotent on (website_id, idempotency_key).
 */
export async function createImmutableWebsiteVersion(input: {
  clientId: string;
  projectId: string;
  websiteId: string;
  websiteJson: unknown;
  origin: WebsiteVersionRow["origin"];
  provider?: string | null;
  model?: string | null;
  promptRef?: string | null;
  transcriptRefs?: string[];
  requirementVersionId?: string | null;
  parentVersionId?: string | null;
  sourceVersionId?: string | null;
  restoredFromVersionId?: string | null;
  elementorData?: unknown;
  designTokens?: unknown;
  stylingSettings?: unknown;
  previewScreenshotRefs?: unknown;
  generationJobId?: string | null;
  idempotencyKey?: string | null;
  createdBy?: string | null;
  /** Use service role for n8n callbacks */
  useServiceRole?: boolean;
  triggerSnapshotWorkflow?: boolean;
}) {
  if (input.origin === "restore" && input.provider) {
    // Restoration must not invent an AI provider as the generation source.
    // Provider on restored rows reflects original snapshot metadata optionally
    // via dependency_manifest, not as a new AI generation.
  }

  const supabase = input.useServiceRole
    ? getSupabaseServiceClient()
    : await requireUserSupabase();

  if (input.idempotencyKey) {
    const { data: existing } = await supabase
      .from("website_versions")
      .select("*")
      .eq("website_id", input.websiteId)
      .eq("idempotency_key", input.idempotencyKey)
      .maybeSingle();
    if (existing) {
      return {
        version: existing as WebsiteVersionRow,
        duplicate: true as const,
      };
    }
  }

  // Ownership check
  const { data: website, error: websiteError } = await supabase
    .from("websites")
    .select("id, client_id, project_id")
    .eq("id", input.websiteId)
    .maybeSingle();
  if (websiteError || !website) {
    throw new AppError("NOT_FOUND", "Website not found.");
  }
  const site = website as {
    id: string;
    client_id: string;
    project_id: string;
  };
  if (site.client_id !== input.clientId || site.project_id !== input.projectId) {
    throw new AppError(
      "FORBIDDEN",
      "Website does not belong to the given client/project.",
    );
  }

  const contentSnapshot = buildContentSnapshot(input.websiteJson);
  const assetManifest = buildAssetManifest(input.websiteJson);
  const dependencyManifest = buildDependencyManifest({
    provider: input.origin === "restore" ? null : input.provider,
    model: input.origin === "restore" ? null : input.model,
    schemaVersion:
      input.websiteJson &&
      typeof input.websiteJson === "object" &&
      "schemaVersion" in (input.websiteJson as object)
        ? String((input.websiteJson as { schemaVersion?: string }).schemaVersion)
        : "1.0.0",
  });
  const designTokens =
    input.designTokens ??
    (input.websiteJson &&
    typeof input.websiteJson === "object" &&
    "designTokens" in (input.websiteJson as object)
      ? (input.websiteJson as { designTokens: unknown }).designTokens
      : {});

  const contentHash = hashWebsiteJson(input.websiteJson);
  const integrityChecksum = computeIntegrityChecksum({
    websiteId: input.websiteId,
    projectId: input.projectId,
    clientId: input.clientId,
    websiteJson: input.websiteJson,
    elementorData: input.elementorData ?? null,
    designTokens,
    contentSnapshot,
    assetManifest,
    dependencyManifest,
  });

  const versionNumber = await allocateVersionNumber(supabase, input.websiteId);

  const { data: version, error } = await supabase
    .from("website_versions")
    .insert({
      client_id: input.clientId,
      project_id: input.projectId,
      website_id: input.websiteId,
      version_number: versionNumber,
      parent_version_id: input.parentVersionId ?? null,
      source_version_id: input.sourceVersionId ?? null,
      restored_from_version_id: input.restoredFromVersionId ?? null,
      origin: input.origin,
      provider: input.origin === "restore" ? null : (input.provider ?? null),
      model: input.origin === "restore" ? null : (input.model ?? null),
      prompt_ref: input.promptRef ?? null,
      transcript_refs: input.transcriptRefs ?? [],
      requirement_version_id: input.requirementVersionId ?? null,
      website_json: input.websiteJson,
      elementor_data: input.elementorData ?? null,
      design_tokens: designTokens,
      styling_settings: input.stylingSettings ?? {},
      asset_refs: assetManifest,
      content_snapshot: contentSnapshot,
      asset_manifest: assetManifest,
      dependency_manifest: dependencyManifest,
      content_hash: contentHash,
      integrity_checksum: integrityChecksum,
      preview_screenshot_refs: input.previewScreenshotRefs ?? [],
      idempotency_key: input.idempotencyKey ?? null,
      generation_job_id: input.generationJobId ?? null,
      created_by: input.createdBy ?? null,
      immutable: true,
      snapshot_storage_path: `website_versions/${input.websiteId}/v${versionNumber}-${contentHash.slice(0, 12)}.json`,
    })
    .select("*")
    .single();

  if (error || !version) {
    // Unique violation on idempotency → return existing
    if (input.idempotencyKey && error?.code === "23505") {
      const { data: again } = await supabase
        .from("website_versions")
        .select("*")
        .eq("website_id", input.websiteId)
        .eq("idempotency_key", input.idempotencyKey)
        .maybeSingle();
      if (again) {
        return { version: again as WebsiteVersionRow, duplicate: true as const };
      }
    }
    throw new AppError("INTERNAL", "Failed to create immutable version.", {
      cause: error,
    });
  }

  const row = version as WebsiteVersionRow;

  await supabase
    .from("websites")
    .update({
      current_version_id: row.id,
      active_version_id: row.id,
    })
    .eq("id", input.websiteId)
    .eq("client_id", input.clientId);

  await supabase.from("version_assets").insert({
    client_id: input.clientId,
    website_version_id: row.id,
    asset_kind: "snapshot_manifest",
    storage_key: row.snapshot_storage_path,
    content_hash: integrityChecksum,
    metadata: {
      contentHash,
      integrityChecksum,
      versionNumber: row.version_number,
    },
  });

  if (input.triggerSnapshotWorkflow !== false && isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "website.snapshot",
      clientId: input.clientId,
      projectId: input.projectId,
      idempotencyKey: `website-snapshot:${row.id}`,
      workflowPath: N8N_WEBHOOK_PATHS.websiteSnapshot,
      payload: {
        version_id: row.id,
        website_id: input.websiteId,
        version_number: row.version_number,
        content_hash: contentHash,
        integrity_checksum: integrityChecksum,
        snapshot_storage_path: row.snapshot_storage_path,
        folder_key: "website_versions",
        // Drive upload of immutable JSON — never rewrite prior files
      },
    }).catch(() => undefined);
  }

  return { version: row, duplicate: false as const };
}

export async function listWebsiteVersions(input: {
  websiteId?: string;
  projectId?: string;
}) {
  const supabase = await requireUserSupabase();
  let query = supabase
    .from("website_versions")
    .select(
      "id, client_id, website_id, project_id, version_number, parent_version_id, source_version_id, restored_from_version_id, origin, provider, model, prompt_ref, requirement_version_id, content_hash, integrity_checksum, preview_screenshot_refs, created_at, created_by, immutable",
    )
    .order("version_number", { ascending: false });

  if (input.websiteId) query = query.eq("website_id", input.websiteId);
  if (input.projectId) query = query.eq("project_id", input.projectId);

  const { data, error } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list versions.", { cause: error });
  }
  return (data ?? []) as WebsiteVersionRow[];
}

export async function getWebsiteVersion(versionId: string) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("website_versions")
    .select("*")
    .eq("id", versionId)
    .maybeSingle();
  if (error || !data) {
    throw new AppError("NOT_FOUND", "Version not found.", { cause: error });
  }
  return data as WebsiteVersionRow;
}

export async function getVersionHistoryBundle(input: {
  websiteId: string;
}) {
  const supabase = await requireUserSupabase();
  const { data: website, error } = await supabase
    .from("websites")
    .select(
      "id, client_id, project_id, name, status, current_version_id, active_version_id, published_version_id",
    )
    .eq("id", input.websiteId)
    .maybeSingle();
  if (error || !website) {
    throw new AppError("NOT_FOUND", "Website not found.");
  }

  const versions = await listWebsiteVersions({ websiteId: input.websiteId });
  const versionIds = versions.map((v) => v.id);

  const [{ data: approvals }, { data: qa }, { data: feedback }] =
    await Promise.all([
      versionIds.length
        ? supabase
            .from("approvals")
            .select(
              "id, website_version_id, content_hash, scope, status, created_at, approver_user_id",
            )
            .in("website_version_id", versionIds)
        : Promise.resolve({ data: [] }),
      versionIds.length
        ? supabase
            .from("qa_reports")
            .select("id, website_version_id, status, checks, created_at")
            .in("website_version_id", versionIds)
        : Promise.resolve({ data: [] }),
      versionIds.length
        ? supabase
            .from("feedback")
            .select("id, website_version_id, body, rating, created_at")
            .in("website_version_id", versionIds)
        : Promise.resolve({ data: [] }),
    ]);

  return {
    website,
    versions,
    approvals: approvals ?? [],
    qaReports: qa ?? [],
    feedback: feedback ?? [],
    currentVersionId:
      (website as { current_version_id?: string | null }).current_version_id ??
      (website as { active_version_id?: string | null }).active_version_id ??
      null,
    publishedVersionId:
      (website as { published_version_id?: string | null })
        .published_version_id ?? null,
  };
}

export async function compareVersions(input: {
  leftVersionId: string;
  rightVersionId: string;
}) {
  const left = await getWebsiteVersion(input.leftVersionId);
  const right = await getWebsiteVersion(input.rightVersionId);
  if (left.website_id !== right.website_id) {
    throw new AppError(
      "BAD_REQUEST",
      "Versions must belong to the same website.",
    );
  }
  return compareWebsiteJson({
    leftVersionId: left.id,
    rightVersionId: right.id,
    leftJson: left.website_json,
    rightJson: right.website_json,
    leftHash: left.content_hash,
    rightHash: right.content_hash,
    leftIntegrity: left.integrity_checksum,
    rightIntegrity: right.integrity_checksum,
    leftProvider: left.provider,
    rightProvider: right.provider,
  });
}

/**
 * Restoration workflow:
 * 1 permission 2 ownership 3 retrieve snapshot 4 validate checksum/deps
 * 5 create restore job 6 restore to staging via n8n 7 new immutable version
 * 8 QA 9 fresh approval request
 * Never AI-regenerates. Never deletes newer versions.
 */
export async function startVersionRestore(input: {
  versionId: string;
  actor: SessionUser;
}) {
  const source = await getWebsiteVersion(input.versionId);
  const supabase = await requireUserSupabase();

  // Ownership
  const { data: website } = await supabase
    .from("websites")
    .select("id, client_id, project_id, wp_base_url, current_version_id, active_version_id")
    .eq("id", source.website_id)
    .eq("client_id", source.client_id)
    .maybeSingle();
  if (!website) {
    throw new AppError("FORBIDDEN", "Website ownership check failed.");
  }

  const integrity = verifyIntegrityChecksum(
    {
      websiteId: source.website_id,
      projectId: source.project_id,
      clientId: source.client_id,
      websiteJson: source.website_json,
      elementorData: source.elementor_data,
      designTokens: source.design_tokens,
      contentSnapshot: source.content_snapshot,
      assetManifest: source.asset_manifest,
      dependencyManifest: source.dependency_manifest,
    },
    source.integrity_checksum,
  );

  if (!integrity.ok) {
    throw new AppError(
      "CONFLICT",
      "Snapshot integrity checksum mismatch — restore blocked.",
      { details: integrity },
    );
  }

  if (!isN8nConfigured()) {
    throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
  }

  const idempotencyKey = `restore:${source.id}:${Date.now()}`;

  // Create NEW immutable version from saved data (not AI)
  const created = await createImmutableWebsiteVersion({
    clientId: source.client_id,
    projectId: source.project_id,
    websiteId: source.website_id,
    websiteJson: source.website_json,
    origin: "restore",
    parentVersionId:
      (website as { current_version_id?: string | null }).current_version_id ??
      (website as { active_version_id?: string | null }).active_version_id ??
      source.id,
    sourceVersionId: source.id,
    restoredFromVersionId: source.id,
    elementorData: source.elementor_data,
    designTokens: source.design_tokens,
    stylingSettings: source.styling_settings,
    previewScreenshotRefs: source.preview_screenshot_refs,
    requirementVersionId: source.requirement_version_id,
    transcriptRefs: source.transcript_refs,
    promptRef: `restore-from:${source.id}`,
    idempotencyKey: `version:${idempotencyKey}`,
    createdBy: input.actor.id,
    triggerSnapshotWorkflow: true,
  });

  const newVersion = created.version;

  // Integrity check workflow
  await triggerWorkflowAsync({
    eventType: "website.version_integrity",
    clientId: source.client_id,
    projectId: source.project_id,
    idempotencyKey: `integrity:${newVersion.id}`,
    workflowPath: N8N_WEBHOOK_PATHS.versionIntegrityCheck,
    payload: {
      source_version_id: source.id,
      result_version_id: newVersion.id,
      content_hash: newVersion.content_hash,
      integrity_checksum: newVersion.integrity_checksum,
      verified: true,
    },
  }).catch(() => undefined);

  const { data: qa, error: qaError } = await supabase
    .from("qa_reports")
    .insert({
      client_id: source.client_id,
      website_version_id: newVersion.id,
      status: "pending",
      checks: {
        integrity: "passed",
        restoredFrom: source.id,
        note: "Fresh QA required after restore — not inherited from source.",
      },
    })
    .select("*")
    .single();

  if (qaError || !qa) {
    throw new AppError("INTERNAL", "Failed to create QA report for restore.", {
      cause: qaError,
    });
  }

  // Fresh approval request record (pending human action — approvals table uses approved/revoked/invalidated;
  // we store a related revision/feedback note + audit; create placeholder via feedback for review queue)
  await supabase.from("feedback").insert({
    client_id: source.client_id,
    website_version_id: newVersion.id,
    author_user_id: input.actor.id,
    body: `Restore of v${source.version_number} created v${newVersion.version_number}. Fresh approval required before publish.`,
    rating: null,
  });

  const { data: job, error: jobError } = await supabase
    .from("version_restore_jobs")
    .insert({
      client_id: source.client_id,
      project_id: source.project_id,
      website_id: source.website_id,
      source_version_id: source.id,
      result_version_id: newVersion.id,
      status: "qa_pending",
      idempotency_key: idempotencyKey,
      integrity: { verified: true, checksum: source.integrity_checksum },
      qa_report_id: (qa as { id: string }).id,
      created_by: input.actor.id,
    })
    .select("*")
    .single();

  if (jobError || !job) {
    throw new AppError("INTERNAL", "Failed to create restore job.", {
      cause: jobError,
    });
  }

  await triggerWorkflowAsync({
    eventType: "website.version_restore",
    clientId: source.client_id,
    projectId: source.project_id,
    idempotencyKey: `restore-wf:${(job as { id: string }).id}`,
    workflowPath: N8N_WEBHOOK_PATHS.versionRestoration,
    payload: {
      restore_job_id: (job as { id: string }).id,
      source_version_id: source.id,
      result_version_id: newVersion.id,
      website_id: source.website_id,
      website_json: source.website_json,
      elementor_data: source.elementor_data,
      forbid_ai_regeneration: true,
      staging_only: true,
      qa_report_id: (qa as { id: string }).id,
    },
  });

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: source.client_id,
    action: "website.version.restored",
    resource_type: "website_versions",
    resource_id: newVersion.id,
    metadata: {
      restoredFrom: source.id,
      sourceVersionNumber: source.version_number,
      newVersionNumber: newVersion.version_number,
      aiRegeneration: false,
    },
  });

  // Mark QA running → leave pending for human/automated runner
  return {
    job,
    sourceVersion: {
      id: source.id,
      versionNumber: source.version_number,
    },
    newVersion: {
      id: newVersion.id,
      versionNumber: newVersion.version_number,
      contentHash: newVersion.content_hash,
      integrityChecksum: newVersion.integrity_checksum,
      origin: "restore",
    },
    qaReportId: (qa as { id: string }).id,
    notice:
      "Restored as a new immutable version from saved snapshot (not AI). Fresh QA and approval required. Newer versions were not deleted.",
  };
}

export async function applyVersionWorkflowCallback(input: {
  clientId: string;
  projectId?: string | null;
  eventType: string;
  status: "succeeded" | "failed" | "running";
  result?: Record<string, unknown>;
  error?: { message: string; code?: string } | null;
}) {
  const supabase = getSupabaseServiceClient();

  if (input.eventType === "website.snapshot") {
    const versionId = input.result?.version_id as string | undefined;
    if (!versionId) return;
    if (input.status === "succeeded") {
      await supabase
        .from("website_versions")
        .update({
          snapshot_drive_file_id:
            (input.result?.drive_file_id as string | undefined) ?? null,
          object_storage_snapshot_key:
            (input.result?.object_storage_key as string | undefined) ?? null,
        })
        .eq("id", versionId)
        .eq("client_id", input.clientId);
    }
    return;
  }

  if (input.eventType === "website.version_restore") {
    const jobId = input.result?.restore_job_id as string | undefined;
    if (!jobId) return;
    if (input.status === "failed") {
      await supabase
        .from("version_restore_jobs")
        .update({
          status: "failed",
          error: input.error ?? { message: "restore failed" },
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);
      return;
    }
    if (input.status === "succeeded") {
      await supabase
        .from("version_restore_jobs")
        .update({
          status: "awaiting_approval",
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);

      const qaId = input.result?.qa_report_id as string | undefined;
      if (qaId) {
        await supabase
          .from("qa_reports")
          .update({
            status: "passed",
            checks: {
              ...(typeof input.result?.qa_checks === "object"
                ? input.result.qa_checks
                : {}),
              stagingRestore: "recorded",
              aiRegeneration: false,
            },
          })
          .eq("id", qaId);
      }
    }
  }
}
