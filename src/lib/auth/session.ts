import "server-only";

import { loadAccessProfile } from "@/lib/auth/accessProfile";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { AppRole, Profile } from "@/types/database";

export type SessionUser = {
  id: string;
  email: string | undefined;
  profile: Profile | null;
  role: AppRole | null;
};

export async function getSessionUser(): Promise<SessionUser | null> {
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

  const [{ data: profile }, access] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle(),
    loadAccessProfile(user.id),
  ]);

  const typed = profile as Profile | null;
  const role: AppRole | null =
    access.status === "ready" ? access.role : typed?.is_active ? typed.role : null;

  // Authorisation uses profiles.role — never raw_user_meta_data alone.
  return {
    id: user.id,
    email: user.email,
    profile: typed,
    role,
  };
}
