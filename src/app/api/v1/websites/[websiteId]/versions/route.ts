import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getVersionHistoryBundle } from "@/services/versions/versionService";

type Params = { params: Promise<{ websiteId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { websiteId } = await params;
    return jsonOk(await getVersionHistoryBundle({ websiteId }));
  } catch (error) {
    return jsonError(error);
  }
}
