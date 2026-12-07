import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { rejectRequirementBodySchema } from "@/lib/requirements/schemas";
import { rejectRequirementVersion } from "@/services/requirements/requirementService";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { id } = await params;
    const body = rejectRequirementBodySchema.parse(await request.json().catch(() => ({})));
    const version = await rejectRequirementVersion({
      versionId: id,
      actor: session,
      reason: body.reason,
    });
    return jsonOk({ version });
  } catch (error) {
    return jsonError(error);
  }
}
