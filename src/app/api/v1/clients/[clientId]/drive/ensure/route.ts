import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { ensureDriveBodySchema } from "@/lib/drive/schemas";
import { ensureClientDriveFolders } from "@/services/drive/driveFolderService";

type Params = { params: Promise<{ clientId: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { clientId } = await params;
    const body = ensureDriveBodySchema.parse(
      await request.json().catch(() => ({})),
    );
    const result = await ensureClientDriveFolders({
      clientId,
      actor: session,
      forceReconcile: body.forceReconcile,
    });
    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
