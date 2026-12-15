import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { requirePortalSession } from "@/lib/api/portalGuard";
import { getSessionUser } from "@/lib/auth/session";
import { isAgencyRole, isClientRole } from "@/lib/auth/roles";
import {
  getDesignConceptsByIds,
  listDesignConcepts,
} from "@/services/design/designConceptService";
import { AppError } from "@/lib/errors";

const querySchema = z.object({
  clientId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

function parseDetailIds(raw: string | null): string[] {
  if (!raw?.trim()) return [];
  const ids = raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (ids.length > 12) {
    throw new AppError("BAD_REQUEST", "At most 12 design concept ids allowed.");
  }
  for (const id of ids) {
    if (!z.string().uuid().safeParse(id).success) {
      throw new AppError("BAD_REQUEST", "Invalid design concept id.");
    }
  }
  return ids;
}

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
    const detailIds = parseDetailIds(url.searchParams.get("ids"));

    if (isAgencyRole(session.role)) {
      await requireAgencySession();
      if (detailIds.length) {
        return jsonOk({
          items: await getDesignConceptsByIds({
            ids: detailIds,
            clientId: query.clientId,
          }),
        });
      }
      return jsonOk({
        items: await listDesignConcepts({
          clientId: query.clientId,
          limit: query.limit,
        }),
      });
    }

    if (isClientRole(session.role)) {
      const portal = await requirePortalSession();
      if (detailIds.length) {
        return jsonOk({
          items: await getDesignConceptsByIds({
            ids: detailIds,
            clientId: portal.clientId,
          }),
        });
      }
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
