export const AUTO_FETCH_GRACE_MS = 20 * 60 * 1000;
export const AUTO_FETCH_MAX_ATTEMPTS = 6;
export const AUTO_FETCH_BATCH_LIMIT = 20;

export type AutoFetchCandidate = {
  id: string;
  source: string;
  scheduled_at: string | null;
  auto_fetch_status: string;
  provider_meta: Record<string, unknown>;
};

export function isEligibleForAutoFetch(
  meeting: AutoFetchCandidate,
  nowMs: number = Date.now(),
  options?: {
    graceMs?: number;
    maxAttempts?: number;
  },
): boolean {
  if (meeting.source !== "zoom" && meeting.source !== "google_meet") {
    return false;
  }
  if (
    meeting.auto_fetch_status !== "idle" &&
    meeting.auto_fetch_status !== "unavailable"
  ) {
    return false;
  }
  if (!meeting.scheduled_at) return false;
  const scheduledMs = Date.parse(meeting.scheduled_at);
  if (!Number.isFinite(scheduledMs)) return false;
  const graceMs = options?.graceMs ?? AUTO_FETCH_GRACE_MS;
  if (nowMs < scheduledMs + graceMs) return false;

  const attempts = Number(meeting.provider_meta?.auto_fetch_attempts ?? 0);
  const maxAttempts = options?.maxAttempts ?? AUTO_FETCH_MAX_ATTEMPTS;
  if (attempts >= maxAttempts) return false;

  return true;
}
