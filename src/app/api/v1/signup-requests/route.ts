import { jsonError, jsonOk } from "@/lib/api/response";
import { AppError } from "@/lib/errors";
import { getSessionUser } from "@/lib/auth/session";
import { isAgencyRole } from "@/lib/auth/roles";
import { listSignupRequests } from "@/lib/auth/signupRequests";
import { isSupabaseConfigured } from "@/config/env";

export async function GET(request: Request) {
  try {
    if (!isSupabaseConfigured()) {
      throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
    }

    const session = await getSessionUser();
    if (!session || !isAgencyRole(session.role)) {
      throw new AppError("FORBIDDEN", "Agency role required.");
    }

    const url = new URL(request.url);
    const statusParam = url.searchParams.get("status");
    const status = statusParam === "all" ? "all" : "pending";
    const requests = await listSignupRequests(status);
    return jsonOk({ requests });
  } catch (error) {
    return jsonError(error);
  }
}
