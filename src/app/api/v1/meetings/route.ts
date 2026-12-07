import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import {
  createMeetingBodySchema,
  listMeetingsQuerySchema,
} from "@/lib/transcripts/schemas";
import { createMeeting, listMeetings } from "@/services/transcripts/meetingService";

export async function GET(request: Request) {
  try {
    await requireAgencySession();
    const url = new URL(request.url);
    const query = listMeetingsQuerySchema.parse({
      q: url.searchParams.get("q") ?? undefined,
      clientId: url.searchParams.get("clientId") ?? undefined,
      provider: url.searchParams.get("provider") ?? undefined,
      processingStatus: url.searchParams.get("processingStatus") ?? undefined,
      unassignedOnly: url.searchParams.get("unassignedOnly") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    return jsonOk(await listMeetings(query));
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAgencySession();
    const body = createMeetingBodySchema.parse(await request.json());
    const meeting = await createMeeting({
      actor: session,
      title: body.title,
      clientId: body.clientId,
      projectId: body.projectId,
      provider: body.provider,
      externalMeetingId: body.externalMeetingId,
      meetingAt: body.meetingAt,
      participants: body.participants,
    });
    return jsonOk({ meeting }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
