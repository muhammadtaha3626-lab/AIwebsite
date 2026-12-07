import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getDriveFolderMap } from "@/services/drive/driveFolderService";

type Params = { params: Promise<{ clientId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { clientId } = await params;
    const drive = await getDriveFolderMap(clientId);
    return jsonOk({
      drive,
      status: drive?.provision_status ?? "not_configured",
    });
  } catch (error) {
    return jsonError(error);
  }
}
