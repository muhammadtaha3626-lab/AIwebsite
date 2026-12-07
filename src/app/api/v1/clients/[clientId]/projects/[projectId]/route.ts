import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { updateProjectBodySchema } from "@/lib/clients/schemas";
import { updateProject } from "@/services/clients/projectService";

type Params = {
  params: Promise<{ clientId: string; projectId: string }>;
};

export async function PATCH(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { clientId, projectId } = await params;
    const body = updateProjectBodySchema.parse(await request.json());
    const project = await updateProject({
      clientId,
      projectId,
      name: body.name,
      status: body.status,
      actor: session,
    });
    return jsonOk({ project });
  } catch (error) {
    return jsonError(error);
  }
}
