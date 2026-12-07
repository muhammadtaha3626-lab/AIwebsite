import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { rollbackPublishJob } from "@/services/publish/publishService";

type Params = { params: Promise<{ jobId: string }> };

export async function POST(_request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { jobId } = await params;
    return jsonOk(
      await rollbackPublishJob({ publishJobId: jobId, actor: session }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
