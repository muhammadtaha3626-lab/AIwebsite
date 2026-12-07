import { jsonError, jsonOk } from "@/lib/api/response";
import { AppError } from "@/lib/errors";
import { runAutoFetchTranscriptPoller } from "@/services/transcripts/autoFetchService";

/**
 * Signed/cron entry for post-meeting transcript auto-fetch.
 * Auth: Authorization: Bearer $AIWP_CRON_SECRET (or x-aiwp-cron-secret).
 */
export async function POST(request: Request) {
  try {
    const secret = process.env.AIWP_CRON_SECRET?.trim();
    if (!secret) {
      throw new AppError(
        "NOT_CONFIGURED",
        "AIWP_CRON_SECRET is not_configured.",
      );
    }

    const auth = request.headers.get("authorization") ?? "";
    const headerSecret = request.headers.get("x-aiwp-cron-secret") ?? "";
    const bearer =
      auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
    if (bearer !== secret && headerSecret !== secret) {
      throw new AppError("UNAUTHORIZED", "Invalid cron secret.");
    }

    const result = await runAutoFetchTranscriptPoller();
    return jsonOk(result);
  } catch (error) {
    return jsonError(error);
  }
}
