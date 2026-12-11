import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { loadAccessProfile } from "@/lib/auth/accessProfile";

function isAgencyRole(
  role: string | null | undefined,
): role is "agency_admin" | "agency_staff" {
  return role === "agency_admin" || role === "agency_staff";
}

function isAgencyPath(pathname: string): boolean {
  return (
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/clients") ||
    pathname.startsWith("/signup-requests") ||
    pathname.startsWith("/meetings") ||
    pathname.startsWith("/requirements") ||
    pathname.startsWith("/design-review") ||
    pathname.startsWith("/files") ||
    pathname.startsWith("/ai-studio") ||
    pathname.startsWith("/websites") ||
    pathname.startsWith("/versions") ||
    pathname.startsWith("/sync") ||
    pathname.startsWith("/qa") ||
    pathname.startsWith("/approvals") ||
    pathname.startsWith("/automations") ||
    pathname.startsWith("/backups") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/admin")
  );
}

function isPortalPath(pathname: string): boolean {
  return pathname.startsWith("/portal");
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(null);
      });
  });
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip auth work for APIs/webhooks/static-ish paths — keeps Edge under timeout.
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // When Supabase is not configured, allow UI scaffolding without auth gate.
  if (!supabaseUrl || !supabaseAnon) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabase = createServerClient(supabaseUrl, supabaseAnon, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({
          request: { headers: request.headers },
        });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const authResult = await withTimeout(supabase.auth.getUser(), 2000);
  const user = authResult?.data?.user ?? null;

  if (!user && (isAgencyPath(pathname) || isPortalPath(pathname))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (!user) {
    return response;
  }

  // Load role from profiles — never trust user metadata for authorisation.
  // Bound the profile lookup so Edge middleware cannot 504 the whole site.
  const access = await withTimeout(loadAccessProfile(user.id), 2000);
  let role: string | null =
    access && access.status === "ready" ? access.role : null;
  if (!access || access.status === "unavailable") {
    const profileResult = await withTimeout<{
      data: { role?: string | null; is_active?: boolean | null } | null;
    }>(
      (async () =>
        supabase
          .from("profiles")
          .select("role,is_active")
          .eq("user_id", user.id)
          .maybeSingle())(),
      1500,
    );
    const profile = profileResult?.data;
    role = profile?.is_active ? profile.role ?? null : null;
  }

  if (pathname === "/login" || pathname === "/register") {
    if (role === "client") {
      const url = request.nextUrl.clone();
      url.pathname = "/portal";
      return NextResponse.redirect(url);
    }
    if (isAgencyRole(role)) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      return NextResponse.redirect(url);
    }
    // Keep authenticated-but-unprovisioned users on auth pages instead of forcing /dashboard.
    return response;
  }

  if (isAgencyPath(pathname)) {
    if (role === "client") {
      const url = request.nextUrl.clone();
      url.pathname = "/portal";
      return NextResponse.redirect(url);
    }
    if (!isAgencyRole(role)) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
  }

  if (isPortalPath(pathname)) {
    if (!role || (role !== "client" && !isAgencyRole(role))) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
