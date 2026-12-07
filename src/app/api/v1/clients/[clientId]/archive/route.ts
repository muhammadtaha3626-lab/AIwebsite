import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { archiveClient } from "@/services/clients/clientService";

type Params = { params: Promise<{ clientId: string }> };

export async function POST(_request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { clientId } = await params;
    const client = await archiveClient({ clientId, actor: session });
    return jsonOk({ client });
  } catch (error) {
    return jsonError(error);
  }
}
