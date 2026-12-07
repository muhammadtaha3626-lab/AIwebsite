import { AgencyShell } from "@/components/shell/AgencyShell";
import { getSessionUser } from "@/lib/auth/session";

export default async function AgencyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSessionUser();

  return (
    <AgencyShell userEmail={session?.email} userRole={session?.role}>
      {children}
    </AgencyShell>
  );
}
