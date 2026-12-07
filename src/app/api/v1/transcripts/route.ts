import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { listTranscriptsQuerySchema } from "@/lib/transcripts/schemas";
import { listTranscripts } from "@/services/transcripts/transcriptService";

export async function GET(request: Request) {
  try {
    await requireAgencySession();
    const url = new URL(request.url);
    const query = listTranscriptsQuerySchema.parse({
      clientId: url.searchParams.get("clientId") ?? undefined,
      meetingId: url.searchParams.get("meetingId") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    return jsonOk(await listTranscripts(query));
  } catch (error) {
    return jsonError(error);
  }
}
