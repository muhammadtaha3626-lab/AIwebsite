import "server-only";

import { AppError } from "@/lib/errors";
import { matchClientsFromParticipants } from "@/lib/transcripts/matching";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import { getSupabaseServiceClient } from "@/lib/supabase/server";
export type TranscriptProvider = "google_meet" | "zoom" | "teams";

function workflowPathFor(provider: TranscriptProvider) {
  switch (provider) {
    case "google_meet":
      return N8N_WEBHOOK_PATHS.transcriptGoogleMeet;
    case "zoom":
      return N8N_WEBHOOK_PATHS.transcriptZoom;
    case "teams":
      return N8N_WEBHOOK_PATHS.transcriptTeams;
  }
}

function integrationKeyFor(provider: TranscriptProvider) {
  switch (provider) {
    case "google_meet":
      return "google_meet_transcripts";
    case "zoom":
      return "zoom_transcripts";
    case "teams":
      return "teams_transcripts";
  }
}

/**
 * Provider webhook intake. Refuses to claim automatic retrieval when
 * integration status is not_configured / unverified.
 */
export async function handleProviderTranscriptEvent(input: {
  provider: TranscriptProvider;
  externalMeetingId: string;
  title?: string | null;
  meetingAt?: string | null;
  participants: Array<{
    email?: string | null;
    name?: string | null;
    externalId?: string | null;
  }>;
  transcriptAvailable: boolean;
  externalTranscriptRef?: string | null;
}) {
  const supabase = getSupabaseServiceClient();
  const { data: integrationRow } = await supabase
    .from("integration_settings")
    .select("status")
    .eq("integration_key", integrationKeyFor(input.provider))
    .maybeSingle();

  const integrationStatus =
    (integrationRow as { status?: string } | null)?.status ?? "not_configured";

  if (integrationStatus !== "configured") {
    throw new AppError(
      "NOT_CONFIGURED",
      `${input.provider} automatic transcripts are not_configured. Permissions and consent must be live-verified first.`,
      { details: { status: integrationStatus } },
    );
  }

  async function upsertProviderMeeting(fields: Record<string, unknown>) {
    const { data: existing } = await supabase
      .from("meetings")
      .select("id")
      .eq("source", input.provider)
      .eq("external_meeting_id", input.externalMeetingId)
      .maybeSingle();

    if (existing) {
      const { data, error } = await supabase
        .from("meetings")
        .update(fields)
        .eq("id", (existing as { id: string }).id)
        .select("*")
        .single();
      if (error || !data) {
        throw new AppError("INTERNAL", "Failed to update provider meeting.", {
          cause: error,
        });
      }
      return data as { id: string };
    }

    const { data, error } = await supabase
      .from("meetings")
      .insert({
        source: input.provider,
        external_meeting_id: input.externalMeetingId,
        ...fields,
      })
      .select("*")
      .single();
    if (error || !data) {
      throw new AppError("INTERNAL", "Failed to create provider meeting.", {
        cause: error,
      });
    }
    return data as { id: string };
  }

  // Do not assume every meeting generates a transcript.
  if (!input.transcriptAvailable) {
    const meeting = await upsertProviderMeeting({
      title: input.title || `${input.provider} meeting`,
      meeting_at: input.meetingAt ?? null,
      scheduled_at: input.meetingAt ?? null,
      participants: input.participants,
      status: "completed",
      transcript_status: "missing",
      processing_status: "not_started",
      client_id: null,
    });

    return {
      accepted: true,
      transcriptAvailable: false,
      meetingId: meeting.id,
      note: "Meeting recorded without transcript — provider reported none.",
    };
  }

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

  const clientId = match.confidence === "exact" ? match.clientId : null;
  const needsAssignment = match.confidence !== "exact";

  const meetingRow = await upsertProviderMeeting({
    title: input.title || `${input.provider} meeting`,
    meeting_at: input.meetingAt ?? null,
    scheduled_at: input.meetingAt ?? null,
    participants: input.participants,
    status: "completed",
    transcript_status: "pending",
    processing_status: needsAssignment ? "needs_assignment" : "queued",
    client_id: clientId,
  });

  if (needsAssignment) {
    await supabase.from("manual_review_queue").insert({
      kind: "meeting_assignment",
      status: "open",
      meeting_id: meetingRow.id,
      client_id: clientId,
      provider: input.provider,
      title: input.title || `${input.provider} meeting`,
      reason:
        match.confidence === "ambiguous"
          ? "Multiple clients matched verified participant emails"
          : "No verified participant email matched a known client (title ignored)",
      payload: { match, participants: input.participants },
    });
  }

  if (!isN8nConfigured()) {
    return {
      accepted: true,
      meetingId: meetingRow.id,
      needsAssignment,
      n8n: "not_configured",
    };
  }

  const trigger = await triggerWorkflowAsync({
    eventType: `transcript.provider.${input.provider}`,
    clientId,
    idempotencyKey: `transcript-${input.provider}:${input.externalMeetingId}`,
    workflowPath: workflowPathFor(input.provider),
    payload: {
      meeting_id: meetingRow.id,
      external_meeting_id: input.externalMeetingId,
      external_transcript_ref: input.externalTranscriptRef ?? null,
      participants: input.participants,
      needs_assignment: needsAssignment,
      // Title included for display only — not used for identity matching.
      title_display_only: input.title ?? null,
    },
  });

  return {
    accepted: true,
    meetingId: meetingRow.id,
    needsAssignment,
    workflowRunId:
      "workflowRunId" in trigger ? trigger.workflowRunId : undefined,
  };
}
