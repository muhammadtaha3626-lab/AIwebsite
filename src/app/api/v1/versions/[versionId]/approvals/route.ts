import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { grantAgencyPublishAuthorisation } from "@/services/publish/publishService";

type Params = { params: Promise<{ versionId: string }> };

const bodySchema = z.object({
  scope: z.enum(["agency_publish"]),
  contentHash: z.string().min(16).max(128),
  comment: z.string().max(5000).optional().nullable(),
});

/** Agency publishing authorisation for exact version + content hash. */
export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { versionId } = await params;
    const body = bodySchema.parse(await request.json());
    return jsonOk(
      {
        approval: await grantAgencyPublishAuthorisation({
          versionId,
          contentHash: body.contentHash,
          actor: session,
          comment: body.comment,
        }),
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
