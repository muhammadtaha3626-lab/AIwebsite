import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import { getPortalOverview } from "@/services/portal/portalService";

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk(await getPortalOverview(session));
  } catch (error) {
    return jsonError(error);
  }
}
