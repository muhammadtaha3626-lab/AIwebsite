import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { AppError } from "@/lib/errors";
import { z } from "zod";
import {
  createDownloadGrant,
  getClientFile,
} from "@/services/drive/driveFileService";

type Params = { params: Promise<{ fileId: string }> };

const bodySchema = z.object({
  clientId: z.string().uuid(),
});

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { fileId } = await params;
    const body = bodySchema.parse(await request.json());
    const file = await getClientFile(fileId);
    if (file.client_id !== body.clientId) {
      throw new AppError("FORBIDDEN", "File does not belong to client.");
    }

    const grant = await createDownloadGrant({
      clientId: body.clientId,
      clientFileId: fileId,
      actor: session,
    });
    return jsonOk(grant);
  } catch (error) {
    return jsonError(error);
  }
}
