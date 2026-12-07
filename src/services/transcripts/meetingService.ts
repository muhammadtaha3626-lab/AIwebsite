import "server-only";

import { AppError } from "@/lib/errors";
import { matchClientsFromParticipants } from "@/lib/transcripts/matching";
import type { SessionUser } from "@/lib/auth/session";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";

export type MeetingRow = {
  id: string;
  client_id: string | null;
  project_id: string | null;
  title: string;
  source: string;
  external_meeting_id: string | null;
  scheduled_at: string | null;
  meeting_at: string | null;
  participants: unknown;
  status: string;
  transcript_status: string;
  processing_status: string;
  join_url: string | null;
  start_url: string | null;
  host_email: string | null;
  link_status: string;
  auto_fetch_status: string;
  provider_meta: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

function asMeetingRow(data: unknown): MeetingRow {
  const row = data as MeetingRow;
  return {
    ...row,
    join_url: row.join_url ?? null,
    start_url: row.start_url ?? null,
    host_email: row.host_email ?? null,
    link_status: row.link_status ?? "none",
    auto_fetch_status: row.auto_fetch_status ?? "idle",
    provider_meta:
      row.provider_meta && typeof row.provider_meta === "object"
        ? (row.provider_meta as Record<string, unknown>)
        : {},
  };
}

export async function listMeetings(input: {
  q?: string;
  clientId?: string;
  provider?: string;
  processingStatus?: string;
  unassignedOnly?: boolean;
  page: number;
  pageSize: number;
}) {
  const supabase = await requireUserSupabase();
  const from = (input.page - 1) * input.pageSize;
  const to = from + input.pageSize - 1;

  let query = supabase
    .from("meetings")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (input.clientId) query = query.eq("client_id", input.clientId);
  if (input.provider) query = query.eq("source", input.provider);
  if (input.processingStatus) {
    query = query.eq("processing_status", input.processingStatus);
  }
  if (input.unassignedOnly) query = query.is("client_id", null);
  if (input.q) {
    const safe = input.q.replace(/[%_,]/g, " ").trim();
    if (safe) query = query.ilike("title", `%${safe}%`);
  }

  const { data, error, count } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list meetings.", { cause: error });
  }

  return {
    items: (data ?? []).map(asMeetingRow),
    total: count ?? 0,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function getMeeting(meetingId: string) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("meetings")
    .select("*")
    .eq("id", meetingId)
    .maybeSingle();
  if (error) {
    throw new AppError("INTERNAL", "Failed to load meeting.", { cause: error });
  }
  if (!data) throw new AppError("NOT_FOUND", "Meeting not found.");
  return asMeetingRow(data);
}

export async function createMeeting(input: {
  actor: SessionUser;
  title: string;
  clientId?: string | null;
  projectId?: string | null;
  provider: "google_meet" | "zoom" | "teams" | "manual";
  externalMeetingId?: string | null;
  meetingAt?: string | null;
  participants: Array<{
    email?: string | null;
    name?: string | null;
    externalId?: string | null;
  }>;
  requestProviderLink?: boolean;
}) {
  const supabase = await requireUserSupabase();
  let clientId = input.clientId ?? null;
  let processingStatus = clientId ? "not_started" : "needs_assignment";

  if (!clientId && input.participants.some((p) => p.email)) {
    const { data: clients } = await supabase
      .from("clients")
      .select("id, email, email_normalized, display_name");
    const match = matchClientsFromParticipants(
      input.participants,
      (clients ?? []) as Array<{
        id: string;
        email: string;
        email_normalized: string;
        display_name: string | null;
      }>,
    );
    if (match.confidence === "exact") {
      clientId = match.clientId;
      processingStatus = "not_started";
    } else {
      processingStatus = "needs_assignment";
    }
  }

  const wantsLink =
    input.requestProviderLink !== false &&
    (input.provider === "zoom" || input.provider === "google_meet");

  const { data, error } = await supabase
    .from("meetings")
    .insert({
      title: input.title,
      client_id: clientId,
      project_id: input.projectId ?? null,
      source: input.provider,
      external_meeting_id: input.externalMeetingId ?? null,
      meeting_at: input.meetingAt ?? null,
      scheduled_at: input.meetingAt ?? null,
      participants: input.participants,
      status: "scheduled",
      transcript_status: "none",
      processing_status: processingStatus,
      link_status: wantsLink ? "pending" : "none",
      auto_fetch_status: "idle",
      provider_meta: {},
    })
    .select("*")
    .single();

  if (error || !data) {
    if ((error as { code?: string } | null)?.code === "23505") {
      throw new AppError(
        "CONFLICT",
        "Meeting with this provider external ID already exists.",
      );
    }
    throw new AppError("INTERNAL", "Failed to create meeting.", { cause: error });
  }

  let meeting = asMeetingRow(data);

  if (!clientId) {
    await supabase.from("manual_review_queue").insert({
      kind: "meeting_assignment",
      status: "open",
      meeting_id: meeting.id,
      provider: input.provider,
      title: input.title,
      reason:
        "Client identity ambiguous — participant emails did not uniquely match. Title was not used.",
      payload: { participants: input.participants },
    });
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: clientId,
    action: "meeting.created",
    resource_type: "meetings",
    resource_id: meeting.id,
    metadata: { provider: input.provider, wantsLink },
  });

  if (wantsLink) {
    meeting = await requestProviderMeetingLink({
      actor: input.actor,
      meetingId: meeting.id,
    });
  }

  return meeting;
}

export async function requestProviderMeetingLink(input: {
  actor: SessionUser;
  meetingId: string;
}) {
  const meeting = await getMeeting(input.meetingId);
  if (meeting.source !== "zoom" && meeting.source !== "google_meet") {
    throw new AppError(
      "BAD_REQUEST",
      "Only Zoom and Google Meet support provider link creation.",
    );
  }

  const supabase = await requireUserSupabase();

  if (!isN8nConfigured()) {
    await supabase
      .from("meetings")
      .update({ link_status: "not_configured" })
      .eq("id", meeting.id);
    return asMeetingRow({ ...meeting, link_status: "not_configured" });
  }

  const eventType =
    meeting.source === "zoom"
      ? "meeting.create.zoom"
      : "meeting.create.google_meet";
  const workflowPath =
    meeting.source === "zoom"
      ? N8N_WEBHOOK_PATHS.zoomMeetingCreate
      : N8N_WEBHOOK_PATHS.googleMeetMeetingCreate;

  await supabase
    .from("meetings")
    .update({ link_status: "pending" })
    .eq("id", meeting.id);

  // Include a timestamp so retries after not_configured/failed actually re-hit n8n.
  // A fixed key blocked Create link after the first gated attempt.
  await triggerWorkflowAsync({
    eventType,
    clientId: meeting.client_id,
    projectId: meeting.project_id,
    idempotencyKey: `meeting-create-link:${meeting.id}:${Date.now()}`,
    workflowPath,
    payload: {
      meeting_id: meeting.id,
      title: meeting.title,
      meeting_at: meeting.meeting_at,
      participants: meeting.participants,
      duration_minutes: 60,
      auto_recording: "cloud",
    },
  }).catch(async () => {
    await supabase
      .from("meetings")
      .update({ link_status: "failed" })
      .eq("id", meeting.id);
  });

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: meeting.client_id,
    action: "meeting.link_requested",
    resource_type: "meetings",
    resource_id: meeting.id,
    metadata: { provider: meeting.source },
  });

  return getMeeting(meeting.id);
}

async function triggerMeetingTranscriptFetchCore(input: {
  meeting: MeetingRow;
  // User session or service-role client — both support meetings/audit updates used here.
  supabase: {
    from: (table: string) => {
      update: (values: Record<string, unknown>) => {
        eq: (
          column: string,
          value: string,
        ) => PromiseLike<{ error: unknown }>;
      };
      insert: (values: Record<string, unknown>) => PromiseLike<{ error: unknown }>;
    };
  };
  actorUserId?: string | null;
  source: "manual" | "auto_poller";
}) {
  const { meeting, supabase } = input;

  if (meeting.source !== "zoom" && meeting.source !== "google_meet") {
    throw new AppError(
      "BAD_REQUEST",
      "Only Zoom and Google Meet support automatic transcript fetch.",
    );
  }
  if (!meeting.external_meeting_id && !meeting.join_url) {
    throw new AppError(
      "BAD_REQUEST",
      "Create a provider meeting link before fetching a transcript.",
    );
  }

  if (!isN8nConfigured()) {
    await supabase
      .from("meetings")
      .update({ auto_fetch_status: "not_configured" })
      .eq("id", meeting.id);
    return {
      meeting: asMeetingRow({ ...meeting, auto_fetch_status: "not_configured" }),
      accepted: false,
      blocked: true,
      reason: "n8n is not_configured",
    };
  }

  const eventType =
    meeting.source === "zoom"
      ? "transcript.provider.zoom"
      : "transcript.provider.google_meet";
  const workflowPath =
    meeting.source === "zoom"
      ? N8N_WEBHOOK_PATHS.transcriptZoom
      : N8N_WEBHOOK_PATHS.transcriptGoogleMeet;

  const meta = { ...meeting.provider_meta };
  const attempts = Number(meta.auto_fetch_attempts ?? 0);
  meta.auto_fetch_attempts = attempts + 1;
  meta.last_auto_fetch_at = new Date().toISOString();
  meta.last_fetch_source = input.source;

  await supabase
    .from("meetings")
    .update({
      auto_fetch_status: "pending",
      provider_meta: meta,
    })
    .eq("id", meeting.id);

  await triggerWorkflowAsync({
    eventType,
    clientId: meeting.client_id,
    projectId: meeting.project_id,
    idempotencyKey: `meeting-transcript-fetch:${meeting.id}:${Date.now()}`,
    workflowPath,
    payload: {
      meeting_id: meeting.id,
      external_meeting_id: meeting.external_meeting_id,
      join_url: meeting.join_url,
      provider: meeting.source,
      title: meeting.title,
    },
  }).catch(async () => {
    await supabase
      .from("meetings")
      .update({ auto_fetch_status: "failed" })
      .eq("id", meeting.id);
  });

  if (input.actorUserId) {
    await supabase.from("audit_logs").insert({
      actor_user_id: input.actorUserId,
      client_id: meeting.client_id,
      action: "meeting.transcript_fetch_requested",
      resource_type: "meetings",
      resource_id: meeting.id,
      metadata: { provider: meeting.source, source: input.source },
    });
  }

  const refreshed =
    input.source === "manual"
      ? await getMeeting(meeting.id)
      : asMeetingRow({
          ...meeting,
          auto_fetch_status: "pending",
          provider_meta: meta,
        });

  return {
    meeting: refreshed,
    accepted: true,
    blocked: false,
    reason:
      input.source === "auto_poller"
        ? "Auto transcript fetch triggered."
        : "Fetch triggered. When provider retrieval is live-verified, originals save to Drive meeting_transcripts (client required). Upload remains available as fallback.",
  };
}

export async function requestMeetingTranscriptFetch(input: {
  actor: SessionUser;
  meetingId: string;
}) {
  const meeting = await getMeeting(input.meetingId);
  const supabase = await requireUserSupabase();
  return triggerMeetingTranscriptFetchCore({
    meeting,
    supabase,
    actorUserId: input.actor.id,
    source: "manual",
  });
}

/** Service-role trigger used by the post-meeting auto poller (no user session). */
export async function requestMeetingTranscriptFetchAsSystem(meetingId: string) {
  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase
    .from("meetings")
    .select("*")
    .eq("id", meetingId)
    .maybeSingle();
  if (error) {
    throw new AppError("INTERNAL", "Failed to load meeting.", { cause: error });
  }
  if (!data) throw new AppError("NOT_FOUND", "Meeting not found.");
  return triggerMeetingTranscriptFetchCore({
    meeting: asMeetingRow(data),
    supabase,
    actorUserId: null,
    source: "auto_poller",
  });
}

/**
 * Google Meet MVP: pull Drive "Google Meet" notes → design concept (n8n 53).
 * Does not require paid Meet transcripts.
 */
export async function requestMeetNotesDesign(input: {
  actor?: SessionUser | null;
  meetingId: string;
}) {
  const meeting = await getMeeting(input.meetingId);
  if (meeting.source !== "google_meet") {
    throw new AppError(
      "BAD_REQUEST",
      "Meet notes design is only for Google Meet meetings.",
    );
  }
  if (!meeting.client_id) {
    throw new AppError(
      "BAD_REQUEST",
      "Assign a client before fetching Meet notes for a design concept.",
    );
  }

  const { enqueueDesignConceptFromMeetNotes } = await import(
    "@/services/design/designConceptService"
  );
  const out = await enqueueDesignConceptFromMeetNotes({
    clientId: meeting.client_id,
    projectId: meeting.project_id,
    meetingId: meeting.id,
    title: meeting.title,
    joinUrl: meeting.join_url,
    externalMeetingId: meeting.external_meeting_id,
    actorUserId: input.actor?.id ?? null,
  });

  return {
    meeting: await getMeeting(input.meetingId),
    ...out,
  };
}

export async function applyMeetingProviderCallback(input: {
  eventType: string;
  clientId?: string | null;
  status: "succeeded" | "failed" | "running";
  result?: Record<string, unknown>;
  error?: { message: string; code?: string } | null;
}) {
  const meetingId = input.result?.meeting_id as string | undefined;
  if (!meetingId) return;

  const supabase = getSupabaseServiceClient();

  if (input.eventType.startsWith("meeting.create.")) {
    const linkStatus =
      (input.result?.link_status as string | undefined) ||
      (input.status === "succeeded" ? "ready" : "failed");
    const patch: Record<string, unknown> = {
      link_status: linkStatus,
      join_url: (input.result?.join_url as string | undefined) ?? null,
      start_url: (input.result?.start_url as string | undefined) ?? null,
      host_email: (input.result?.host_email as string | undefined) ?? null,
      provider_meta:
        (input.result?.provider_meta as Record<string, unknown> | undefined) ??
        {},
    };
    const externalId = input.result?.external_meeting_id as string | undefined;
    if (externalId) patch.external_meeting_id = externalId;

    await supabase.from("meetings").update(patch).eq("id", meetingId);
    return;
  }

  if (input.eventType.startsWith("transcript.provider.")) {
    const code = input.error?.code;
    const fromResult = input.result?.auto_fetch_status as string | undefined;
    const autoFetchStatus =
      fromResult === "unavailable" || code === "NOT_AVAILABLE"
        ? "unavailable"
        : code === "NOT_CONFIGURED"
          ? "not_configured"
          : input.status === "succeeded"
            ? "succeeded"
            : input.status === "failed"
              ? "failed"
              : "pending";

    const {
      transcript_text: _omitText,
      extracted_text_preview: _omitPreview,
      ...safeMeta
    } = (input.result ?? {}) as Record<string, unknown>;

    const { data: existingMeeting } = await supabase
      .from("meetings")
      .select("provider_meta")
      .eq("id", meetingId)
      .maybeSingle();
    const existingMeta =
      existingMeeting &&
      typeof (existingMeeting as { provider_meta?: unknown }).provider_meta ===
        "object" &&
      (existingMeeting as { provider_meta: Record<string, unknown> })
        .provider_meta
        ? (existingMeeting as { provider_meta: Record<string, unknown> })
            .provider_meta
        : {};

    await supabase
      .from("meetings")
      .update({
        auto_fetch_status: autoFetchStatus,
        transcript_status:
          autoFetchStatus === "succeeded"
            ? "available"
            : autoFetchStatus === "not_configured" ||
                autoFetchStatus === "unavailable"
              ? "none"
              : autoFetchStatus === "failed"
                ? "failed"
                : "pending",
        provider_meta: {
          ...existingMeta,
          ...safeMeta,
          last_fetch_note: input.result?.note ?? input.error?.message ?? null,
          last_fetch_at: new Date().toISOString(),
        },
      })
      .eq("id", meetingId);

    const transcriptText = input.result?.transcript_text as string | undefined;
    if (
      input.status === "succeeded" &&
      transcriptText &&
      transcriptText.trim().length > 0
    ) {
      const provider = input.eventType.includes("zoom")
        ? "zoom"
        : input.eventType.includes("teams")
          ? "teams"
          : "google_meet";

      const { ingestProviderTranscriptText } = await import(
        "@/services/transcripts/transcriptService"
      );
      const ingested = await ingestProviderTranscriptText({
        meetingId,
        clientId: input.clientId ?? null,
        provider,
        fileName:
          (input.result?.file_name as string | undefined) ||
          "meet-transcript.txt",
        text: transcriptText,
        driveFileId:
          (input.result?.drive_file_id as string | undefined) ?? null,
      }).catch(() => undefined);

      // Design concepts now come from Meet *notes* (workflow 53), not paid transcripts.
    }
  }
}
