import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import {
  listPortalNotifications,
  markNotificationRead,
} from "@/services/portal/portalService";

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk({ items: await listPortalNotifications(session) });
  } catch (error) {
    return jsonError(error);
  }
}

const patchSchema = z.object({
  notificationId: z.string().uuid(),
});

export async function PATCH(request: Request) {
  try {
    const session = await requirePortalSession();
    const body = patchSchema.parse(await request.json());
    return jsonOk({
      notification: await markNotificationRead(session, body.notificationId),
    });
  } catch (error) {
    return jsonError(error);
  }
}
