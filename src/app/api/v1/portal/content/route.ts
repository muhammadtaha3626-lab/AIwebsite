import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import {
  createPortalSubmission,
  listPortalSubmissions,
} from "@/services/portal/portalService";

const bodySchema = z.object({
  title: z.string().max(200).optional().nullable(),
  body: z.string().min(1).max(20000),
  projectId: z.string().uuid().optional().nullable(),
  websiteId: z.string().uuid().optional().nullable(),
  contentType: z.string().max(80).optional().nullable(),
});

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk({
      items: await listPortalSubmissions(session, "website_content"),
    });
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
        submission: await createPortalSubmission({
          session,
          kind: "website_content",
          title: body.title,
          body: body.body,
          projectId: body.projectId,
          websiteId: body.websiteId,
          metadata: { contentType: body.contentType },
        }),
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
