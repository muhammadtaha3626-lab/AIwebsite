"use client";

import { AppShell } from "./AppShell";
import { navigationForRole } from "@/lib/auth/roles";
import { APP_NAME } from "@/config/app";
import type { AppRole } from "@/types/database";

type AgencyShellProps = {
  children: React.ReactNode;
  userEmail?: string | null;
  userRole?: AppRole | null;
};

export function AgencyShell({
  children,
  userEmail,
  userRole,
}: AgencyShellProps) {
  const navItems = navigationForRole(userRole ?? "agency_admin");

  return (
    <AppShell
      title={APP_NAME}
      navTitle="Agency"
      navSubtitle="Admin console"
      navItems={navItems.length ? navItems : navigationForRole("agency_admin")}
      userEmail={userEmail}
      userRole={userRole}
    >
      {children}
    </AppShell>
  );
}
