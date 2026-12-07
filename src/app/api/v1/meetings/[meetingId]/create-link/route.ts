import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { requestProviderMeetingLink } from "@/services/transcripts/meetingService";

type Params = { params: Promise<{ meetingId: string }> };

export async function POST(_request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { meetingId } = await params;
    const meeting = await requestProviderMeetingLink({
      actor: session,
      meetingId,
    });
    return jsonOk({ meeting });
  } catch (error) {
    return jsonError(error);
  }
}
