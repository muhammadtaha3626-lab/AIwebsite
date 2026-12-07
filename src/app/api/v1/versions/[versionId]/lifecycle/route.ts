import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { transitionLifecycle } from "@/services/qa/qaService";

type Params = { params: Promise<{ versionId: string }> };

const bodySchema = z.object({
  status: z.enum([
    "agency_review",
    "client_review",
    "client_approved",
    "ready_to_publish",
  ]),
});

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { versionId } = await params;
    const body = bodySchema.parse(await request.json());
    return jsonOk(
      await transitionLifecycle({
        versionId,
        status: body.status,
        actor: session,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
