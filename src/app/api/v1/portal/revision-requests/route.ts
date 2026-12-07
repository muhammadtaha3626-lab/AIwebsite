import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import {
  listRevisionRequests,
  submitRevisionRequest,
} from "@/services/portal/portalService";

const bodySchema = z.object({
  websiteVersionId: z.string().uuid(),
  summary: z.string().min(1).max(500),
  details: z.record(z.string(), z.unknown()).optional(),
});

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk({ items: await listRevisionRequests(session) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requirePortalSession();
    const body = bodySchema.parse(await request.json());
    return jsonOk(
      {
        revisionRequest: await submitRevisionRequest({
          session,
          websiteVersionId: body.websiteVersionId,
          summary: body.summary,
          details: body.details,
        }),
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
