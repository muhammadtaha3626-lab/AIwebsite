import { PortalShell } from "@/components/shell/PortalShell";
import { getSessionUser } from "@/lib/auth/session";

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSessionUser();

  return (
    <PortalShell userEmail={session?.email} userRole={session?.role}>
      {children}
    </PortalShell>
  );
}
