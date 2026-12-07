import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { editRequirementBodySchema } from "@/lib/requirements/schemas";
import { editRequirementVersion } from "@/services/requirements/requirementService";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { id } = await params;
    const body = editRequirementBodySchema.parse(await request.json());
    const version = await editRequirementVersion({
      versionId: id,
      actor: session,
      payload: body.payload,
    });
    return jsonOk({ version });
  } catch (error) {
    return jsonError(error);
  }
}
