import "server-only";

import { createHash } from "node:crypto";
import { AppError } from "@/lib/errors";
import type { SessionUser } from "@/lib/auth/session";
import { assertDeletionAllowed } from "@/lib/backups/retention";
import {
  BACKUP_TYPES,
  type BackupManifest,
  type BackupType,
  type StorageTarget,
} from "@/lib/backups/types";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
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

async function writeBackupAudit(input: {
  actorUserId?: string | null;
  clientId?: string | null;
  action: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
}) {
  const supabase = getSupabaseServiceClient();
  await supabase.from("audit_logs").insert({
    actor_user_id: input.actorUserId ?? null,
    client_id: input.clientId ?? null,
    action: input.action,
    resource_type: "backups",
    resource_id: input.resourceId,
    metadata: input.metadata ?? {},
  });
}

function resolveStorageTarget(): {
  target: StorageTarget;
  independentStatus: "not_configured" | "configured";
} {
  const s3 =
    process.env.BACKUP_S3_ENDPOINT &&
    process.env.BACKUP_S3_BUCKET &&
    process.env.BACKUP_S3_ACCESS_KEY_ID &&
    process.env.BACKUP_S3_SECRET_ACCESS_KEY;
  if (s3) {
    return { target: "s3_independent", independentStatus: "configured" };
  }
  return { target: "drive_backups", independentStatus: "not_configured" };
}

function buildWebsiteJsonManifest(input: {
  websiteId: string;
  versionId: string | null;
  contentHash: string | null;
  payload: unknown;
}): { manifest: BackupManifest; checksum: string; sizeBytes: number } {
  const body = JSON.stringify({
    website_id: input.websiteId,
    website_version_id: input.versionId,
    content_hash: input.contentHash,
    snapshot: input.payload,
    captured_at: new Date().toISOString(),
  });
  const checksum = createHash("sha256").update(body).digest("hex");
  const sizeBytes = Buffer.byteLength(body, "utf8");
  const manifest: BackupManifest = {
    schemaVersion: "1.0.0",
    backupType: "website_json",
    items: [
      {
        path: `websites/${input.websiteId}/versions/${input.versionId ?? "current"}.json`,
        sizeBytes,
        checksumSha256: checksum,
        kind: "website_json",
      },
    ],
    generatedAt: new Date().toISOString(),
    notes: [
      "Google Drive version history alone is not a complete disaster recovery solution.",
      "Independent S3-compatible storage used when configured; otherwise Drive backups folder.",
    ],
  };
  return { manifest, checksum, sizeBytes };
}

export async function listBackups(filters?: {
  websiteId?: string;
  clientId?: string;
  limit?: number;
}) {
  const supabase = await requireUserSupabase();
  let q = supabase
    .from("backups")
    .select(
      "id, client_id, project_id, website_id, schedule_id, backup_type, scope, storage_target, status, size_bytes, checksum_sha256, verification_status, verified_at, independent_storage_status, storage_uri, created_at, completed_at, error",
    )
    .order("created_at", { ascending: false })
    .limit(filters?.limit ?? 100);
  if (filters?.websiteId) q = q.eq("website_id", filters.websiteId);
  if (filters?.clientId) q = q.eq("client_id", filters.clientId);
  const { data, error } = await q;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list backups.", { cause: error });
  }
  return { backups: data ?? [] };
}

export async function getBackup(backupId: string) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("backups")
    .select("*")
    .eq("id", backupId)
    .maybeSingle();
  if (error || !data) {
    throw new AppError("NOT_FOUND", "Backup not found.", { cause: error });
  }
  return { backup: data };
}

export async function listSchedules() {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("backup_schedules")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) {
    throw new AppError("INTERNAL", "Failed to list backup schedules.", {
      cause: error,
    });
  }
  const storage = resolveStorageTarget();
  return {
    schedules: data ?? [],
    storage,
    notice:
      storage.independentStatus === "not_configured"
        ? "Independent S3 backup storage is not_configured. Drive backups folder is used; Drive version history alone is not complete DR."
        : "Independent S3-compatible backup storage is configured.",
  };
}

export async function upsertSchedule(input: {
  id?: string;
  name: string;
  clientId?: string | null;
  projectId?: string | null;
  websiteId?: string | null;
  backupTypes: BackupType[];
  cronExpression: string;
  timezone?: string;
  enabled?: boolean;
  actor: SessionUser;
}) {
  if (input.actor.role !== "agency_admin") {
    throw new AppError("FORBIDDEN", "Agency admin role required for schedules.");
  }
  const supabase = await requireUserSupabase();
  const storage = resolveStorageTarget();
  const row = {
    name: input.name,
    client_id: input.clientId ?? null,
    project_id: input.projectId ?? null,
    website_id: input.websiteId ?? null,
    backup_types: input.backupTypes,
    cron_expression: input.cronExpression,
    timezone: input.timezone ?? "UTC",
    enabled: input.enabled ?? true,
    storage_target: storage.target,
    created_by: input.actor.id,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await supabase
      .from("backup_schedules")
      .update(row)
      .eq("id", input.id)
      .select("*")
      .single();
    if (error || !data) {
      throw new AppError("INTERNAL", "Failed to update schedule.", {
        cause: error,
      });
    }
    return { schedule: data };
  }

  const { data, error } = await supabase
    .from("backup_schedules")
    .insert(row)
    .select("*")
    .single();
  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to create schedule.", {
      cause: error,
    });
  }
  return { schedule: data };
}

/**
 * Create a website JSON (and related type) backup job coordinated by n8n.
 */
export async function startBackup(input: {
  websiteId: string;
  backupType: BackupType;
  actor: SessionUser;
  scheduleId?: string | null;
}) {
  if (!BACKUP_TYPES.includes(input.backupType)) {
    throw new AppError("BAD_REQUEST", "Invalid backup type.");
  }
  if (!isN8nConfigured()) {
    throw new AppError(
      "NOT_CONFIGURED",
      "n8n integration is not_configured. Backups must be coordinated by n8n.",
    );
  }

  const supabase = await requireUserSupabase();
  const { data: website, error } = await supabase
    .from("websites")
    .select("id, client_id, project_id, name, current_version_id")
    .eq("id", input.websiteId)
    .maybeSingle();
  if (error || !website) {
    throw new AppError("NOT_FOUND", "Website not found.", { cause: error });
  }
  const site = website as {
    id: string;
    client_id: string;
    project_id: string;
    name: string;
    current_version_id: string | null;
  };

  let versionPayload: unknown = null;
  let contentHash: string | null = null;
  if (site.current_version_id) {
    const { data: version } = await supabase
      .from("website_versions")
      .select("id, content_hash, website_json")
      .eq("id", site.current_version_id)
      .maybeSingle();
    if (version) {
      const v = version as {
        id: string;
        content_hash: string;
        website_json: unknown;
      };
      versionPayload = v.website_json;
      contentHash = v.content_hash;
    }
  }

  const { manifest, checksum, sizeBytes } = buildWebsiteJsonManifest({
    websiteId: site.id,
    versionId: site.current_version_id,
    contentHash,
    payload: versionPayload,
  });

  const storage = resolveStorageTarget();
  const path =
    input.backupType === "supabase_database"
      ? N8N_WEBHOOK_PATHS.databaseBackup
      : N8N_WEBHOOK_PATHS.scheduledWebsiteBackup;
  const eventType =
    input.backupType === "supabase_database"
      ? "backup.database"
      : "backup.website";

  const { data: backup, error: backupErr } = await supabase
    .from("backups")
    .insert({
      client_id: site.client_id,
      project_id: site.project_id,
      website_id: site.id,
      schedule_id: input.scheduleId ?? null,
      scope: `website:${site.id}:${input.backupType}`,
      storage_target: storage.target,
      backup_type: input.backupType,
      status: "queued",
      size_bytes: sizeBytes,
      checksum_sha256: checksum,
      manifest,
      independent_storage_status: storage.independentStatus,
      verification_status: "unverified",
      created_by: input.actor.id,
    })
    .select("*")
    .single();

  if (backupErr || !backup) {
    throw new AppError("INTERNAL", "Failed to create backup record.", {
      cause: backupErr,
    });
  }

  const backupId = (backup as { id: string }).id;
  const trigger = await triggerWorkflowAsync({
    eventType,
    clientId: site.client_id,
    projectId: site.project_id,
    workflowPath: path,
    idempotencyKey: `backup:${backupId}`,
    payload: {
      backup_id: backupId,
      website_id: site.id,
      website_version_id: site.current_version_id,
      backup_type: input.backupType,
      content_hash: contentHash,
      checksum_sha256: checksum,
      size_bytes: sizeBytes,
      manifest,
      storage_target: storage.target,
      independent_storage_status: storage.independentStatus,
      schedule_id: input.scheduleId ?? null,
    },
  });

  const runId =
    "workflowRunId" in trigger ? trigger.workflowRunId : undefined;
  if (runId) {
    await supabase
      .from("backups")
      .update({ workflow_run_id: runId, status: "running" })
      .eq("id", backupId);
  }

  await writeBackupAudit({
    actorUserId: input.actor.id,
    clientId: site.client_id,
    action: "backup.start",
    resourceId: backupId,
    metadata: { backup_type: input.backupType, website_id: site.id },
  });

  return {
    backup: { ...(backup as object), id: backupId, status: "running" },
    workflow: trigger,
    notice:
      storage.independentStatus === "not_configured"
        ? "Backup queued. Independent storage not_configured — using Drive backups path until S3 is live-verified."
        : "Backup queued to independent storage via n8n.",
  };
}

export async function startSupabaseDatabaseBackup(input: {
  actor: SessionUser;
}) {
  if (!isN8nConfigured()) {
    throw new AppError(
      "NOT_CONFIGURED",
      "n8n integration is not_configured. Database backups must run via n8n using plan-supported mechanisms.",
    );
  }
  const supabase = await requireUserSupabase();
  const storage = resolveStorageTarget();
  const capturedAt = new Date().toISOString();
  const stub = JSON.stringify({
    kind: "supabase_database",
    mechanism: "plan_supported_export",
    captured_at: capturedAt,
    note: "Uses backup mechanisms supported by the selected Supabase plan; not claimed verified until restore succeeds.",
  });
  const checksum = createHash("sha256").update(stub).digest("hex");
  const sizeBytes = Buffer.byteLength(stub, "utf8");
  const manifest: BackupManifest = {
    schemaVersion: "1.0.0",
    backupType: "supabase_database",
    items: [
      {
        path: `supabase/logical/${capturedAt}.dump`,
        sizeBytes,
        checksumSha256: checksum,
        kind: "supabase_database",
      },
    ],
    generatedAt: capturedAt,
  };

  const { data: backup, error } = await supabase
    .from("backups")
    .insert({
      client_id: null,
      scope: "platform:supabase_database",
      storage_target: storage.target,
      backup_type: "supabase_database",
      status: "queued",
      size_bytes: sizeBytes,
      checksum_sha256: checksum,
      manifest,
      independent_storage_status: storage.independentStatus,
      verification_status: "unverified",
      created_by: input.actor.id,
    })
    .select("*")
    .single();
  if (error || !backup) {
    throw new AppError("INTERNAL", "Failed to create database backup.", {
      cause: error,
    });
  }

  const backupId = (backup as { id: string }).id;
  const trigger = await triggerWorkflowAsync({
    eventType: "backup.database",
    clientId: null,
    workflowPath: N8N_WEBHOOK_PATHS.databaseBackup,
    idempotencyKey: `backup:db:${backupId}`,
    payload: {
      backup_id: backupId,
      backup_type: "supabase_database",
      checksum_sha256: checksum,
      size_bytes: sizeBytes,
      manifest,
      storage_target: storage.target,
    },
  });

  return { backup, workflow: trigger };
}

export async function verifyBackupIntegrity(input: {
  backupId: string;
  actor: SessionUser;
}) {
  if (!isN8nConfigured()) {
    throw new AppError(
      "NOT_CONFIGURED",
      "n8n integration is not_configured for integrity verification.",
    );
  }
  const supabase = await requireUserSupabase();
  const { data: backup, error } = await supabase
    .from("backups")
    .select("*")
    .eq("id", input.backupId)
    .maybeSingle();
  if (error || !backup) {
    throw new AppError("NOT_FOUND", "Backup not found.", { cause: error });
  }
  const row = backup as {
    id: string;
    client_id: string | null;
    project_id: string | null;
    checksum_sha256: string | null;
    manifest: unknown;
    status: string;
  };

  await supabase
    .from("backups")
    .update({ verification_status: "pending", status: "verifying" })
    .eq("id", row.id);

  const trigger = await triggerWorkflowAsync({
    eventType: "backup.integrity",
    clientId: row.client_id,
    projectId: row.project_id,
    workflowPath: N8N_WEBHOOK_PATHS.backupIntegrityVerification,
    idempotencyKey: `backup:verify:${row.id}:${Date.now()}`,
    payload: {
      backup_id: row.id,
      checksum_sha256: row.checksum_sha256,
      manifest: row.manifest,
    },
  });

  await writeBackupAudit({
    actorUserId: input.actor.id,
    clientId: row.client_id,
    action: "backup.verify",
    resourceId: row.id,
  });

  return { backupId: row.id, workflow: trigger };
}

export async function requestRecovery(input: {
  backupId: string;
  environment: "disposable" | "staging" | "production";
  notes?: string | null;
  actor: SessionUser;
}) {
  if (input.environment === "production" && input.actor.role !== "agency_admin") {
    throw new AppError(
      "FORBIDDEN",
      "Production recovery requires agency_admin.",
    );
  }
  if (!isN8nConfigured()) {
    throw new AppError(
      "NOT_CONFIGURED",
      "n8n integration is not_configured for recovery.",
    );
  }

  const supabase = await requireUserSupabase();
  const { data: backup, error } = await supabase
    .from("backups")
    .select("*")
    .eq("id", input.backupId)
    .maybeSingle();
  if (error || !backup) {
    throw new AppError("NOT_FOUND", "Backup not found.", { cause: error });
  }
  const b = backup as {
    id: string;
    client_id: string | null;
    project_id: string | null;
    website_id: string | null;
    status: string;
    checksum_sha256: string | null;
  };
  if (b.status !== "succeeded") {
    throw new AppError(
      "BAD_REQUEST",
      "Only succeeded backups can be recovered.",
    );
  }
  if (!b.client_id && input.environment !== "disposable") {
    throw new AppError(
      "BAD_REQUEST",
      "Platform-level backups restore only to disposable environments until scoped.",
    );
  }

  const { data: request, error: reqErr } = await supabase
    .from("backup_recovery_requests")
    .insert({
      client_id: b.client_id,
      project_id: b.project_id,
      website_id: b.website_id,
      backup_id: b.id,
      environment: input.environment,
      status: "requested",
      requested_by: input.actor.id,
      notes: input.notes ?? null,
      restore_verified: false,
      result: {
        notice:
          "Recovery is not claimed verified until an actual restore test succeeds.",
      },
      idempotency_key: `recovery:${b.id}:${input.environment}:${Date.now()}`,
    })
    .select("*")
    .single();

  if (reqErr || !request) {
    throw new AppError("INTERNAL", "Failed to create recovery request.", {
      cause: reqErr,
    });
  }

  const recoveryId = (request as { id: string }).id;
  await supabase
    .from("backup_recovery_requests")
    .update({ status: "running", started_at: new Date().toISOString() })
    .eq("id", recoveryId);

  const trigger = await triggerWorkflowAsync({
    eventType: "backup.recovery",
    clientId: b.client_id,
    projectId: b.project_id,
    workflowPath: N8N_WEBHOOK_PATHS.backupRecovery,
    idempotencyKey: `recovery:${recoveryId}`,
    payload: {
      recovery_request_id: recoveryId,
      backup_id: b.id,
      environment: input.environment,
      checksum_sha256: b.checksum_sha256,
      website_id: b.website_id,
      note: "Disposable environment preferred for first restore drill. Do not claim verified until restore succeeds.",
    },
  });

  await writeBackupAudit({
    actorUserId: input.actor.id,
    clientId: b.client_id,
    action: "backup.recovery_request",
    resourceId: recoveryId,
    metadata: {
      backup_id: b.id,
      environment: input.environment,
    },
  });

  return {
    recovery: request,
    workflow: trigger,
    notice:
      "Recovery queued. restore_verified stays false until an actual restore test succeeds.",
  };
}

export async function listRecoveryRequests(limit = 50) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("backup_recovery_requests")
    .select(
      "id, client_id, project_id, website_id, backup_id, environment, status, restore_verified, notes, result, error, created_at, started_at, finished_at",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    throw new AppError("INTERNAL", "Failed to list recovery history.", {
      cause: error,
    });
  }
  return { recoveries: data ?? [] };
}

/** Hard gate: refuse backup deletion unless retention policy is approved. */
export async function attemptDeleteBackup(input: {
  backupId: string;
  actor: SessionUser;
}) {
  const supabase = await requireUserSupabase();
  const { data: backup } = await supabase
    .from("backups")
    .select("id, retention_policy_id")
    .eq("id", input.backupId)
    .maybeSingle();
  if (!backup) {
    throw new AppError("NOT_FOUND", "Backup not found.");
  }
  const retentionId = (backup as { retention_policy_id: string | null })
    .retention_policy_id;
  let policy = null;
  if (retentionId) {
    const { data } = await supabase
      .from("backup_retention_policies")
      .select("id, approved, daily_keep, monthly_keep")
      .eq("id", retentionId)
      .maybeSingle();
    policy = data;
  }
  const gate = assertDeletionAllowed(
    policy as {
      id: string;
      approved: boolean;
      daily_keep: number;
      monthly_keep: number;
    } | null,
  );
  if (!gate.ok) {
    throw new AppError("FORBIDDEN", gate.reason);
  }
  throw new AppError(
    "FORBIDDEN",
    "Automatic deletion path is reserved; even with an approved policy, use the retention job after stakeholder sign-off.",
  );
}

export async function applyBackupWorkflowCallback(input: {
  clientId: string | null;
  projectId?: string | null;
  eventType: string;
  status: string;
  result?: Record<string, unknown> | null;
  error?: unknown;
}) {
  const supabase = getSupabaseServiceClient();
  const result = input.result ?? {};
  const backupId = typeof result.backup_id === "string" ? result.backup_id : null;
  if (!backupId) return;

  const { data: backupRow } = await supabase
    .from("backups")
    .select("id, client_id, project_id")
    .eq("id", backupId)
    .maybeSingle();
  if (!backupRow) return;

  const owned = backupRow as {
    id: string;
    client_id: string | null;
    project_id: string | null;
  };
  // Re-validate ownership — never trust callback IDs alone for tenancy.
  if (
    input.clientId &&
    owned.client_id &&
    input.clientId !== owned.client_id
  ) {
    return;
  }
  if (
    input.projectId &&
    owned.project_id &&
    input.projectId !== owned.project_id
  ) {
    return;
  }

  if (input.eventType === "backup.integrity") {
    const passed = input.status === "succeeded";
    let integrityQ = supabase
      .from("backups")
      .update({
        verification_status: passed ? "passed" : "failed",
        verified_at: new Date().toISOString(),
        status: passed ? "succeeded" : "failed",
        integrity: {
          verified: passed,
          at: new Date().toISOString(),
          details: result.verification ?? {},
        },
        error: passed ? null : { message: "Integrity verification failed" },
      })
      .eq("id", backupId);
    if (owned.client_id) integrityQ = integrityQ.eq("client_id", owned.client_id);
    await integrityQ;
    return;
  }

  if (input.eventType === "backup.recovery") {
    const recoveryId =
      typeof result.recovery_request_id === "string"
        ? result.recovery_request_id
        : null;
    if (!recoveryId) return;
    const { data: recoveryRow } = await supabase
      .from("backup_recovery_requests")
      .select("id, client_id, backup_id")
      .eq("id", recoveryId)
      .maybeSingle();
    if (!recoveryRow) return;
    const rec = recoveryRow as {
      id: string;
      client_id: string | null;
      backup_id: string;
    };
    if (rec.backup_id !== backupId) return;
    if (
      input.clientId &&
      rec.client_id &&
      input.clientId !== rec.client_id
    ) {
      return;
    }
    const succeeded = input.status === "succeeded";
    // Never accept restore_verified from untrusted callback alone.
    // Explicit agency confirmation must set this via a separate verified drill path.
    await supabase
      .from("backup_recovery_requests")
      .update({
        status: succeeded ? "succeeded" : "failed",
        restore_verified: false,
        finished_at: new Date().toISOString(),
        result: {
          backup_id: backupId,
          environment: result.environment ?? null,
          notice:
            "Callback received; restore_verified remains false until an agency-confirmed disposable restore succeeds.",
        },
        error: succeeded
          ? null
          : { message: "Recovery workflow failed" },
      })
      .eq("id", recoveryId);
    return;
  }

  const succeeded = input.status === "succeeded";
  let q = supabase
    .from("backups")
    .update({
      status: succeeded ? "succeeded" : "failed",
      completed_at: new Date().toISOString(),
      storage_uri:
        typeof result.storage_uri === "string" ? result.storage_uri : null,
      independent_storage_status:
        typeof result.independent_storage_status === "string"
          ? result.independent_storage_status
          : undefined,
      size_bytes:
        typeof result.size_bytes === "number" ? result.size_bytes : undefined,
      error: succeeded ? null : { message: "Backup workflow failed" },
    })
    .eq("id", backupId);
  if (owned.client_id) q = q.eq("client_id", owned.client_id);
  await q;
}

export async function getBackupsDashboardBundle() {
  const [backups, schedules, recoveries] = await Promise.all([
    listBackups({ limit: 50 }),
    listSchedules(),
    listRecoveryRequests(30),
  ]);
  return {
    ...backups,
    ...schedules,
    ...recoveries,
    retentionNotice:
      "Proposed retention 30 daily / 12 monthly. Automatic deletion is disabled until a retention policy is explicitly approved.",
  };
}
