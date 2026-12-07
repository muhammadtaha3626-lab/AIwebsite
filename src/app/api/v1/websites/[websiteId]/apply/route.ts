import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { startWordpressApplyJob } from "@/services/wordpress/wordpressSiteService";
import { z } from "zod";

type Params = { params: Promise<{ websiteId: string }> };

const bodySchema = z.object({
  jobType: z.enum([
    "website_generate",
    "page_update",
    "asset_sync",
    "preview",
  ]),
  websiteVersionId: z.string().uuid().optional().nullable(),
  wpPostId: z.number().int().positive().optional().nullable(),
});

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { websiteId } = await params;
    const body = bodySchema.parse(await request.json());
    return jsonOk(
      await startWordpressApplyJob({
        websiteId,
        jobType: body.jobType,
        websiteVersionId: body.websiteVersionId,
        wpPostId: body.wpPostId,
        actor: session,
      }),
      { status: 202 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
