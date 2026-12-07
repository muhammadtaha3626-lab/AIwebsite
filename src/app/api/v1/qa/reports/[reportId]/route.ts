import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getQaReport } from "@/services/qa/qaService";

type Params = { params: Promise<{ reportId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { reportId } = await params;
    return jsonOk({ report: await getQaReport(reportId) });
  } catch (error) {
    return jsonError(error);
  }
}
