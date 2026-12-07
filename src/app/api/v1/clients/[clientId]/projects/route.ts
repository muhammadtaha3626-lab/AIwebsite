import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { createProjectBodySchema } from "@/lib/clients/schemas";
import {
  createProject,
  listProjects,
} from "@/services/clients/projectService";

type Params = { params: Promise<{ clientId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { clientId } = await params;
    const items = await listProjects(clientId);
    return jsonOk({ items });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { clientId } = await params;
    const body = createProjectBodySchema.parse(await request.json());
    const project = await createProject({
      clientId,
      name: body.name,
      actor: session,
    });
    return jsonOk({ project }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
