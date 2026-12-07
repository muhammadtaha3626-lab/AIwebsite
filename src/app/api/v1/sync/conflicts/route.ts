import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { listSyncConflicts } from "@/services/sync/syncService";

export async function GET(request: Request) {
  try {
    await requireAgencySession();
    const url = new URL(request.url);
    const websiteId = url.searchParams.get("websiteId") ?? undefined;
    const status = url.searchParams.get("status") ?? undefined;
    return jsonOk({
      items: await listSyncConflicts({ websiteId, status }),
    });
  } catch (error) {
    return jsonError(error);
  }
}
