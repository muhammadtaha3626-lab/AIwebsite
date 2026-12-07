import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { reconcileClientDriveFolders } from "@/services/drive/driveFolderService";

type Params = { params: Promise<{ clientId: string }> };

export async function POST(_request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { clientId } = await params;
    const result = await reconcileClientDriveFolders({
      clientId,
      actor: session,
    });
    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
