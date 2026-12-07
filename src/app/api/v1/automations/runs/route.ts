import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { listWorkflowMonitoring } from "@/services/monitoring/monitoringService";

export async function GET(request: Request) {
  try {
    await requireAgencySession();
    const status = new URL(request.url).searchParams.get("status") ?? undefined;
    return jsonOk(await listWorkflowMonitoring({ status }));
  } catch (error) {
    return jsonError(error);
  }
}
