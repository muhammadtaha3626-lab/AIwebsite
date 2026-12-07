import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getSyncConflict } from "@/services/sync/syncService";

type Params = { params: Promise<{ conflictId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { conflictId } = await params;
    return jsonOk({ conflict: await getSyncConflict(conflictId) });
  } catch (error) {
    return jsonError(error);
  }
}
