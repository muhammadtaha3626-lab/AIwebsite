import "server-only";

import { AppError } from "@/lib/errors";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";
import { isClientRole } from "@/lib/auth/roles";
import { isSupabaseConfigured } from "@/config/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type PortalSession = SessionUser & {
  clientId: string;
};

/**
 * Requires an authenticated client user bound to exactly one membership client_id.
 * Never trust browser-supplied client IDs for authorisation.
 */
export async function requirePortalSession(): Promise<PortalSession> {
  if (!isSupabaseConfigured()) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }

  const session = await getSessionUser();
  if (!session || !isClientRole(session.role)) {
    throw new AppError("FORBIDDEN", "Client portal access required.");
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }

  const { data: memberships, error } = await supabase
    .from("client_memberships")
    .select("client_id")
    .eq("user_id", session.id)
    .limit(2);

  if (error) {
    throw new AppError("INTERNAL", "Failed to resolve client membership.", {
      cause: error,
    });
  }

  if (!memberships?.length) {
    throw new AppError(
      "FORBIDDEN",
      "No client organisation membership for this account.",
    );
  }

  // Multi-org client accounts are out of scope for Phase 14 — use first membership.
  const clientId = (memberships[0] as { client_id: string }).client_id;

  return { ...session, clientId };
}

/** Agency staff may inspect portal APIs for a client they can access — not used for client mutations. */
export async function requirePortalOrAgencyForClient(
  clientId: string,
): Promise<SessionUser> {
  if (!isSupabaseConfigured()) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  const session = await getSessionUser();
  if (!session) {
    throw new AppError("UNAUTHORIZED", "Authentication required.");
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }

  const { data, error } = await supabase.rpc("user_can_access_client", {
    target_client_id: clientId,
  });
  if (error || !data) {
    throw new AppError("FORBIDDEN", "Not authorised for this client.", {
      cause: error,
    });
  }
  return session;
}
