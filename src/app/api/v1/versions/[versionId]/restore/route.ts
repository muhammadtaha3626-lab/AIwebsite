import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { startVersionRestore } from "@/services/versions/versionService";

type Params = { params: Promise<{ versionId: string }> };

export async function POST(_request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { versionId } = await params;
    return jsonOk(
      await startVersionRestore({ versionId, actor: session }),
      { status: 202 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
