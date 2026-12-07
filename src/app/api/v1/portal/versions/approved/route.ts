import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import { listApprovedVersions } from "@/services/portal/portalService";

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk(await listApprovedVersions(session));
  } catch (error) {
    return jsonError(error);
  }
}
