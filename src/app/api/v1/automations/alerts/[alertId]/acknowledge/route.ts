import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { acknowledgeFailureAlert } from "@/services/monitoring/monitoringService";

type Ctx = { params: Promise<{ alertId: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  try {
    const actor = await requireAgencySession();
    const { alertId } = await ctx.params;
    return jsonOk(await acknowledgeFailureAlert({ alertId, actor }));
  } catch (error) {
    return jsonError(error);
  }
}
