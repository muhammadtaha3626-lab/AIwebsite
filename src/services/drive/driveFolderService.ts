import "server-only";

import { AppError } from "@/lib/errors";
import {
  DRIVE_FOLDER_KEYS,
  driveProvisionIdempotencyKey,
  driveReconcileIdempotencyKey,
} from "@/lib/drive/constants";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import { getClient } from "@/services/clients/clientService";
import type { SessionUser } from "@/lib/auth/session";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";

export type ClientDriveFolderRow = {
  id: string;
  client_id: string;
  parent_folder_id: string | null;
  folders: Record<string, string>;
  shared_drive_id: string | null;
  drive_kind: "shared_drive" | "my_drive";
  provision_status: string;
  lock_owner: string | null;
  lock_expires_at: string | null;
  last_error: Record<string, unknown> | null;
  last_reconciled_at: string | null;
  created_at: string;
  updated_at: string;
};

const LOCK_TTL_MS = 2 * 60 * 1000;

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

export async function getDriveFolderMap(
  clientId: string,
): Promise<ClientDriveFolderRow | null> {
  const supabase = await requireUserSupabase();
  await getClient(clientId);

  const { data, error } = await supabase
    .from("client_drive_folders")
    .select("*")
    .eq("client_id", clientId)
    .maybeSingle();

  if (error) {
    throw new AppError("INTERNAL", "Failed to load Drive folder map.", {
      cause: error,
    });
  }

  return data as ClientDriveFolderRow | null;
}

async function acquireProvisionLock(input: {
  clientId: string;
  lockOwner: string;
  idempotencyKey: string;
}): Promise<void> {
  const supabase = getSupabaseServiceClient();
  const now = Date.now();
  await supabase
    .from("drive_provision_locks")
    .delete()
    .lt("expires_at", new Date(now).toISOString());

  const { data: existing } = await supabase
    .from("drive_provision_locks")
    .select("*")
    .eq("client_id", input.clientId)
    .maybeSingle();

  if (existing) {
    const row = existing as {
      lock_owner: string;
      expires_at: string;
      idempotency_key: string;
    };
    if (Date.parse(row.expires_at) > now) {
      if (row.idempotency_key === input.idempotencyKey) {
        return;
      }
      throw new AppError(
        "CONFLICT",
        "Drive folder provisioning already in progress for this client.",
        { details: { lockOwner: row.lock_owner } },
      );
    }
  }

  const { error } = await supabase.from("drive_provision_locks").upsert(
    {
      client_id: input.clientId,
      lock_owner: input.lockOwner,
      idempotency_key: input.idempotencyKey,
      acquired_at: new Date(now).toISOString(),
      expires_at: new Date(now + LOCK_TTL_MS).toISOString(),
    },
    { onConflict: "client_id" },
  );

  if (error) {
    throw new AppError("CONFLICT", "Could not acquire Drive provision lock.", {
      cause: error,
    });
  }
}

async function releaseProvisionLock(clientId: string) {
  const supabase = getSupabaseServiceClient();
  await supabase.from("drive_provision_locks").delete().eq("client_id", clientId);
}

export async function ensureClientDriveFolders(input: {
  clientId: string;
  actor: SessionUser;
  forceReconcile?: boolean;
}) {
  const supabase = await requireUserSupabase();
  const client = await getClient(input.clientId);

  const existing = await getDriveFolderMap(input.clientId);
  if (
    existing?.provision_status === "ready" &&
    existing.parent_folder_id &&
    !input.forceReconcile
  ) {
    return {
      status: "ready" as const,
      drive: existing,
      reused: true,
    };
  }

  if (!isN8nConfigured()) {
    const { data } = await supabase
      .from("client_drive_folders")
      .upsert(
        {
          client_id: input.clientId,
          provision_status: "not_configured",
          folders: {},
        },
        { onConflict: "client_id" },
      )
      .select("*")
      .single();

    return {
      status: "not_configured" as const,
      drive: data as ClientDriveFolderRow,
      reused: false,
    };
  }

  const idempotencyKey = driveProvisionIdempotencyKey(input.clientId);
  await acquireProvisionLock({
    clientId: input.clientId,
    lockOwner: input.actor.id,
    idempotencyKey,
  });

  try {
    await supabase.from("client_drive_folders").upsert(
      {
        client_id: input.clientId,
        provision_status: "queued",
        folders: existing?.folders ?? {},
        parent_folder_id: existing?.parent_folder_id ?? null,
        lock_owner: input.actor.id,
        lock_expires_at: new Date(Date.now() + LOCK_TTL_MS).toISOString(),
      },
      { onConflict: "client_id" },
    );

    const trigger = await triggerWorkflowAsync({
      eventType: "drive.provision",
      clientId: input.clientId,
      idempotencyKey,
      workflowPath: N8N_WEBHOOK_PATHS.driveProvision,
      payload: {
        client_uuid: client.id,
        email: client.email,
        display_name: client.display_name,
        existing_parent_folder_id: existing?.parent_folder_id ?? null,
        existing_folders: existing?.folders ?? {},
        required_folder_keys: [...DRIVE_FOLDER_KEYS],
        force_reconcile: Boolean(input.forceReconcile),
        app_properties: {
          aiwp_client_id: client.id,
        },
      },
    });

    await supabase
      .from("client_drive_folders")
      .update({ provision_status: "provisioning" })
      .eq("client_id", input.clientId);

    await supabase.from("audit_logs").insert({
      actor_user_id: input.actor.id,
      client_id: input.clientId,
      action: "drive.provision.requested",
      resource_type: "client_drive_folders",
      resource_id: input.clientId,
      metadata: {
        workflowRunId:
          "workflowRunId" in trigger ? trigger.workflowRunId : null,
        duplicate: trigger.duplicate === true,
      },
    });

    const drive = await getDriveFolderMap(input.clientId);
    return {
      status: "provisioning" as const,
      drive,
      workflowRunId:
        "workflowRunId" in trigger ? (trigger.workflowRunId ?? undefined) : undefined,
      duplicateTrigger: trigger.duplicate === true,
    };
  } catch (error) {
    await supabase
      .from("client_drive_folders")
      .update({
        provision_status: "failed",
        last_error: {
          message: error instanceof Error ? error.message : "provision failed",
        },
      })
      .eq("client_id", input.clientId);
    await releaseProvisionLock(input.clientId);
    throw error;
  }
}

export async function reconcileClientDriveFolders(input: {
  clientId: string;
  actor: SessionUser;
}) {
  await getClient(input.clientId);

  if (!isN8nConfigured()) {
    throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
  }

  const idempotencyKey = `${driveReconcileIdempotencyKey(input.clientId)}:${Date.now()}`;
  const existing = await getDriveFolderMap(input.clientId);

  const trigger = await triggerWorkflowAsync({
    eventType: "drive.reconcile",
    clientId: input.clientId,
    idempotencyKey,
    workflowPath: N8N_WEBHOOK_PATHS.driveReconcile,
    payload: {
      client_uuid: input.clientId,
      existing_parent_folder_id: existing?.parent_folder_id ?? null,
      existing_folders: existing?.folders ?? {},
      required_folder_keys: [...DRIVE_FOLDER_KEYS],
      app_properties_query: {
        aiwp_client_id: input.clientId,
      },
    },
  });

  const supabase = await requireUserSupabase();
  await supabase.from("client_drive_folders").upsert(
    {
      client_id: input.clientId,
      provision_status: "needs_reconciliation",
      folders: existing?.folders ?? {},
      parent_folder_id: existing?.parent_folder_id ?? null,
    },
    { onConflict: "client_id" },
  );

  return {
    accepted: true,
    workflowRunId:
      "workflowRunId" in trigger ? (trigger.workflowRunId ?? undefined) : undefined,
  };
}

/** Persist provision/reconcile results from signed n8n callbacks (service role). */
export async function applyDriveFolderCallback(input: {
  clientId: string;
  status: "succeeded" | "failed" | "running";
  parentFolderId?: string | null;
  folders?: Record<string, string>;
  sharedDriveId?: string | null;
  error?: { message: string; code?: string } | null;
  partialFailure?: boolean;
}) {
  const supabase = getSupabaseServiceClient();

  if (input.status === "running") {
    await supabase
      .from("client_drive_folders")
      .update({ provision_status: "provisioning" })
      .eq("client_id", input.clientId);
    return;
  }

  if (input.status === "failed") {
    await supabase.from("client_drive_folders").upsert(
      {
        client_id: input.clientId,
        provision_status: input.partialFailure
          ? "needs_reconciliation"
          : "failed",
        parent_folder_id: input.parentFolderId ?? null,
        folders: input.folders ?? {},
        last_error: input.error ?? { message: "Drive provision failed" },
      },
      { onConflict: "client_id" },
    );
    await releaseProvisionLock(input.clientId);
    return;
  }

  if (!input.parentFolderId) {
    await supabase.from("client_drive_folders").upsert(
      {
        client_id: input.clientId,
        provision_status: "needs_reconciliation",
        folders: input.folders ?? {},
        last_error: {
          message:
            "Callback succeeded without parent_folder_id — reconcile required",
        },
      },
      { onConflict: "client_id" },
    );
    await releaseProvisionLock(input.clientId);
    return;
  }

  await supabase.from("client_drive_folders").upsert(
    {
      client_id: input.clientId,
      parent_folder_id: input.parentFolderId,
      folders: input.folders ?? {},
      shared_drive_id: input.sharedDriveId ?? null,
      provision_status: "ready",
      last_error: null,
      last_reconciled_at: new Date().toISOString(),
      lock_owner: null,
      lock_expires_at: null,
    },
    { onConflict: "client_id" },
  );

  await releaseProvisionLock(input.clientId);
}
