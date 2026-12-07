import type { AppRole } from "@/types/database";
import { agencyNavItems, portalNavItems, type NavItem } from "@/config/navigation";

export const AGENCY_ROLES: AppRole[] = ["agency_admin", "agency_staff"];

export function isAgencyRole(role: AppRole | null | undefined): boolean {
  return role === "agency_admin" || role === "agency_staff";
}

export function isAgencyAdmin(role: AppRole | null | undefined): boolean {
  return role === "agency_admin";
}

export function isClientRole(role: AppRole | null | undefined): boolean {
  return role === "client";
}

/** Navigation filtered by role. Clients never see agency integration/workflow routes. */
export function navigationForRole(role: AppRole | null | undefined): NavItem[] {
  if (isClientRole(role)) {
    return portalNavItems;
  }
  if (role === "agency_staff") {
    // Staff see agency nav; settings remain visible but integration secrets stay server-side.
    return agencyNavItems;
  }
  if (role === "agency_admin") {
    return agencyNavItems;
  }
  return [];
}

export function homePathForRole(role: AppRole | null | undefined): string {
  if (isClientRole(role)) {
    return "/portal";
  }
  if (isAgencyRole(role)) {
    return "/dashboard";
  }
  return "/login";
}

const AGENCY_APP_PREFIXES = [
  "/dashboard",
  "/clients",
  "/signup-requests",
  "/meetings",
  "/requirements",
  "/files",
  "/ai-studio",
  "/websites",
  "/versions",
  "/sync",
  "/qa",
  "/approvals",
  "/automations",
  "/backups",
  "/settings",
  "/admin",
];

function safeInternalPath(requested: string | null | undefined): string {
  if (!requested) return "";
  if (!requested.startsWith("/") || requested.startsWith("//") || requested.includes("\\")) {
    return "";
  }
  if (requested.includes("://")) return "";
  return requested;
}

function matchesPrefix(path: string, prefix: string): boolean {
  const pathname = path.split("?")[0]?.split("#")[0] ?? "";
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Where to send a signed-in user. Ignores off-site and cross-role targets. */
export function postLoginPath(
  role: AppRole | null | undefined,
  requested?: string | null,
): string {
  const home = homePathForRole(role);
  const next = safeInternalPath(requested);
  if (!next || matchesPrefix(next, "/login") || matchesPrefix(next, "/register")) {
    return home;
  }
  if (isClientRole(role)) {
    return matchesPrefix(next, "/portal") ? next : home;
  }
  if (isAgencyRole(role)) {
    if (
      matchesPrefix(next, "/portal") ||
      AGENCY_APP_PREFIXES.some((prefix) => matchesPrefix(next, prefix))
    ) {
      return next;
    }
    return home;
  }
  return home;
}

export function canAccessAgencyPath(role: AppRole | null | undefined): boolean {
  return isAgencyRole(role);
}

export function canAccessPortalPath(role: AppRole | null | undefined): boolean {
  return isClientRole(role) || isAgencyRole(role);
}

/** Clients must never reach these internal areas. */
export function isAgencyInternalPath(pathname: string): boolean {
  return (
    pathname.startsWith("/automations") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/ai-studio") ||
    pathname.startsWith("/backups")
  );
}
