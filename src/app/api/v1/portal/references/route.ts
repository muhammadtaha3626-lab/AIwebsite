import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import {
  createPortalSubmission,
  listPortalSubmissions,
} from "@/services/portal/portalService";

const bodySchema = z.object({
  title: z.string().max(200).optional().nullable(),
  url: z.string().url().max(2000),
  notes: z.string().max(2000).optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
});

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk({
      items: await listPortalSubmissions(session, "reference_website"),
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
          kind: "reference_website",
          title: body.title ?? body.url,
          body: body.notes ?? body.url,
          projectId: body.projectId,
          metadata: { url: body.url },
        }),
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
