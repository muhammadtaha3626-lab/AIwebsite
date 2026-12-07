"use client";

import * as React from "react";
import { Alert, Button, Stack, Typography } from "@mui/material";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";

type PreviewBundle = {
  websites: Array<{
    id: string;
    name: string;
    status: string;
    previewAvailable: boolean;
  }>;
  grants: Array<{ id: string; websiteId: string; expiresAt: string }>;
  notice: string;
};

export function PortalPreviewsView() {
  const [data, setData] = React.useState<PreviewBundle | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [link, setLink] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/v1/portal/previews");
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error?.message ?? "Failed");
    setData(body);
  }, []);

  React.useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : "Failed"));
  }, [load]);

  const issue = async (websiteId: string) => {
    setError(null);
    try {
      const res = await fetch("/api/v1/portal/previews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ websiteId }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Failed");
      setLink(body.previewPath);
      setNotice("Secure time-limited preview grant issued.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Website previews"
        description="Confidential staging previews require a secure grant. Public unrestricted access is blocked."
      />
      {data?.notice ? <Alert severity="info">{data.notice}</Alert> : null}
      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)}>
          {notice}
          {link ? (
            <Typography variant="body2" sx={{ mt: 1 }}>
              <a href={link}>Open secure preview</a>
            </Typography>
          ) : null}
        </Alert>
      ) : null}
      {error ? (
        <ErrorState title="Previews error" description={error} onRetry={() => void load()} />
      ) : null}

      <SectionCard title="Your websites">
        {!data?.websites.length ? (
          <EmptyState title="No websites" description="Previews appear when websites are ready." />
        ) : (
          <Stack spacing={1}>
            {data.websites.map((w) => (
              <Stack
                key={w.id}
                direction={{ xs: "column", sm: "row" }}
                spacing={1}
                alignItems={{ sm: "center" }}
                sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}
              >
                <Typography sx={{ flex: 1 }}>{w.name}</Typography>
                <StatusChip status={w.status} />
                <Button size="small" variant="outlined" onClick={() => void issue(w.id)}>
                  Request secure preview
                </Button>
              </Stack>
            ))}
          </Stack>
        )}
      </SectionCard>
    </Stack>
  );
}
