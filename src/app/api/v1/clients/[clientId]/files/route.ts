import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { listFilesQuerySchema } from "@/lib/drive/schemas";
import { listClientFiles } from "@/services/drive/driveFileService";

type Params = { params: Promise<{ clientId: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { clientId } = await params;
    const url = new URL(request.url);
    const query = listFilesQuerySchema.parse({
      q: url.searchParams.get("q") ?? undefined,
      folderKey: url.searchParams.get("folderKey") ?? undefined,
      projectId: url.searchParams.get("projectId") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });

    const result = await listClientFiles({
      clientId,
      ...query,
    });
    return jsonOk(result);
  } catch (error) {
    return jsonError(error);
  }
}
