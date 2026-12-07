import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { retryGenerationJob } from "@/services/generation/generationService";

type Params = { params: Promise<{ jobId: string }> };

export async function POST(_request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { jobId } = await params;
    const result = await retryGenerationJob({ jobId, actor: session });
    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
