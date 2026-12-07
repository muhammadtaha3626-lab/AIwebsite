import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import { listPortalProjects } from "@/services/portal/portalService";

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk({ items: await listPortalProjects(session) });
  } catch (error) {
    return jsonError(error);
  }
}
