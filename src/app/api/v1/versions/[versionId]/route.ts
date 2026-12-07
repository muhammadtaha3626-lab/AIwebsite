import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getWebsiteVersion } from "@/services/versions/versionService";

type Params = { params: Promise<{ versionId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { versionId } = await params;
    const version = await getWebsiteVersion(versionId);
    return jsonOk({ version });
  } catch (error) {
    return jsonError(error);
  }
}
