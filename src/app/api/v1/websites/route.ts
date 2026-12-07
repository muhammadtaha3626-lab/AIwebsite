import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import {
  ensureWebsiteForProject,
  listWebsites,
} from "@/services/wordpress/wordpressSiteService";
import { z } from "zod";

export async function GET(request: Request) {
  try {
    await requireAgencySession();
    const url = new URL(request.url);
    return jsonOk({
      items: await listWebsites({
        clientId: url.searchParams.get("clientId") ?? undefined,
        projectId: url.searchParams.get("projectId") ?? undefined,
      }),
    });
  } catch (error) {
    return jsonError(error);
  }
}

const createSchema = z.object({
  clientId: z.string().uuid(),
  projectId: z.string().uuid(),
  name: z.string().min(1).max(200).optional(),
});

export async function POST(request: Request) {
  try {
    const session = await requireAgencySession();
    const body = createSchema.parse(await request.json());
    const website = await ensureWebsiteForProject({
      clientId: body.clientId,
      projectId: body.projectId,
      name: body.name,
      actor: session,
    });
    return jsonOk({ website }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
