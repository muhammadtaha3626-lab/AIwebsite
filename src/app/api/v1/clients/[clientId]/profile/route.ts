import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getClientProfileBundle } from "@/services/clients/profileService";

type Params = { params: Promise<{ clientId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { clientId } = await params;
    const profile = await getClientProfileBundle(clientId);
    return jsonOk(profile);
  } catch (error) {
    return jsonError(error);
  }
}
