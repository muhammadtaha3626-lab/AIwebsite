"use client";

import * as React from "react";
import {
  Alert,
  Box,
  Chip,
  Stack,
  Typography,
} from "@mui/material";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";
import Link from "next/link";

type Overview = {
  client: {
    id: string;
    displayName: string | null;
    email: string;
    status: string;
    canPublish: boolean;
  };
  projects: Array<{ id: string; name: string; status: string }>;
  websites: Array<{ id: string; name: string; status: string }>;
  notifications: Array<{ id: string; title: string; body: string; created_at: string }>;
  counts: { openRevisions: number; clientApprovals: number };
  notice: string;
};

export function PortalOverviewView() {
  const [data, setData] = React.useState<Overview | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/v1/portal/overview");
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Failed to load");
      setData(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return <ErrorState title="Portal error" description={error} onRetry={() => void load()} />;
  }

  return (
    <Stack spacing={3}>
      <PageHeader
        title={data?.client.displayName || "Your workspace"}
        description="Track project progress, submit content, review previews, and approve versions. Agency settings and credentials are never shown here."
      />

      {data ? (
        <Alert severity="info">{data.notice}</Alert>
      ) : null}

      <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
        <SectionCard title="Projects">
          {!data?.projects.length ? (
            <EmptyState title="No projects yet" description="Your agency will assign projects here." />
          ) : (
            <Stack spacing={1}>
              {data.projects.map((p) => (
                <Box key={p.id} sx={{ display: "flex", gap: 1, alignItems: "center" }}>
                  <Typography variant="body2" sx={{ flex: 1 }}>
                    <Link href="/portal/progress">{p.name}</Link>
                  </Typography>
                  <StatusChip status={p.status} />
                </Box>
              ))}
            </Stack>
          )}
        </SectionCard>
        <SectionCard title="At a glance">
          <Stack spacing={1}>
            <Typography variant="body2">
              Websites: {data?.websites.length ?? 0}
            </Typography>
            <Typography variant="body2">
              Open revisions: {data?.counts.openRevisions ?? 0}
            </Typography>
            <Typography variant="body2">
              Your approvals: {data?.counts.clientApprovals ?? 0}
            </Typography>
            <Chip
              size="small"
              label={
                data?.client.canPublish
                  ? "Publish policy: agency-authorised"
                  : "Publish: agency only"
              }
              variant="outlined"
            />
          </Stack>
        </SectionCard>
      </Stack>

      <SectionCard title="Recent notifications">
        {!data?.notifications.length ? (
          <EmptyState title="No notifications" description="Updates will appear here." />
        ) : (
          <Stack spacing={1}>
            {data.notifications.slice(0, 5).map((n) => (
              <Box key={n.id}>
                <Typography variant="subtitle2">{n.title}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {n.body}
                </Typography>
              </Box>
            ))}
          </Stack>
        )}
      </SectionCard>
    </Stack>
  );
}
