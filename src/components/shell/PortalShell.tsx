"use client";

import { AppShell } from "./AppShell";
import { navigationForRole } from "@/lib/auth/roles";
import type { AppRole } from "@/types/database";

type PortalShellProps = {
  children: React.ReactNode;
  userEmail?: string | null;
  userRole?: AppRole | null;
};

/** Client dashboard using the same official shell, with portal navigation only. */
export function PortalShell({
  children,
  userEmail,
  userRole,
}: PortalShellProps) {
  const navItems = navigationForRole(userRole ?? "client");

  return (
    <AppShell
      title="Client portal"
      navTitle="Client portal"
      navSubtitle="Your projects"
      navItems={navItems.length ? navItems : navigationForRole("client")}
      userEmail={userEmail}
      userRole={userRole}
    >
      {children}
    </AppShell>
  );
}
