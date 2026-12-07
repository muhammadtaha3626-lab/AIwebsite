import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { startWebsiteQa } from "@/services/qa/qaService";

type Params = { params: Promise<{ versionId: string }> };

const bodySchema = z.object({
  targetUrl: z.string().url().optional().nullable(),
});

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { versionId } = await params;
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    return jsonOk(
      await startWebsiteQa({
        versionId,
        targetUrl: body.targetUrl,
        actor: session,
      }),
      { status: 202 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
