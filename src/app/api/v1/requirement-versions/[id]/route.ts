import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getRequirementReviewBundle } from "@/services/requirements/requirementService";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { id } = await params;
    return jsonOk(await getRequirementReviewBundle(id));
  } catch (error) {
    return jsonError(error);
  }
}
