import { jsonError, jsonOk } from "@/lib/api/response";
import { getSessionUser } from "@/lib/auth/session";
import { getPublicEnv } from "@/config/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { cookies, headers } from "next/headers";

export async function GET() {
  try {
    const supabase = await getSupabaseServerClient();
    const {
      data: { user },
    } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

    const session = await getSessionUser();
    const env = getPublicEnv();
    const supabaseHost = env.NEXT_PUBLIC_SUPABASE_URL
      ? new URL(env.NEXT_PUBLIC_SUPABASE_URL).host
      : null;
    const headerStore = await headers();
    const cookieStore = await cookies();
    const host = headerStore.get("host");
    const proto = headerStore.get("x-forwarded-proto");
    const sbCookieNames = cookieStore
      .getAll()
      .map((cookie) => cookie.name)
      .filter((name) => name.startsWith("sb-"));

    return jsonOk({
      runtime: process.env.NODE_ENV ?? "unknown",
      requestHost: host,
      requestProto: proto ?? null,
      supabaseHost,
      appUrl: env.NEXT_PUBLIC_APP_URL ?? null,
      hasSupabaseCookies: sbCookieNames.length > 0,
      supabaseCookieNames: sbCookieNames,
      authUserId: user?.id ?? null,
      authEmail: user?.email ?? null,
      sessionUserId: session?.id ?? null,
      sessionEmail: session?.email ?? null,
      sessionRole: session?.role ?? null,
      profileActive: session?.profile?.is_active ?? null,
    });
  } catch (error) {
    return jsonError(error);
  }
}
