import "server-only";

import { AppError } from "@/lib/errors";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isN8nConfigured } from "@/lib/n8n/config";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import { N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import { normalizeEmail } from "@/lib/clients/email";
import type { SessionUser } from "@/lib/auth/session";
import type { Client } from "@/types/database";

export type ClientListParams = {
  q?: string;
  status?: "active" | "archived" | "pending";
  provisioningStatus?:
    | "not_started"
    | "queued"
    | "provisioning"
    | "ready"
    | "failed"
    | "not_configured";
  page: number;
  pageSize: number;
};

export type ClientListResult = {
  items: Array<Client & { project_count: number }>;
  total: number;
  page: number;
  pageSize: number;
};

async function requireSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

function mapUniqueViolation(error: { code?: string; message?: string }): never {
  if (error.code === "23505") {
    throw new AppError("CONFLICT", "A client with this email already exists.", {
      details: { field: "email" },
    });
  }
  throw new AppError("INTERNAL", "Client operation failed.", { cause: error });
}

export async function listClients(
  params: ClientListParams,
): Promise<ClientListResult> {
  const supabase = await requireSupabase();
  const from = (params.page - 1) * params.pageSize;
  const to = from + params.pageSize - 1;

  let query = supabase
    .from("clients")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (params.status) {
    query = query.eq("status", params.status);
  }
  if (params.provisioningStatus) {
    query = query.eq("provisioning_status", params.provisioningStatus);
  }
  if (params.q) {
    const safe = params.q.replace(/[%_,]/g, " ").trim();
    if (safe) {
      const q = `%${safe}%`;
      query = query.or(`email.ilike.${q},display_name.ilike.${q}`);
    }
  }

  const { data, error, count } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list clients.", { cause: error });
  }

  const clients = (data ?? []) as Client[];
  const ids = clients.map((c) => c.id);
  const projectCounts = new Map<string, number>();

  if (ids.length > 0) {
    const { data: projects } = await supabase
      .from("projects")
      .select("client_id")
      .in("client_id", ids);

    for (const row of (projects ?? []) as Array<{ client_id: string }>) {
      projectCounts.set(
        row.client_id,
        (projectCounts.get(row.client_id) ?? 0) + 1,
      );
    }
  }

  return {
    items: clients.map((client) => ({
      ...client,
      project_count: projectCounts.get(client.id) ?? 0,
    })),
    total: count ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function getClient(clientId: string): Promise<Client> {
  const supabase = await requireSupabase();
  const { data, error } = await supabase
    .from("clients")
    .select("*")
    .eq("id", clientId)
    .maybeSingle();

  if (error) {
    throw new AppError("INTERNAL", "Failed to load client.", { cause: error });
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Client not found.");
  }
  return data as Client;
}

export async function createClient(input: {
  email: string;
  displayName?: string | null;
  actor: SessionUser;
}): Promise<{
  client: Client;
  provisioning: {
    status: Client["provisioning_status"];
    workflowRunId?: string;
    duplicateTrigger?: boolean;
  };
}> {
  const supabase = await requireSupabase();
  const email = normalizeEmail(input.email);

  const existing = await supabase
    .from("clients")
    .select("id")
    .eq("email_normalized", email)
    .maybeSingle();

  if (existing.data) {
    throw new AppError("CONFLICT", "A client with this email already exists.", {
      details: { clientId: (existing.data as { id: string }).id },
    });
  }

  const n8nReady = isN8nConfigured();
  const provisioningStatus = n8nReady ? "queued" : "not_configured";

  const { data, error } = await supabase
    .from("clients")
    .insert({
      email,
      display_name: input.displayName ?? null,
      status: "pending",
      provisioning_status: provisioningStatus,
    })
    .select("*")
    .single();

  if (error || !data) {
    mapUniqueViolation(error ?? { message: "insert failed" });
  }

  const client = data as Client;

  // Grant creating staff write access (admins already have full access).
  if (input.actor.role === "agency_staff") {
    await supabase.from("staff_client_access").upsert(
      {
        client_id: client.id,
        user_id: input.actor.id,
        can_write: true,
        created_by: input.actor.id,
      },
      { onConflict: "client_id,user_id" },
    );
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: client.id,
    action: "client.created",
    resource_type: "clients",
    resource_id: client.id,
    metadata: { email, provisioning_status: provisioningStatus },
  });

  if (!n8nReady) {
    return {
      client,
      provisioning: { status: "not_configured" },
    };
  }

  try {
    const trigger = await triggerWorkflowAsync({
      eventType: "client.registration",
      clientId: client.id,
      idempotencyKey: `client-registration:${client.id}`,
      workflowPath: N8N_WEBHOOK_PATHS.clientRegistration,
      payload: {
        email: client.email,
        display_name: client.display_name,
        workflow_run_id_hint: "set_by_service",
      },
    });

    await supabase
      .from("clients")
      .update({ provisioning_status: "provisioning" })
      .eq("id", client.id);

    const refreshed = await getClient(client.id);

    const workflowRunId =
      "workflowRunId" in trigger ? trigger.workflowRunId : undefined;

    return {
      client: refreshed,
      provisioning: {
        status: refreshed.provisioning_status,
        workflowRunId: workflowRunId ?? undefined,
        duplicateTrigger: trigger.duplicate === true,
      },
    };
  } catch (error) {
    await supabase
      .from("clients")
      .update({
        provisioning_status: "failed",
      })
      .eq("id", client.id);

    await supabase.from("audit_logs").insert({
      actor_user_id: input.actor.id,
      client_id: client.id,
      action: "client.provisioning_failed",
      resource_type: "clients",
      resource_id: client.id,
      metadata: {
        message: error instanceof Error ? error.message : "trigger failed",
      },
    });

    const refreshed = await getClient(client.id);
    return {
      client: refreshed,
      provisioning: { status: refreshed.provisioning_status },
    };
  }
}

export async function updateClient(input: {
  clientId: string;
  email?: string;
  displayName?: string | null;
  status?: "active" | "archived" | "pending";
  actor: SessionUser;
}): Promise<Client> {
  const supabase = await requireSupabase();
  const before = await getClient(input.clientId);

  const patch: Record<string, unknown> = {};
  if (input.email !== undefined) {
    patch.email = normalizeEmail(input.email);
  }
  if (input.displayName !== undefined) {
    patch.display_name = input.displayName;
  }
  if (input.status !== undefined) {
    patch.status = input.status;
  }

  const { data, error } = await supabase
    .from("clients")
    .update(patch)
    .eq("id", input.clientId)
    .select("*")
    .single();

  if (error || !data) {
    mapUniqueViolation(error ?? { message: "update failed" });
  }

  const updated = data as Client;

  // Permanent UUID must never change; relationships stay on client_id.
  if (updated.id !== before.id) {
    throw new AppError("INTERNAL", "Client UUID changed unexpectedly.");
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: input.clientId,
    action: "client.updated",
    resource_type: "clients",
    resource_id: input.clientId,
    metadata: {
      email_changed: before.email !== updated.email,
      previous_email: before.email,
      next_email: updated.email,
    },
  });

  return updated;
}

export async function archiveClient(input: {
  clientId: string;
  actor: SessionUser;
}): Promise<Client> {
  return updateClient({
    clientId: input.clientId,
    status: "archived",
    actor: input.actor,
  });
}

export async function listEmailHistory(clientId: string) {
  const supabase = await requireSupabase();
  await getClient(clientId);

  const { data, error } = await supabase
    .from("client_email_history")
    .select("*")
    .eq("client_id", clientId)
    .order("changed_at", { ascending: false });

  if (error) {
    throw new AppError("INTERNAL", "Failed to load email history.", {
      cause: error,
    });
  }

  return data ?? [];
}

/** Service-role update used by signed n8n callbacks (no browser session). */
export async function setClientProvisioningStatusFromWebhook(input: {
  clientId: string;
  status:
    | "not_started"
    | "queued"
    | "provisioning"
    | "ready"
    | "failed"
    | "not_configured";
  activateOnReady?: boolean;
}) {
  const { getSupabaseServiceClient } = await import("@/lib/supabase/server");
  const supabase = getSupabaseServiceClient();
  const patch: Record<string, unknown> = {
    provisioning_status: input.status,
  };
  if (input.activateOnReady && input.status === "ready") {
    patch.status = "active";
  }

  const { error } = await supabase
    .from("clients")
    .update(patch)
    .eq("id", input.clientId);

  if (error) {
    throw new AppError("INTERNAL", "Failed to update provisioning status.", {
      cause: error,
    });
  }
}
