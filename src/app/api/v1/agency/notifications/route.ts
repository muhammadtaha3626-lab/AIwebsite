import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { AppError } from "@/lib/errors";
import { getSessionUser } from "@/lib/auth/session";
import { isAgencyRole } from "@/lib/auth/roles";
import {
  listAgencyNotifications,
  markAgencyNotificationRead,
} from "@/lib/auth/signupRequests";
import { isSupabaseConfigured } from "@/config/env";

export async function GET() {
  try {
    if (!isSupabaseConfigured()) {
      throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
    }

    const session = await getSessionUser();
    if (!session || !isAgencyRole(session.role)) {
      throw new AppError("FORBIDDEN", "Agency role required.");
    }

    const notifications = await listAgencyNotifications(session.id);
    return jsonOk({ notifications });
  } catch (error) {
    return jsonError(error);
  }
}

const patchSchema = z.object({
  notificationId: z.string().uuid(),
});

export async function PATCH(request: Request) {
  try {
    if (!isSupabaseConfigured()) {
      throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
    }

    const session = await getSessionUser();
    if (!session || !isAgencyRole(session.role)) {
      throw new AppError("FORBIDDEN", "Agency role required.");
    }

    const body = patchSchema.parse(await request.json());
    await markAgencyNotificationRead({
      notificationId: body.notificationId,
      userId: session.id,
    });
    return jsonOk({ read: true });
  } catch (error) {
    return jsonError(error);
  }
}
