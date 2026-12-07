import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getGenerationJob } from "@/services/generation/generationService";

type Params = { params: Promise<{ jobId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { jobId } = await params;
    const job = await getGenerationJob(jobId);
    return jsonOk({
      job,
      liveIntegration:
        (job.input_refs as { liveVerified?: boolean } | null)?.liveVerified ===
        true,
    });
  } catch (error) {
    return jsonError(error);
  }
}
