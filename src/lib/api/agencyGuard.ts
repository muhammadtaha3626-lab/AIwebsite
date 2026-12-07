import "server-only";

import { AppError } from "@/lib/errors";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";
import { isAgencyAdmin, isAgencyRole } from "@/lib/auth/roles";
import { isSupabaseConfigured } from "@/config/env";

export async function requireAgencySession(): Promise<SessionUser> {
  if (!isSupabaseConfigured()) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }

  const session = await getSessionUser();
  if (!session || !isAgencyRole(session.role)) {
    throw new AppError("FORBIDDEN", "Agency role required.");
  }

  return session;
}

export async function requireAgencyAdminSession(): Promise<SessionUser> {
  const session = await requireAgencySession();
  if (!isAgencyAdmin(session.role)) {
    throw new AppError("FORBIDDEN", "Agency admin role required.");
  }
  return session;
}
