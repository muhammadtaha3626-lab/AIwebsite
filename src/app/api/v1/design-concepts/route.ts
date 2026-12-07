import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { requirePortalSession } from "@/lib/api/portalGuard";
import { getSessionUser } from "@/lib/auth/session";
import { isAgencyRole, isClientRole } from "@/lib/auth/roles";
import { listDesignConcepts } from "@/services/design/designConceptService";
import { AppError } from "@/lib/errors";

const querySchema = z.object({
  clientId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export async function GET(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      throw new AppError("UNAUTHORIZED", "Authentication required.");
    }

    const url = new URL(request.url);
    const query = querySchema.parse({
      clientId: url.searchParams.get("clientId") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });

    if (isAgencyRole(session.role)) {
      await requireAgencySession();
      return jsonOk({
        items: await listDesignConcepts({
          clientId: query.clientId,
          limit: query.limit,
        }),
      });
    }

    if (isClientRole(session.role)) {
      const portal = await requirePortalSession();
      return jsonOk({
        items: await listDesignConcepts({
          clientId: portal.clientId,
          limit: query.limit,
        }),
      });
    }

    throw new AppError("FORBIDDEN", "Design concepts access denied.");
  } catch (error) {
    return jsonError(error);
  }
}
