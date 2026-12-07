import { Alert, Stack } from "@mui/material";
import { PageHeader, SectionCard } from "@/components/ui";
import type { IntegrationStatus } from "@/lib/settings/integrationStatus";
import { loadSettingsIntegrations } from "@/services/settings/loadIntegrationStatus";

export const dynamic = "force-dynamic";

function severityFor(status: IntegrationStatus) {
  if (status === "configured") return "success" as const;
  if (status === "error") return "error" as const;
  return "warning" as const;
}

export default async function SettingsPage() {
  const integrations = await loadSettingsIntegrations();

  return (
    <>
      <PageHeader
        title="Settings"
        description="Supabase and n8n are live checks. Drive and AI show when their workflows are active on n8n, and stay not_configured until a live call is verified. Credentials are not edited on this page."
      />
      <SectionCard
        title="Integrations"
        subheader="Checked when this page loads"
      >
        <Stack spacing={1.5}>
          {integrations.map((row) => (
            <Alert key={row.key} severity={severityFor(row.status)}>
              {row.label}: {row.status} — {row.detail}
            </Alert>
          ))}
        </Stack>
      </SectionCard>
    </>
  );
}
