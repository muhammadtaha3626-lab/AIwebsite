import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getTranscriptIntegrationAvailability } from "@/services/transcripts/providerStatusService";

export async function GET() {
  try {
    await requireAgencySession();
    const integrations = await getTranscriptIntegrationAvailability();
    return jsonOk({ integrations });
  } catch (error) {
    return jsonError(error);
  }
}
