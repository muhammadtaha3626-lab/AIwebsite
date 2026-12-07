import "server-only";

import { AppError } from "@/lib/errors";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getClient } from "./clientService";

export type ActivityItem = {
  id: string;
  kind: "audit" | "email_change" | "workflow";
  occurredAt: string;
  title: string;
  detail?: string;
  meta?: Record<string, unknown>;
};

export async function getClientActivity(
  clientId: string,
  limit = 50,
): Promise<ActivityItem[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }

  await getClient(clientId);

  const [audits, emails, workflows] = await Promise.all([
    supabase
      .from("audit_logs")
      .select("id, action, metadata, created_at")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(limit),
    supabase
      .from("client_email_history")
      .select("id, old_email, new_email, changed_at")
      .eq("client_id", clientId)
      .order("changed_at", { ascending: false })
      .limit(limit),
    supabase
      .from("workflow_runs")
      .select("id, event_type, status, correlation_id, started_at, finished_at")
      .eq("client_id", clientId)
      .order("started_at", { ascending: false })
      .limit(limit),
  ]);

  if (audits.error || emails.error || workflows.error) {
    throw new AppError("INTERNAL", "Failed to load client activity.", {
      cause: audits.error ?? emails.error ?? workflows.error,
    });
  }

  const items: ActivityItem[] = [];

  for (const row of audits.data ?? []) {
    const r = row as {
      id: string;
      action: string;
      metadata: Record<string, unknown> | null;
      created_at: string;
    };
    items.push({
      id: `audit:${r.id}`,
      kind: "audit",
      occurredAt: r.created_at,
      title: r.action,
      meta: r.metadata ?? undefined,
    });
  }

  for (const row of emails.data ?? []) {
    const r = row as {
      id: string;
      old_email: string;
      new_email: string;
      changed_at: string;
    };
    items.push({
      id: `email:${r.id}`,
      kind: "email_change",
      occurredAt: r.changed_at,
      title: "Email changed",
      detail: `${r.old_email} → ${r.new_email}`,
    });
  }

  for (const row of workflows.data ?? []) {
    const r = row as {
      id: string;
      event_type: string | null;
      status: string;
      correlation_id: string | null;
      started_at: string;
      finished_at: string | null;
    };
    items.push({
      id: `workflow:${r.id}`,
      kind: "workflow",
      occurredAt: r.finished_at ?? r.started_at,
      title: r.event_type ?? "workflow",
      detail: `status=${r.status}`,
      meta: { correlation_id: r.correlation_id },
    });
  }

  return items
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, limit);
}
