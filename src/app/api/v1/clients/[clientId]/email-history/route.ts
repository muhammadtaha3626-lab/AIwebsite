import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { listEmailHistory } from "@/services/clients/clientService";

type Params = { params: Promise<{ clientId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { clientId } = await params;
    const items = await listEmailHistory(clientId);
    return jsonOk({ items });
  } catch (error) {
    return jsonError(error);
  }
}
