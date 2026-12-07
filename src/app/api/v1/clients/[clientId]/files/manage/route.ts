import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { fileManageBodySchema } from "@/lib/drive/schemas";
import { requestFileManagement } from "@/services/drive/driveFileService";

type Params = { params: Promise<{ clientId: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { clientId } = await params;
    const body = fileManageBodySchema.parse(await request.json());
    const result = await requestFileManagement({
      clientId,
      actor: session,
      operation: body.operation,
      driveFileId: body.driveFileId,
      clientFileId: body.clientFileId,
      folderKey: body.folderKey,
    });
    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
