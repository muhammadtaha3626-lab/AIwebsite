import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { listRequirementsQuerySchema } from "@/lib/requirements/schemas";
import { listRequirementVersions } from "@/services/requirements/requirementService";
import { getProjectById } from "@/services/clients/projectService";

type Params = { params: Promise<{ projectId: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { projectId } = await params;
    await getProjectById(projectId);

    const url = new URL(request.url);
    const query = listRequirementsQuerySchema.parse({
      status: url.searchParams.get("status") ?? undefined,
    });

    const items = await listRequirementVersions({
      projectId,
      status: query.status,
    });
    return jsonOk({ items });
  } catch (error) {
    return jsonError(error);
  }
}
