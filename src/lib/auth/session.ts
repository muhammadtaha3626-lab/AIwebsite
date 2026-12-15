import "server-only";

import { cache } from "react";
import { loadAccessProfile } from "@/lib/auth/accessProfile";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { AppRole, Profile } from "@/types/database";

export type SessionUser = {
  id: string;
  email: string | undefined;
  profile: Profile | null;
  role: AppRole | null;
};

/**
 * Request-scoped session lookup. Dedupes auth + role reads when layout and
 * page/API guards run in the same RSC/request.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return null;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const access = await loadAccessProfile(user.id);

  if (access.status === "ready") {
    return {
      id: user.id,
      email: user.email,
      profile: null,
      role: access.role,
    };
  }

  // Fallback when service-role profile lookup is unavailable or inactive.
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  const typed = profile as Profile | null;
  const role: AppRole | null = typed?.is_active ? typed.role : null;

  return {
    id: user.id,
    email: user.email,
    profile: typed,
    role,
  };
});
