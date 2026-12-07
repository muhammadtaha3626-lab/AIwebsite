import "server-only";

import { AppError } from "@/lib/errors";
import {
  AUTO_FETCH_BATCH_LIMIT,
  AUTO_FETCH_GRACE_MS,
  isEligibleForAutoFetch,
} from "@/lib/transcripts/autoFetchEligibility";
import { getSupabaseServiceClient } from "@/lib/supabase/server";
import {
  requestMeetingTranscriptFetchAsSystem,
  requestMeetNotesDesign,
} from "./meetingService";

export {
  AUTO_FETCH_BATCH_LIMIT,
  AUTO_FETCH_GRACE_MS,
  AUTO_FETCH_MAX_ATTEMPTS,
  isEligibleForAutoFetch,
  type AutoFetchCandidate,
} from "@/lib/transcripts/autoFetchEligibility";

/**
 * Finds due Zoom/Meet meetings.
 * - Google Meet → notes → design concept (workflow 53; no paid transcript).
 * - Zoom → existing transcript fetch path.
 */
export async function runAutoFetchTranscriptPoller(input?: {
  limit?: number;
  nowMs?: number;
}) {
  const supabase = getSupabaseServiceClient();
  const limit = input?.limit ?? AUTO_FETCH_BATCH_LIMIT;
  const nowMs = input?.nowMs ?? Date.now();
  const cutoffIso = new Date(nowMs - AUTO_FETCH_GRACE_MS).toISOString();

  const { data, error } = await supabase
    .from("meetings")
    .select(
      "id, source, scheduled_at, auto_fetch_status, provider_meta, join_url, external_meeting_id, status",
    )
    .in("source", ["zoom", "google_meet"])
    .in("auto_fetch_status", ["idle", "unavailable"])
    .neq("status", "cancelled")
    .not("scheduled_at", "is", null)
    .lte("scheduled_at", cutoffIso)
    .or("join_url.not.is.null,external_meeting_id.not.is.null")
    .order("scheduled_at", { ascending: true })
    .limit(limit * 3);

  if (error) {
    throw new AppError("INTERNAL", "Failed to list meetings for auto-fetch.", {
      cause: error,
    });
  }

  const rows = (data ?? []) as Array<{
    id: string;
    source: string;
    scheduled_at: string | null;
    auto_fetch_status: string;
    provider_meta: Record<string, unknown> | null;
    join_url: string | null;
    external_meeting_id: string | null;
    status: string;
  }>;

  const eligible = rows
    .map((row) => ({
      id: row.id,
      source: row.source,
      scheduled_at: row.scheduled_at,
      auto_fetch_status: row.auto_fetch_status,
      provider_meta:
        row.provider_meta && typeof row.provider_meta === "object"
          ? row.provider_meta
          : {},
    }))
    .filter((m) => isEligibleForAutoFetch(m, nowMs))
    .slice(0, limit);

  const results: Array<{
    meetingId: string;
    accepted: boolean;
    blocked: boolean;
    reason: string;
  }> = [];

  for (const meeting of eligible) {
    try {
      if (meeting.source === "google_meet") {
        const out = await requestMeetNotesDesign({
          actor: null,
          meetingId: meeting.id,
        });
        results.push({
          meetingId: meeting.id,
          accepted: out.accepted,
          blocked: !out.triggered && !out.accepted,
          reason: out.reason,
        });
      } else {
        const out = await requestMeetingTranscriptFetchAsSystem(meeting.id);
        results.push({
          meetingId: meeting.id,
          accepted: out.accepted,
          blocked: out.blocked,
          reason: out.reason,
        });
      }
    } catch (err) {
      results.push({
        meetingId: meeting.id,
        accepted: false,
        blocked: true,
        reason: err instanceof Error ? err.message : "auto-fetch failed",
      });
    }
  }

  return {
    scanned: rows.length,
    triggered: results.filter((r) => r.accepted).length,
    results,
  };
}
