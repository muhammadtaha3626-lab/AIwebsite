import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { retryWorkflowRun } from "@/services/monitoring/monitoringService";

type Ctx = { params: Promise<{ runId: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  try {
    const actor = await requireAgencySession();
    const { runId } = await ctx.params;
    return jsonOk(await retryWorkflowRun({ runId, actor }));
  } catch (error) {
    return jsonError(error);
  }
}
