import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import { listVersionsForApproval } from "@/services/portal/portalService";

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk({ items: await listVersionsForApproval(session) });
  } catch (error) {
    return jsonError(error);
  }
}
