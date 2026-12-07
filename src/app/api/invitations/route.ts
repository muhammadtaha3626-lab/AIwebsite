import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { AppError } from "@/lib/errors";
import { getSessionUser } from "@/lib/auth/session";
import { createInvitation } from "@/lib/auth/invitations";
import { isAgencyRole } from "@/lib/auth/roles";
import { isSupabaseConfigured } from "@/config/env";

const bodySchema = z.object({
  email: z.string().email(),
  role: z.enum(["agency_admin", "agency_staff", "client"]),
  clientId: z.string().uuid().optional().nullable(),
});

export async function POST(request: Request) {
  try {
    if (!isSupabaseConfigured()) {
      throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
    }

    const session = await getSessionUser();
    if (!session || !isAgencyRole(session.role)) {
      throw new AppError("FORBIDDEN", "Agency role required.");
    }

    // Only agency_admin may invite other admins.
    const body = bodySchema.parse(await request.json());
    if (body.role === "agency_admin" && session.role !== "agency_admin") {
      throw new AppError("FORBIDDEN", "Only agency administrators can invite admins.");
    }

    const result = await createInvitation({
      email: body.email,
      role: body.role,
      clientId: body.clientId,
      invitedBy: session.id,
    });

    return jsonOk({
      invitationId: result.invitation.id,
      // Token returned once for the inviter to distribute securely.
      token: result.token,
      expiresAt: result.invitation.expires_at,
    });
  } catch (error) {
    return jsonError(error);
  }
}
