import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { associateWordpressSite } from "@/services/wordpress/wordpressSiteService";
import { z } from "zod";

type Params = { params: Promise<{ websiteId: string }> };

const bodySchema = z.object({
  baseUrl: z.string().url(),
  environment: z.enum(["staging", "draft"]).default("staging"),
});

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { websiteId } = await params;
    const body = bodySchema.parse(await request.json());
    return jsonOk(
      await associateWordpressSite({
        websiteId,
        baseUrl: body.baseUrl,
        environment: body.environment,
        actor: session,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
