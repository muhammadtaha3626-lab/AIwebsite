import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import {
  listPortalApprovals,
  submitClientApproval,
} from "@/services/portal/portalService";

const bodySchema = z.object({
  websiteVersionId: z.string().uuid(),
  contentHash: z.string().min(16).max(128),
  decision: z.enum(["approved", "rejected"]),
  comment: z.string().max(5000).optional().nullable(),
});

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk({ items: await listPortalApprovals(session) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requirePortalSession();
    const body = bodySchema.parse(await request.json());
    return jsonOk(
      await submitClientApproval({
        session,
        websiteVersionId: body.websiteVersionId,
        contentHash: body.contentHash,
        decision: body.decision,
        comment: body.comment,
      }),
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
