import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import {
  listIntegrationHealth,
  triggerIntegrationHealthMonitor,
} from "@/services/monitoring/monitoringService";

export async function GET() {
  try {
    await requireAgencySession();
    return jsonOk(await listIntegrationHealth());
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST() {
  try {
    const actor = await requireAgencySession();
    return jsonOk(await triggerIntegrationHealthMonitor({ actor }));
  } catch (error) {
    return jsonError(error);
  }
}
