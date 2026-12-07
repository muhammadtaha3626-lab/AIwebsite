import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { listPublishJobs } from "@/services/publish/publishService";

export async function GET(request: Request) {
  try {
    await requireAgencySession();
    const websiteId =
      new URL(request.url).searchParams.get("websiteId") ?? undefined;
    return jsonOk({ items: await listPublishJobs(websiteId) });
  } catch (error) {
    return jsonError(error);
  }
}
