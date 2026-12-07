import "server-only";

import { createHash } from "node:crypto";
import { AppError } from "@/lib/errors";
import {
  TRANSCRIPT_MAX_BYTES,
  isSupportedTranscriptFile,
  validateTranscriptContent,
  type TranscriptExtension,
} from "@/lib/transcripts/formats";
import { matchClientsFromParticipants } from "@/lib/transcripts/matching";
import { isN8nConfigured, N8N_WEBHOOK_PATHS } from "@/lib/n8n/config";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import {
  streamUploadToN8n,
  streamUploadToN8nAsSystem,
} from "@/services/drive/driveFileService";
import type { SessionUser } from "@/lib/auth/session";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";

export type TranscriptRow = {
  id: string;
  client_id: string | null;
  project_id: string | null;
  meeting_id: string | null;
  source: string;
  external_ref: string | null;
  original_drive_file_id: string | null;
  storage_path: string | null;
  content_hash: string | null;
  captured_at: string | null;
  status: string;
  file_name: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  format: string | null;
  extracted_text_path: string | null;
  extracted_text_preview: string | null;
  client_file_id: string | null;
  processing_status: string;
  duplicate_of_transcript_id: string | null;
  participants: unknown;
  match_confidence: string | null;
  match_rationale: Record<string, unknown>;
  original_preserved: boolean;
  created_at: string;
};

async function requireUserSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function listTranscripts(input: {
  clientId?: string;
  meetingId?: string;
  status?: string;
  page: number;
  pageSize: number;
}) {
  const supabase = await requireUserSupabase();
  const from = (input.page - 1) * input.pageSize;
  const to = from + input.pageSize - 1;

  let query = supabase
    .from("transcripts")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (input.clientId) query = query.eq("client_id", input.clientId);
  if (input.meetingId) query = query.eq("meeting_id", input.meetingId);
  if (input.status) query = query.eq("status", input.status);

  const { data, error, count } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list transcripts.", { cause: error });
  }
  return {
    items: (data ?? []) as TranscriptRow[],
    total: count ?? 0,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function getTranscript(transcriptId: string) {
  const supabase = await requireUserSupabase();
  const { data, error } = await supabase
    .from("transcripts")
    .select("*")
    .eq("id", transcriptId)
    .maybeSingle();
  if (error) {
    throw new AppError("INTERNAL", "Failed to load transcript.", { cause: error });
  }
  if (!data) throw new AppError("NOT_FOUND", "Transcript not found.");
  return data as TranscriptRow;
}

export async function ingestManualTranscript(input: {
  actor: SessionUser;
  fileName: string;
  mimeType?: string | null;
  bytes: Uint8Array;
  clientId?: string | null;
  projectId?: string | null;
  meetingId?: string | null;
  meetingTitle?: string | null;
  meetingAt?: string | null;
  participants?: Array<{
    email?: string | null;
    name?: string | null;
    externalId?: string | null;
  }>;
}) {
  if (input.bytes.byteLength > TRANSCRIPT_MAX_BYTES) {
    throw new AppError("BAD_REQUEST", `File exceeds ${TRANSCRIPT_MAX_BYTES} bytes.`);
  }

  const formatCheck = isSupportedTranscriptFile(input.fileName, input.mimeType);
  if (!formatCheck.ok) {
    throw new AppError("BAD_REQUEST", formatCheck.reason);
  }
  const format: TranscriptExtension = formatCheck.format;

  const contentCheck = validateTranscriptContent({
    format,
    bytes: input.bytes,
  });
  if (!contentCheck.ok) {
    throw new AppError("BAD_REQUEST", contentCheck.reason);
  }

  const contentHash = sha256Hex(input.bytes);
  const supabase = await requireUserSupabase();

  const { data: duplicate } = await supabase
    .from("transcripts")
    .select("id, client_id, status, processing_status")
    .eq("content_hash", contentHash)
    .maybeSingle();

  if (duplicate) {
    const dup = duplicate as {
      id: string;
      client_id: string | null;
      status: string;
      processing_status: string;
    };
    return {
      duplicate: true as const,
      transcript: await getTranscript(dup.id),
      message: "Duplicate transcript detected; original preserved.",
    };
  }

  const participants = input.participants ?? [];
  let clientId = input.clientId ?? null;
  let matchConfidence: "exact" | "ambiguous" | "unmatched" | "manual" = "manual";
  let matchRationale: Record<string, unknown> = {
    note: "Client provided on manual upload.",
  };

  if (!clientId && participants.some((p) => p.email)) {
    const { data: clients } = await supabase
      .from("clients")
      .select("id, email, email_normalized, display_name")
      .eq("status", "active");

    const match = matchClientsFromParticipants(
      participants,
      (clients ?? []) as Array<{
        id: string;
        email: string;
        email_normalized: string;
        display_name: string | null;
      }>,
    );

    if (match.confidence === "exact") {
      clientId = match.clientId;
      matchConfidence = "exact";
      matchRationale = match.rationale;
    } else if (match.confidence === "ambiguous") {
      matchConfidence = "ambiguous";
      matchRationale = match.rationale;
    } else {
      matchConfidence = "unmatched";
      matchRationale = match.rationale;
    }
  } else if (!clientId) {
    matchConfidence = "unmatched";
    matchRationale = {
      note: "No clientId and no verified participant emails to match. Title was not used.",
      titleIgnored: true,
    };
  }

  let meetingId = input.meetingId ?? null;
  if (!meetingId) {
    const { data: meeting, error: meetingError } = await supabase
      .from("meetings")
      .insert({
        client_id: clientId,
        project_id: input.projectId ?? null,
        title: input.meetingTitle?.trim() || input.fileName,
        source: "manual",
        meeting_at: input.meetingAt ?? new Date().toISOString(),
        scheduled_at: input.meetingAt ?? new Date().toISOString(),
        participants,
        status: "completed",
        transcript_status: "pending",
        processing_status: clientId ? "queued" : "needs_assignment",
      })
      .select("id")
      .single();

    if (meetingError || !meeting) {
      throw new AppError("INTERNAL", "Failed to create meeting record.", {
        cause: meetingError,
      });
    }
    meetingId = (meeting as { id: string }).id;
  }

  const needsReview =
    !clientId ||
    matchConfidence === "ambiguous" ||
    matchConfidence === "unmatched";

  const { data: transcript, error: transcriptError } = await supabase
    .from("transcripts")
    .insert({
      client_id: clientId,
      project_id: input.projectId ?? null,
      meeting_id: meetingId,
      source: "manual",
      file_name: input.fileName,
      mime_type: input.mimeType ?? null,
      size_bytes: input.bytes.byteLength,
      format,
      content_hash: contentHash,
      captured_at: new Date().toISOString(),
      status: needsReview ? "needs_review" : "stored",
      processing_status: "queued",
      extracted_text_preview: contentCheck.textPreview ?? null,
      participants,
      match_confidence: matchConfidence,
      match_rationale: matchRationale,
      original_preserved: true,
    })
    .select("*")
    .single();

  if (transcriptError || !transcript) {
    if ((transcriptError as { code?: string } | null)?.code === "23505") {
      throw new AppError("CONFLICT", "Duplicate transcript detected.");
    }
    throw new AppError("INTERNAL", "Failed to create transcript.", {
      cause: transcriptError,
    });
  }

  const row = transcript as TranscriptRow;

  if (needsReview) {
    await supabase.from("manual_review_queue").insert({
      kind: "transcript_assignment",
      status: "open",
      client_id: clientId,
      project_id: input.projectId ?? null,
      meeting_id: meetingId,
      transcript_id: row.id,
      provider: "manual",
      title: input.meetingTitle || input.fileName,
      reason:
        matchConfidence === "ambiguous"
          ? "Multiple client matches from participant emails"
          : "Client identity ambiguous or missing",
      payload: {
        match_confidence: matchConfidence,
        match_rationale: matchRationale,
        participants,
      },
    });
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: clientId,
    action: "transcript.manual_ingest",
    resource_type: "transcripts",
    resource_id: row.id,
    metadata: {
      content_hash: contentHash,
      needs_review: needsReview,
      match_confidence: matchConfidence,
    },
  });

  // Store original in Drive when client is known; otherwise queue until assignment.
  let driveUpload:
    | { status: string; clientFileId?: string }
    | undefined;

  if (clientId && isN8nConfigured()) {
    try {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(input.bytes);
          controller.close();
        },
      });
      const uploaded = await streamUploadToN8n({
        clientId,
        actor: input.actor,
        fileName: input.fileName,
        mimeType: input.mimeType ?? undefined,
        sizeBytes: input.bytes.byteLength,
        folderKey: "meeting_transcripts",
        projectId: input.projectId,
        purpose: "transcript",
        versionRef: row.id,
        body: stream,
        contentType: input.mimeType ?? "application/octet-stream",
        contentLength: String(input.bytes.byteLength),
      });

      driveUpload = {
        status: uploaded.status,
        clientFileId: uploaded.file.id,
      };

      await supabase
        .from("transcripts")
        .update({
          client_file_id: uploaded.file.id,
          processing_status:
            uploaded.status === "not_configured" ? "queued" : "uploading",
          original_drive_file_id: uploaded.file.drive_file_id,
        })
        .eq("id", row.id);
    } catch (error) {
      await supabase
        .from("transcripts")
        .update({
          processing_status: "failed",
          match_rationale: {
            ...matchRationale,
            drive_error:
              error instanceof Error ? error.message : "drive upload failed",
          },
        })
        .eq("id", row.id);
    }
  }

  if (isN8nConfigured()) {
    await triggerWorkflowAsync({
      eventType: "transcript.manual_intake",
      clientId,
      projectId: input.projectId,
      idempotencyKey: `transcript-manual:${row.id}`,
      workflowPath: N8N_WEBHOOK_PATHS.transcriptManualIntake,
      payload: {
        transcript_id: row.id,
        meeting_id: meetingId,
        content_hash: contentHash,
        format,
        file_name: input.fileName,
        needs_review: needsReview,
        client_file_id: driveUpload?.clientFileId ?? null,
      },
    }).catch(async () => {
      // Intake record already persisted; mark processing failed without rolling back original.
      await supabase
        .from("transcripts")
        .update({ processing_status: "failed" })
        .eq("id", row.id);
    });

    if (!needsReview && clientId) {
      await triggerWorkflowAsync({
        eventType: "transcript.normalise",
        clientId,
        projectId: input.projectId,
        idempotencyKey: `transcript-normalise:${row.id}`,
        workflowPath: N8N_WEBHOOK_PATHS.transcriptNormalise,
        payload: {
          transcript_id: row.id,
          format,
          content_hash: contentHash,
        },
      }).catch(() => undefined);
    }
  }

  return {
    duplicate: false as const,
    transcript: await getTranscript(row.id),
    needsReview,
    driveUpload,
  };
}

/**
 * Ingest a provider-fetched transcript body (e.g. Meet Doc export from n8n).
 * Idempotent on content_hash. Does not require an agency session actor.
 */
export async function ingestProviderTranscriptText(input: {
  meetingId: string;
  clientId?: string | null;
  provider: "google_meet" | "zoom" | "teams";
  fileName: string;
  text: string;
  driveFileId?: string | null;
}) {
  const supabase = getSupabaseServiceClient();
  const bytes = new TextEncoder().encode(input.text);
  const contentHash = sha256Hex(bytes);

  const { data: existing } = await supabase
    .from("transcripts")
    .select("id")
    .eq("content_hash", contentHash)
    .maybeSingle();
  if (existing) {
    await supabase
      .from("meetings")
      .update({
        transcript_status: "available",
        processing_status: "normalised",
        auto_fetch_status: "succeeded",
      })
      .eq("id", input.meetingId);
    return { duplicate: true as const, transcriptId: (existing as { id: string }).id };
  }

  const { data: meeting } = await supabase
    .from("meetings")
    .select("client_id, project_id, title")
    .eq("id", input.meetingId)
    .maybeSingle();
  const meetingRow = meeting as {
    client_id: string | null;
    project_id: string | null;
    title: string | null;
  } | null;
  const clientId = input.clientId ?? meetingRow?.client_id ?? null;

  const matchRationale: Record<string, unknown> = {
    note: "Ingested from provider fetch callback",
    provider: input.provider,
    provider_source_file_id: input.driveFileId ?? null,
  };

  const { data: transcript, error } = await supabase
    .from("transcripts")
    .insert({
      client_id: clientId,
      project_id: meetingRow?.project_id ?? null,
      meeting_id: input.meetingId,
      source: input.provider,
      file_name: input.fileName,
      mime_type: "text/plain",
      size_bytes: bytes.byteLength,
      format: "txt",
      content_hash: contentHash,
      captured_at: new Date().toISOString(),
      status: clientId ? "stored" : "needs_review",
      processing_status: "ready",
      extracted_text_preview: input.text.slice(0, 2000),
      // Client-folder Drive id is set after upload; provider source id stays in rationale.
      original_drive_file_id: null,
      original_preserved: true,
      match_confidence: clientId ? "provided" : "unmatched",
      match_rationale: matchRationale,
    })
    .select("id")
    .single();

  if (error || !transcript) {
    if ((error as { code?: string } | null)?.code === "23505") {
      return { duplicate: true as const, transcriptId: null };
    }
    throw new AppError("INTERNAL", "Failed to ingest provider transcript.", {
      cause: error,
    });
  }

  const transcriptId = (transcript as { id: string }).id;

  await supabase
    .from("meetings")
    .update({
      transcript_status: "available",
      processing_status: "normalised",
      auto_fetch_status: "succeeded",
    })
    .eq("id", input.meetingId);

  if (!clientId) {
    await supabase.from("manual_review_queue").insert({
      kind: "transcript_assignment",
      status: "open",
      meeting_id: input.meetingId,
      transcript_id: transcriptId,
      provider: input.provider,
      title: meetingRow?.title || input.fileName,
      reason: "Provider transcript fetched without assigned client",
      payload: { provider: input.provider },
    });
    return { duplicate: false as const, transcriptId };
  }

  // Immutable original into client Drive meeting_transcripts (same path as manual).
  let driveUpload:
    | { status: string; clientFileId?: string }
    | undefined;

  if (isN8nConfigured()) {
    try {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        },
      });
      const uploaded = await streamUploadToN8nAsSystem({
        clientId,
        fileName: input.fileName,
        mimeType: "text/plain",
        sizeBytes: bytes.byteLength,
        folderKey: "meeting_transcripts",
        projectId: meetingRow?.project_id ?? null,
        purpose: "transcript",
        versionRef: transcriptId,
        body: stream,
        contentType: "text/plain",
        contentLength: String(bytes.byteLength),
      });

      driveUpload = {
        status: uploaded.status,
        clientFileId: uploaded.file.id,
      };

      await supabase
        .from("transcripts")
        .update({
          client_file_id: uploaded.file.id,
          processing_status:
            uploaded.status === "not_configured" ? "queued" : "uploading",
          original_drive_file_id: uploaded.file.drive_file_id,
          original_preserved: true,
        })
        .eq("id", transcriptId);
    } catch (driveError) {
      await supabase
        .from("transcripts")
        .update({
          processing_status: "failed",
          match_rationale: {
            ...matchRationale,
            drive_error:
              driveError instanceof Error
                ? driveError.message
                : "drive upload failed",
          },
        })
        .eq("id", transcriptId);
    }
  }

  if (isN8nConfigured() && driveUpload?.clientFileId) {
    await triggerWorkflowAsync({
      eventType: "transcript.normalise",
      clientId,
      projectId: meetingRow?.project_id ?? null,
      idempotencyKey: `transcript-normalise:${transcriptId}`,
      workflowPath: N8N_WEBHOOK_PATHS.transcriptNormalise,
      payload: {
        transcript_id: transcriptId,
        format: "txt",
        content_hash: contentHash,
        client_file_id: driveUpload.clientFileId,
      },
    }).catch(() => undefined);
  }

  return {
    duplicate: false as const,
    transcriptId,
    driveUpload,
  };
}

export async function applyTranscriptWorkflowCallback(input: {
  eventType: string;
  clientId?: string | null;
  status: "succeeded" | "failed" | "running";
  result?: Record<string, unknown>;
  error?: { message: string; code?: string } | null;
}) {
  const supabase = getSupabaseServiceClient();
  const transcriptId = input.result?.transcript_id as string | undefined;
  if (!transcriptId) return;

  if (input.eventType === "transcript.normalise") {
    if (input.status === "running") {
      await supabase
        .from("transcripts")
        .update({ processing_status: "normalising" })
        .eq("id", transcriptId);
      return;
    }
    if (input.status === "failed") {
      await supabase
        .from("transcripts")
        .update({
          processing_status: "failed",
          match_rationale: {
            error: input.error ?? { message: "normalisation failed" },
          },
        })
        .eq("id", transcriptId);
      return;
    }
    await supabase
      .from("transcripts")
      .update({
        processing_status: "ready",
        status: "processed",
        extracted_text_path:
          (input.result?.extracted_text_path as string | undefined) ?? null,
        extracted_text_preview:
          (input.result?.extracted_text_preview as string | undefined) ?? null,
        original_drive_file_id:
          (input.result?.original_drive_file_id as string | undefined) ??
          undefined,
      })
      .eq("id", transcriptId);

    const meetingId = input.result?.meeting_id as string | undefined;
    if (meetingId) {
      await supabase
        .from("meetings")
        .update({
          transcript_status: "available",
          processing_status: "normalised",
        })
        .eq("id", meetingId);
    }

    // Phase 9: kick off requirement analysis when client + project are resolved.
    const { data: trow } = await supabase
      .from("transcripts")
      .select("client_id, project_id")
      .eq("id", transcriptId)
      .maybeSingle();
    const linked = trow as {
      client_id: string | null;
      project_id: string | null;
    } | null;
    if (linked?.client_id && linked.project_id) {
      const { startRequirementAnalysis } = await import(
        "@/services/requirements/requirementService"
      );
      await startRequirementAnalysis({
        clientId: linked.client_id,
        projectId: linked.project_id,
        transcriptId,
      }).catch(() => undefined);
    }
    return;
  }

  if (input.eventType.startsWith("transcript.")) {
    if (input.status === "failed") {
      await supabase
        .from("transcripts")
        .update({ processing_status: "failed" })
        .eq("id", transcriptId);
    } else if (input.status === "running") {
      await supabase
        .from("transcripts")
        .update({ processing_status: "queued" })
        .eq("id", transcriptId);
    } else if (input.status === "succeeded") {
      await supabase
        .from("transcripts")
        .update({
          processing_status: "ready",
          original_drive_file_id:
            (input.result?.original_drive_file_id as string | undefined) ??
            undefined,
          client_file_id:
            (input.result?.client_file_id as string | undefined) ?? undefined,
        })
        .eq("id", transcriptId);
    }
  }
}
