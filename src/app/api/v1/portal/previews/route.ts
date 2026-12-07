import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import {
  issueStagingPreviewGrant,
  listPortalPreviews,
} from "@/services/portal/portalService";

const issueSchema = z.object({
  websiteId: z.string().uuid(),
  websiteVersionId: z.string().uuid().optional().nullable(),
  ttlHours: z.number().int().positive().max(168).optional(),
});

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk(await listPortalPreviews(session));
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requirePortalSession();
    const body = issueSchema.parse(await request.json());
    return jsonOk(
      await issueStagingPreviewGrant({
        session,
        websiteId: body.websiteId,
        websiteVersionId: body.websiteVersionId,
        ttlHours: body.ttlHours,
      }),
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
