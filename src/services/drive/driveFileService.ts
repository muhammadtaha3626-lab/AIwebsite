import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { AppError } from "@/lib/errors";
import {
  driveManageIdempotencyKey,
  driveUploadIdempotencyKey,
  type DriveFolderKey,
} from "@/lib/drive/constants";
import {
  getN8nConfig,
  isN8nConfigured,
  N8N_WEBHOOK_PATHS,
} from "@/lib/n8n/config";
import {
  CORRELATION_HEADER,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  signPayload,
} from "@/lib/n8n/signing";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import { getClient } from "@/services/clients/clientService";
import { getDriveFolderMap } from "./driveFolderService";
import type { SessionUser } from "@/lib/auth/session";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";

export type ClientFileRow = {
  id: string;
  client_id: string;
  project_id: string | null;
  uploaded_by: string | null;
  purpose: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  drive_file_id: string | null;
  storage_path: string | null;
  scan_status: string;
  folder_key: string | null;
  project_folder_id: string | null;
  version_ref: string | null;
  drive_web_view_link: string | null;
  upload_status: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

export async function listClientFiles(input: {
  clientId: string;
  q?: string;
  folderKey?: DriveFolderKey;
  projectId?: string;
  page: number;
  pageSize: number;
}) {
  const supabase = await requireUserSupabase();
  await getClient(input.clientId);

  const from = (input.page - 1) * input.pageSize;
  const to = from + input.pageSize - 1;

  let query = supabase
    .from("client_files")
    .select("*", { count: "exact" })
    .eq("client_id", input.clientId)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (input.folderKey) {
    query = query.eq("folder_key", input.folderKey);
  }
  if (input.projectId) {
    query = query.eq("project_id", input.projectId);
  }
  if (input.q) {
    const safe = input.q.replace(/[%_,]/g, " ").trim();
    if (safe) {
      query = query.ilike("file_name", `%${safe}%`);
    }
  }

  const { data, error, count } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list files.", { cause: error });
  }

  return {
    items: (data ?? []) as ClientFileRow[],
    total: count ?? 0,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function getClientFile(clientFileId: string) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("client_files")
    .select("*")
    .eq("id", clientFileId)
    .maybeSingle();

  if (error) {
    throw new AppError("INTERNAL", "Failed to load file.", { cause: error });
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "File not found.");
  }
  return data as ClientFileRow;
}

type StreamUploadInput = {
  clientId: string;
  uploadedBy: string | null;
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
  folderKey: DriveFolderKey;
  projectId?: string | null;
  purpose: string;
  versionRef?: string | null;
  body: ReadableStream<Uint8Array> | null;
  contentType: string | null;
  contentLength: string | null;
  /** When true, use service role (provider/callback paths with no user session). */
  asSystem?: boolean;
};

async function resolveDriveMapForUpload(input: {
  clientId: string;
  asSystem: boolean;
}) {
  if (input.asSystem) {
    const supabase = getSupabaseServiceClient();
    const { data: client, error: clientError } = await supabase
      .from("clients")
      .select("id")
      .eq("id", input.clientId)
      .maybeSingle();
    if (clientError) {
      throw new AppError("INTERNAL", "Failed to load client.", {
        cause: clientError,
      });
    }
    if (!client) throw new AppError("NOT_FOUND", "Client not found.");

    const { data: drive, error: driveError } = await supabase
      .from("client_drive_folders")
      .select("*")
      .eq("client_id", input.clientId)
      .maybeSingle();
    if (driveError) {
      throw new AppError("INTERNAL", "Failed to load Drive folder map.", {
        cause: driveError,
      });
    }
    return drive as Awaited<ReturnType<typeof getDriveFolderMap>>;
  }

  await getClient(input.clientId);
  return getDriveFolderMap(input.clientId);
}

async function streamUploadToN8nCore(input: StreamUploadInput) {
  const asSystem = Boolean(input.asSystem);
  const supabase = asSystem
    ? getSupabaseServiceClient()
    : await requireUserSupabase();
  const drive = await resolveDriveMapForUpload({
    clientId: input.clientId,
    asSystem,
  });

  if (!isN8nConfigured()) {
    const { data, error } = await supabase
      .from("client_files")
      .insert({
        client_id: input.clientId,
        project_id: input.projectId ?? null,
        uploaded_by: input.uploadedBy,
        purpose: input.purpose,
        file_name: input.fileName,
        mime_type: input.mimeType ?? null,
        size_bytes: input.sizeBytes ?? null,
        folder_key: input.folderKey,
        version_ref: input.versionRef ?? null,
        upload_status: "not_configured",
        scan_status: "pending",
        metadata: { reason: "n8n_not_configured" },
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new AppError("INTERNAL", "Failed to create file record.", {
        cause: error,
      });
    }

    return {
      status: "not_configured" as const,
      file: data as ClientFileRow,
    };
  }

  if (!drive?.parent_folder_id || drive.provision_status !== "ready") {
    throw new AppError(
      "BAD_REQUEST",
      "Client Drive folders are not ready. Run provision/ensure first.",
      { details: { provision_status: drive?.provision_status ?? "missing" } },
    );
  }

  const folders = (drive.folders ?? {}) as Record<string, string>;
  const targetFolderId = folders[input.folderKey] ?? drive.parent_folder_id;

  const { data: created, error: createError } = await supabase
    .from("client_files")
    .insert({
      client_id: input.clientId,
      project_id: input.projectId ?? null,
      uploaded_by: input.uploadedBy,
      purpose: input.purpose,
      file_name: input.fileName,
      mime_type: input.mimeType ?? null,
      size_bytes: input.sizeBytes ?? null,
      folder_key: input.folderKey,
      project_folder_id: targetFolderId,
      version_ref: input.versionRef ?? null,
      upload_status: "uploading",
      scan_status: "pending",
      metadata: asSystem ? { source: "provider_auto_ingest" } : {},
    })
    .select("*")
    .single();

  if (createError || !created) {
    throw new AppError("INTERNAL", "Failed to create file record.", {
      cause: createError,
    });
  }

  const file = created as ClientFileRow;
  const config = getN8nConfig();
  const timestamp = new Date().toISOString();
  const correlationId = crypto.randomUUID();
  const idempotencyKey = driveUploadIdempotencyKey(input.clientId, file.id);

  const metaHeader = Buffer.from(
    JSON.stringify({
      event_type: "drive.file.upload",
      schema_version: "1.0.0",
      client_id: input.clientId,
      correlation_id: correlationId,
      idempotency_key: idempotencyKey,
      client_file_id: file.id,
      file_name: input.fileName,
      mime_type: input.mimeType ?? "application/octet-stream",
      folder_key: input.folderKey,
      target_folder_id: targetFolderId,
      parent_folder_id: drive.parent_folder_id,
      version_ref: input.versionRef ?? null,
      app_properties: {
        aiwp_client_id: input.clientId,
        aiwp_folder_key: input.folderKey,
        aiwp_client_file_id: file.id,
      },
    }),
    "utf8",
  ).toString("base64url");

  // Sign metadata + length (not the full binary body) for stream uploads.
  const signature = signPayload(
    config.hmacSecret,
    timestamp,
    `${metaHeader}.${input.contentLength ?? "0"}`,
  );

  const url = `${config.baseUrl}/webhook/${N8N_WEBHOOK_PATHS.driveUpload}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.triggerTimeoutMs);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type":
          input.contentType ?? input.mimeType ?? "application/octet-stream",
        [SIGNATURE_HEADER]: signature,
        [TIMESTAMP_HEADER]: timestamp,
        [CORRELATION_HEADER]: correlationId,
        "x-aiwp-meta": metaHeader,
        "x-aiwp-idempotency-key": idempotencyKey,
        ...(input.contentLength
          ? { "content-length": input.contentLength }
          : {}),
      },
      // Stream through — do not buffer the file in Next.js.
      body: input.body,
      signal: controller.signal,
      ...({ duplex: "half" } as RequestInit),
    });

    if (!response.ok) {
      await supabase
        .from("client_files")
        .update({
          upload_status: "failed",
          metadata: { error: `n8n upload returned ${response.status}` },
        })
        .eq("id", file.id);
      throw new AppError("INTERNAL", "n8n upload webhook failed.", {
        details: { status: response.status },
      });
    }

    const json = (await response.json().catch(() => ({}))) as {
      accepted?: boolean;
      executionId?: string;
    };

    return {
      status: "uploading" as const,
      file,
      accepted: Boolean(json.accepted ?? true),
      n8nExecutionId: json.executionId,
      correlationId,
    };
  } catch (error) {
    await supabase
      .from("client_files")
      .update({
        upload_status: "failed",
        metadata: {
          error: error instanceof Error ? error.message : "upload failed",
        },
      })
      .eq("id", file.id);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Creates a pending file row then streams the request body to n8n without
 * buffering the entire payload in Next.js memory (`duplex: 'half'`).
 */
export async function streamUploadToN8n(input: {
  clientId: string;
  actor: SessionUser;
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
  folderKey: DriveFolderKey;
  projectId?: string | null;
  purpose: string;
  versionRef?: string | null;
  body: ReadableStream<Uint8Array> | null;
  contentType: string | null;
  contentLength: string | null;
}) {
  return streamUploadToN8nCore({
    ...input,
    uploadedBy: input.actor.id,
    asSystem: false,
  });
}

/**
 * Same Drive upload path as `streamUploadToN8n`, for signed n8n callbacks /
 * provider ingest where there is no agency session.
 */
export async function streamUploadToN8nAsSystem(input: {
  clientId: string;
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
  folderKey: DriveFolderKey;
  projectId?: string | null;
  purpose: string;
  versionRef?: string | null;
  body: ReadableStream<Uint8Array> | null;
  contentType: string | null;
  contentLength: string | null;
}) {
  return streamUploadToN8nCore({
    ...input,
    uploadedBy: null,
    asSystem: true,
  });
}

export async function requestFileManagement(input: {
  clientId: string;
  actor: SessionUser;
  operation: "list" | "metadata" | "download";
  driveFileId?: string;
  clientFileId?: string;
  folderKey?: DriveFolderKey;
}) {
  await getClient(input.clientId);

  if (!isN8nConfigured()) {
    throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
  }

  const resourceId =
    input.clientFileId ?? input.driveFileId ?? input.folderKey ?? "root";
  const trigger = await triggerWorkflowAsync({
    eventType: `drive.file.${input.operation}`,
    clientId: input.clientId,
    idempotencyKey: driveManageIdempotencyKey(
      input.clientId,
      input.operation,
      `${resourceId}:${Date.now()}`,
    ),
    workflowPath: N8N_WEBHOOK_PATHS.driveManage,
    payload: {
      operation: input.operation,
      drive_file_id: input.driveFileId ?? null,
      client_file_id: input.clientFileId ?? null,
      folder_key: input.folderKey ?? null,
      requested_by: input.actor.id,
    },
  });

  return {
    accepted: true,
    workflowRunId:
      "workflowRunId" in trigger ? (trigger.workflowRunId ?? undefined) : undefined,
  };
}

export async function createDownloadGrant(input: {
  clientId: string;
  clientFileId: string;
  actor: SessionUser;
  ttlMs?: number;
}) {
  const supabase = await requireUserSupabase();
  const file = await getClientFile(input.clientFileId);
  if (file.client_id !== input.clientId) {
    throw new AppError("FORBIDDEN", "File does not belong to client.");
  }
  if (!file.drive_file_id || file.upload_status !== "ready") {
    throw new AppError("BAD_REQUEST", "File is not ready for download.");
  }

  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + (input.ttlMs ?? 5 * 60 * 1000));

  const { data, error } = await supabase
    .from("drive_download_grants")
    .insert({
      client_id: input.clientId,
      client_file_id: input.clientFileId,
      token_hash: tokenHash,
      created_by: input.actor.id,
      expires_at: expiresAt.toISOString(),
    })
    .select("id, expires_at")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to create download grant.", {
      cause: error,
    });
  }

  return {
    grantId: (data as { id: string }).id,
    token,
    expiresAt: (data as { expires_at: string }).expires_at,
    downloadPath: `/api/v1/files/${input.clientFileId}/download?token=${token}`,
  };
}

/**
 * Proxies Drive download via n8n as a stream — does not buffer the whole file.
 */
export async function streamAuthorizedDownload(input: {
  clientFileId: string;
  token: string;
}) {
  const supabase = getSupabaseServiceClient();
  const tokenHash = createHash("sha256").update(input.token).digest("hex");

  const { data: grant, error: grantError } = await supabase
    .from("drive_download_grants")
    .select("*")
    .eq("client_file_id", input.clientFileId)
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (grantError || !grant) {
    throw new AppError("UNAUTHORIZED", "Invalid download token.");
  }

  const grantRow = grant as {
    expires_at: string;
    used_at: string | null;
    client_id: string;
    id: string;
  };

  if (Date.parse(grantRow.expires_at) < Date.now()) {
    throw new AppError("UNAUTHORIZED", "Download token expired.");
  }

  const { data: file, error: fileError } = await supabase
    .from("client_files")
    .select("*")
    .eq("id", input.clientFileId)
    .maybeSingle();

  if (fileError || !file) {
    throw new AppError("NOT_FOUND", "File not found.");
  }

  const fileRow = file as ClientFileRow;
  if (!fileRow.drive_file_id) {
    throw new AppError("BAD_REQUEST", "File has no Drive ID.");
  }

  if (!isN8nConfigured()) {
    throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
  }

  const config = getN8nConfig();
  const timestamp = new Date().toISOString();
  const payload = JSON.stringify({
    event_type: "drive.file.download",
    schema_version: "1.0.0",
    client_id: fileRow.client_id,
    correlation_id: crypto.randomUUID(),
    idempotency_key: `drive-download:${grantRow.id}`,
    timestamp,
    payload: {
      drive_file_id: fileRow.drive_file_id,
      client_file_id: fileRow.id,
      file_name: fileRow.file_name,
    },
  });
  const signature = signPayload(config.hmacSecret, timestamp, payload);

  const response = await fetch(
    `${config.baseUrl}/webhook/${N8N_WEBHOOK_PATHS.driveManage}`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [SIGNATURE_HEADER]: signature,
        [TIMESTAMP_HEADER]: timestamp,
        "x-aiwp-download": "1",
      },
      body: payload,
    },
  );

  if (!response.ok || !response.body) {
    throw new AppError("INTERNAL", "n8n download proxy failed.", {
      details: { status: response.status },
    });
  }

  await supabase
    .from("drive_download_grants")
    .update({ used_at: new Date().toISOString() })
    .eq("id", grantRow.id);

  return {
    body: response.body,
    contentType:
      response.headers.get("content-type") ??
      fileRow.mime_type ??
      "application/octet-stream",
    fileName: fileRow.file_name,
    contentLength: response.headers.get("content-length"),
  };
}

export async function applyDriveUploadCallback(input: {
  clientId: string;
  clientFileId?: string;
  status: "succeeded" | "failed" | "running";
  driveFileId?: string | null;
  webViewLink?: string | null;
  error?: { message: string } | null;
  metadata?: Record<string, unknown>;
}) {
  const supabase = getSupabaseServiceClient();
  if (!input.clientFileId) {
    return;
  }

  if (input.status === "running") {
    await supabase
      .from("client_files")
      .update({ upload_status: "uploading" })
      .eq("id", input.clientFileId)
      .eq("client_id", input.clientId);
    return;
  }

  if (input.status === "failed") {
    await supabase
      .from("client_files")
      .update({
        upload_status: "failed",
        metadata: input.error ?? { message: "upload failed" },
      })
      .eq("id", input.clientFileId)
      .eq("client_id", input.clientId);
    return;
  }

  if (!input.driveFileId) {
    await supabase
      .from("client_files")
      .update({
        upload_status: "failed",
        metadata: {
          ...(input.metadata ?? {}),
          error: "Upload callback missing drive_file_id",
        },
      })
      .eq("id", input.clientFileId)
      .eq("client_id", input.clientId);
    return;
  }

  await supabase
    .from("client_files")
    .update({
      upload_status: "ready",
      drive_file_id: input.driveFileId,
      drive_web_view_link: input.webViewLink ?? null,
      metadata: input.metadata ?? {},
      scan_status: "pending",
    })
    .eq("id", input.clientFileId)
    .eq("client_id", input.clientId);
}
