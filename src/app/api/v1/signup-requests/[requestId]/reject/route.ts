import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { AppError } from "@/lib/errors";
import { getSessionUser } from "@/lib/auth/session";
import { isAgencyRole } from "@/lib/auth/roles";
import { rejectSignupRequest } from "@/lib/auth/signupRequests";
import { isSupabaseConfigured } from "@/config/env";

const bodySchema = z.object({
  reason: z.string().max(500).optional(),
});

type RouteContext = { params: Promise<{ requestId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    if (!isSupabaseConfigured()) {
      throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
    }

    const session = await getSessionUser();
    if (!session || !isAgencyRole(session.role)) {
      throw new AppError("FORBIDDEN", "Agency role required.");
    }

    const { requestId } = await context.params;
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    await rejectSignupRequest({
      requestId,
      reviewerUserId: session.id,
      reason: body.reason,
    });

    return jsonOk({ rejected: true });
  } catch (error) {
    return jsonError(error);
  }
}
