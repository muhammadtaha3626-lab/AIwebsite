import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getMeeting } from "@/services/transcripts/meetingService";

type Params = { params: Promise<{ meetingId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { meetingId } = await params;
    return jsonOk({ meeting: await getMeeting(meetingId) });
  } catch (error) {
    return jsonError(error);
  }
}
