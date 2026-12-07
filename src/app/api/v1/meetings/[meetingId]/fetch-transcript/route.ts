import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { requestMeetingTranscriptFetch } from "@/services/transcripts/meetingService";

type Params = { params: Promise<{ meetingId: string }> };

export async function POST(_request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { meetingId } = await params;
    const result = await requestMeetingTranscriptFetch({
      actor: session,
      meetingId,
    });
    return jsonOk(result);
  } catch (error) {
    return jsonError(error);
  }
}