import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import { getProjectProgress } from "@/services/portal/portalService";

type Params = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const session = await requirePortalSession();
    const { projectId } = await params;
    return jsonOk(await getProjectProgress(session, projectId));
  } catch (error) {
    return jsonError(error);
  }
}
