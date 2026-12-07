import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getClientActivity } from "@/services/clients/activityService";

type Params = { params: Promise<{ clientId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { clientId } = await params;
    const items = await getClientActivity(clientId);
    return jsonOk({ items });
  } catch (error) {
    return jsonError(error);
  }
}
