"use client";

import * as React from "react";
import { Stack, Typography } from "@mui/material";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";

export function PortalVersionsView() {
  const [approved, setApproved] = React.useState<{
    approvals: Array<{ id: string; website_version_id: string; content_hash: string; created_at: string }>;
    versions: Array<{ id: string; version_number: number; content_hash: string; created_at: string }>;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/v1/portal/versions/approved");
        const body = await res.json();
        if (!res.ok) throw new Error(body?.error?.message ?? "Failed");
        setApproved(body);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed");
      }
    })();
  }, []);

  if (error) {
    return <ErrorState title="Versions error" description={error} />;
  }

  const versions = approved?.versions ?? [];

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Approved versions"
        description="Versions you have approved. Snapshots are immutable; later feedback does not rewrite history."
      />
      <SectionCard title="History">
        {!versions.length ? (
          <EmptyState
            title="No approved versions"
            description="Approve a version from the Approvals page to see it here."
          />
        ) : (
          <Stack spacing={1}>
            {versions.map((v) => (
              <Stack
                key={v.id}
                direction="row"
                spacing={1}
                alignItems="center"
                sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}
              >
                <StatusChip status="approved" />
                <Typography variant="body2" sx={{ flex: 1 }}>
                  v{v.version_number} · {new Date(v.created_at).toLocaleString()}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {v.content_hash.slice(0, 12)}…
                </Typography>
              </Stack>
            ))}
          </Stack>
        )}
      </SectionCard>
    </Stack>
  );
}
