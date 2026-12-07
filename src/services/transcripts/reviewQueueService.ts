import "server-only";

import { AppError } from "@/lib/errors";
import type { SessionUser } from "@/lib/auth/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

export async function listReviewQueue(input: {
  status?: "open" | "resolved" | "dismissed";
  page: number;
  pageSize: number;
}) {
  const supabase = await requireUserSupabase();
  const from = (input.page - 1) * input.pageSize;
  const to = from + input.pageSize - 1;

  let query = supabase
    .from("manual_review_queue")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (input.status) query = query.eq("status", input.status);

  const { data, error, count } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list review queue.", {
      cause: error,
    });
  }

  return {
    items: data ?? [],
    total: count ?? 0,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function resolveReviewItem(input: {
  queueId: string;
  clientId: string;
  projectId?: string | null;
  notes?: string | null;
  actor: SessionUser;
}) {
  const supabase = await requireUserSupabase();
  const { data: item, error } = await supabase
    .from("manual_review_queue")
    .select("*")
    .eq("id", input.queueId)
    .maybeSingle();

  if (error || !item) {
    throw new AppError("NOT_FOUND", "Review queue item not found.");
  }

  const row = item as {
    id: string;
    status: string;
    meeting_id: string | null;
    transcript_id: string | null;
  };

  if (row.status !== "open") {
    throw new AppError("CONFLICT", "Review item is not open.");
  }

  if (row.meeting_id) {
    await supabase
      .from("meetings")
      .update({
        client_id: input.clientId,
        project_id: input.projectId ?? null,
        processing_status: "queued",
      })
      .eq("id", row.meeting_id);
  }

  if (row.transcript_id) {
    await supabase
      .from("transcripts")
      .update({
        client_id: input.clientId,
        project_id: input.projectId ?? null,
        status: "linked",
        match_confidence: "manual",
        match_rationale: {
          assigned_by: input.actor.id,
          notes: input.notes ?? null,
        },
        processing_status: "queued",
      })
      .eq("id", row.transcript_id);

    if (input.projectId) {
      const { startRequirementAnalysis } = await import(
        "@/services/requirements/requirementService"
      );
      await startRequirementAnalysis({
        clientId: input.clientId,
        projectId: input.projectId,
        transcriptId: row.transcript_id,
        actor: input.actor,
      }).catch(() => undefined);
    }
  }

  const { data: updated, error: updateError } = await supabase
    .from("manual_review_queue")
    .update({
      status: "resolved",
      client_id: input.clientId,
      project_id: input.projectId ?? null,
      resolved_by: input.actor.id,
      resolved_at: new Date().toISOString(),
      resolution_notes: input.notes ?? null,
    })
    .eq("id", input.queueId)
    .select("*")
    .single();

  if (updateError || !updated) {
    throw new AppError("INTERNAL", "Failed to resolve review item.", {
      cause: updateError,
    });
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: input.clientId,
    action: "manual_review.resolved",
    resource_type: "manual_review_queue",
    resource_id: input.queueId,
    metadata: {
      meeting_id: row.meeting_id,
      transcript_id: row.transcript_id,
    },
  });

  return updated;
}
