import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { resolveReviewBodySchema } from "@/lib/transcripts/schemas";
import { resolveReviewItem } from "@/services/transcripts/reviewQueueService";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { id } = await params;
    const body = resolveReviewBodySchema.parse(await request.json());
    const item = await resolveReviewItem({
      queueId: id,
      clientId: body.clientId,
      projectId: body.projectId,
      notes: body.notes,
      actor: session,
    });
    return jsonOk({ item });
  } catch (error) {
    return jsonError(error);
  }
}
