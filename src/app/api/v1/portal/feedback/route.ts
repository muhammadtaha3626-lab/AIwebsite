import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import { listFeedback, submitFeedback } from "@/services/portal/portalService";

const bodySchema = z.object({
  websiteVersionId: z.string().uuid(),
  body: z.string().min(1).max(10000),
  rating: z.number().int().min(1).max(5).optional().nullable(),
  subject: z.string().max(200).optional().nullable(),
});

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk({ items: await listFeedback(session) });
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
        feedback: await submitFeedback({
          session,
          websiteVersionId: body.websiteVersionId,
          body: body.body,
          rating: body.rating,
          subject: body.subject,
        }),
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
