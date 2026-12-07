import { jsonOk } from "@/lib/api/response";
import { getHealthStatus } from "@/services/health/getHealthStatus";

export const dynamic = "force-dynamic";

export function GET() {
  return jsonOk(getHealthStatus());
}
