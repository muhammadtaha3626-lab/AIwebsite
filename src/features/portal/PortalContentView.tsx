"use client";

import * as React from "react";
import {
  Alert,
  Button,
  Stack,
  Tab,
  Tabs,
  TextField,
} from "@mui/material";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
} from "@/components/ui";

export function PortalContentView() {
  const [tab, setTab] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [items, setItems] = React.useState<Array<{ id: string; title: string | null; body: string; kind: string }>>([]);
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [url, setUrl] = React.useState("");

  const endpoints = [
    "/api/v1/portal/content",
    "/api/v1/portal/testimonials",
    "/api/v1/portal/references",
  ] as const;

  const load = React.useCallback(async () => {
    const res = await fetch(endpoints[tab]!);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message ?? "Failed");
    setItems(data.items ?? []);
  }, [tab]);

  React.useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : "Failed"));
  }, [load]);

  const submit = async () => {
    setError(null);
    try {
      const payload =
        tab === 2
          ? { title: title || null, url, notes: body || null }
          : { title: title || null, body };
      const res = await fetch(endpoints[tab]!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Submit failed");
      setNotice("Submission received.");
      setTitle("");
      setBody("");
      setUrl("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Submit failed");
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Content & references"
        description="Submit website copy, testimonials, and reference websites. Everything is associated with your organisation ID."
      />
      {error ? <ErrorState title="Error" description={error} onRetry={() => void load()} /> : null}
      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable">
        <Tab label="Website content" />
        <Tab label="Testimonials" />
        <Tab label="Reference sites" />
      </Tabs>

      <SectionCard title="New submission">
        <Stack spacing={2}>
          <TextField
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            fullWidth
            size="small"
          />
          {tab === 2 ? (
            <TextField
              label="URL"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              fullWidth
              size="small"
              required
            />
          ) : null}
          <TextField
            label={tab === 2 ? "Notes" : "Content"}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            fullWidth
            multiline
            minRows={4}
          />
          <Button variant="contained" onClick={() => void submit()}>
            Submit
          </Button>
        </Stack>
      </SectionCard>

      <SectionCard title="Submitted">
        {!items.length ? (
          <EmptyState title="Nothing yet" description="Submissions appear here." />
        ) : (
          <Stack spacing={1.5}>
            {items.map((i) => (
              <Stack key={i.id} spacing={0.5} sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>
                <strong>{i.title || i.kind}</strong>
                <span>{i.body}</span>
              </Stack>
            ))}
          </Stack>
        )}
      </SectionCard>
    </Stack>
  );
}
