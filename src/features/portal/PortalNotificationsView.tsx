"use client";

import * as React from "react";
import { Button, Stack, Typography } from "@mui/material";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";

type Notification = {
  id: string;
  kind: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
  link_path: string | null;
};

export function PortalNotificationsView() {
  const [items, setItems] = React.useState<Notification[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/v1/portal/notifications");
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error?.message ?? "Failed");
    setItems(body.items ?? []);
  }, []);

  React.useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : "Failed"));
  }, [load]);

  const markRead = async (id: string) => {
    await fetch("/api/v1/portal/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationId: id }),
    });
    await load();
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Notifications"
        description="Client-facing updates only — never workflow logs, credentials, or other clients' data."
      />
      {error ? (
        <ErrorState title="Notifications error" description={error} onRetry={() => void load()} />
      ) : null}
      <SectionCard title="Inbox">
        {!items.length ? (
          <EmptyState title="All caught up" description="No notifications." />
        ) : (
          <Stack spacing={1}>
            {items.map((n) => (
              <Stack
                key={n.id}
                spacing={0.5}
                sx={{ py: 1.5, borderBottom: 1, borderColor: "divider" }}
              >
                <Stack direction="row" spacing={1} alignItems="center">
                  <StatusChip status={n.kind} />
                  <Typography variant="subtitle2" sx={{ flex: 1 }}>
                    {n.title}
                  </Typography>
                  {!n.read_at ? (
                    <Button size="small" onClick={() => void markRead(n.id)}>
                      Mark read
                    </Button>
                  ) : null}
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {n.body}
                </Typography>
              </Stack>
            ))}
          </Stack>
        )}
      </SectionCard>
    </Stack>
  );
}
