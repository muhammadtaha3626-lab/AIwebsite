import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { listProviderModels } from "@/services/generation/providerCatalog";

export async function GET(request: Request) {
  try {
    await requireAgencySession();
    const url = new URL(request.url);
    const enabledOnly = url.searchParams.get("enabledOnly") === "true";
    const items = await listProviderModels({ enabledOnly });
    return jsonOk({
      items,
      note: "API credentials live only in n8n. Models are configurable — do not assume the latest ID. not_configured / live_verified=false means not a successful live integration.",
    });
  } catch (error) {
    return jsonError(error);
  }
}
