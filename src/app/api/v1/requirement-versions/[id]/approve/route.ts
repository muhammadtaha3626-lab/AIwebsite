import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { approveRequirementVersion } from "@/services/requirements/requirementService";

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { id } = await params;
    const version = await approveRequirementVersion({
      versionId: id,
      actor: session,
    });
    return jsonOk({ version });
  } catch (error) {
    return jsonError(error);
  }
}
