import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getQaDashboardBundle } from "@/services/qa/qaService";

export async function GET(request: Request) {
  try {
    await requireAgencySession();
    const websiteId =
      new URL(request.url).searchParams.get("websiteId") ?? undefined;
    return jsonOk(await getQaDashboardBundle(websiteId));
  } catch (error) {
    return jsonError(error);
  }
}
