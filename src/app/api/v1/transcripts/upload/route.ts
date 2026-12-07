import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { AppError } from "@/lib/errors";
import { TRANSCRIPT_MAX_BYTES } from "@/lib/transcripts/formats";
import { ingestManualTranscript } from "@/services/transcripts/transcriptService";

/**
 * Manual transcript intake. Prefer raw body + metadata headers to avoid
 * buffering multipart twice; also accepts multipart form-data.
 */
export async function POST(request: Request) {
  try {
    const session = await requireAgencySession();
    const contentType = request.headers.get("content-type") ?? "";

    let fileName: string;
    let mimeType: string | null;
    let bytes: Uint8Array;
    let clientId: string | null = null;
    let projectId: string | null = null;
    let meetingId: string | null = null;
    let meetingTitle: string | null = null;
    let meetingAt: string | null = null;
    let participants: Array<{
      email?: string | null;
      name?: string | null;
    }> = [];

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        throw new AppError("BAD_REQUEST", "file field is required.");
      }
      if (file.size > TRANSCRIPT_MAX_BYTES) {
        throw new AppError("BAD_REQUEST", "File too large.");
      }
      fileName = file.name;
      mimeType = file.type || null;
      bytes = new Uint8Array(await file.arrayBuffer());
      clientId = (form.get("clientId") as string | null) || null;
      projectId = (form.get("projectId") as string | null) || null;
      meetingId = (form.get("meetingId") as string | null) || null;
      meetingTitle = (form.get("meetingTitle") as string | null) || null;
      meetingAt = (form.get("meetingAt") as string | null) || null;
      const participantsRaw = form.get("participants");
      if (typeof participantsRaw === "string" && participantsRaw.trim()) {
        participants = JSON.parse(participantsRaw) as typeof participants;
      }
    } else {
      fileName =
        request.headers.get("x-aiwp-file-name") ||
        new URL(request.url).searchParams.get("fileName") ||
        "";
      if (!fileName) {
        throw new AppError("BAD_REQUEST", "x-aiwp-file-name required.");
      }
      mimeType = request.headers.get("content-type");
      const buf = new Uint8Array(await request.arrayBuffer());
      if (buf.byteLength > TRANSCRIPT_MAX_BYTES) {
        throw new AppError("BAD_REQUEST", "File too large.");
      }
      bytes = buf;
      clientId = request.headers.get("x-aiwp-client-id");
      projectId = request.headers.get("x-aiwp-project-id");
      meetingId = request.headers.get("x-aiwp-meeting-id");
      meetingTitle = request.headers.get("x-aiwp-meeting-title");
      meetingAt = request.headers.get("x-aiwp-meeting-at");
      const participantsHeader = request.headers.get("x-aiwp-participants");
      if (participantsHeader) {
        participants = JSON.parse(participantsHeader) as typeof participants;
      }
    }

    const result = await ingestManualTranscript({
      actor: session,
      fileName,
      mimeType,
      bytes,
      clientId,
      projectId,
      meetingId,
      meetingTitle,
      meetingAt,
      participants,
    });

    return jsonOk(result, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    return jsonError(error);
  }
}
