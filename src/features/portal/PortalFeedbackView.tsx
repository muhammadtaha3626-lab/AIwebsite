"use client";

import * as React from "react";
import {
  Alert,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
} from "@mui/material";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
} from "@/components/ui";

export function PortalFeedbackView() {
  const [versions, setVersions] = React.useState<
    Array<{ id: string; version_number: number; content_hash: string }>
  >([]);
  const [items, setItems] = React.useState<
    Array<{ id: string; body: string; website_version_id: string | null; created_at: string }>
  >([]);
  const [versionId, setVersionId] = React.useState("");
  const [body, setBody] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const [vRes, fRes] = await Promise.all([
      fetch("/api/v1/portal/versions"),
      fetch("/api/v1/portal/feedback"),
    ]);
    const vBody = await vRes.json();
    const fBody = await fRes.json();
    if (!vRes.ok) throw new Error(vBody?.error?.message ?? "Failed");
    if (!fRes.ok) throw new Error(fBody?.error?.message ?? "Failed");
    setVersions(vBody.items ?? []);
    setItems(fBody.items ?? []);
  }, []);

  React.useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : "Failed"));
  }, [load]);

  const submit = async () => {
    setError(null);
    try {
      const res = await fetch("/api/v1/portal/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          websiteVersionId: versionId,
          body,
          subject: subject || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed");
      setNotice("Feedback submitted for the selected version.");
      setBody("");
      setSubject("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Feedback"
        description="Feedback is always associated with a specific website version."
      />
      {error ? (
        <ErrorState title="Feedback error" description={error} onRetry={() => void load()} />
      ) : null}
      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <SectionCard title="Submit feedback">
        <Stack spacing={2}>
          <FormControl fullWidth size="small">
            <InputLabel id="fb-ver">Website version</InputLabel>
            <Select
              labelId="fb-ver"
              label="Website version"
              value={versionId}
              onChange={(e) => setVersionId(String(e.target.value))}
            >
              {versions.map((v) => (
                <MenuItem key={v.id} value={v.id}>
                  v{v.version_number}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label="Subject"
            size="small"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            fullWidth
          />
          <TextField
            label="Feedback"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            fullWidth
            multiline
            minRows={4}
          />
          <Button
            variant="contained"
            disabled={!versionId || !body}
            onClick={() => void submit()}
          >
            Send feedback
          </Button>
        </Stack>
      </SectionCard>

      <SectionCard title="Your feedback">
        {!items.length ? (
          <EmptyState title="No feedback yet" description="Submitted feedback appears here." />
        ) : (
          <Stack spacing={1}>
            {items.map((i) => (
              <Stack key={i.id} sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>
                {i.body}
              </Stack>
            ))}
          </Stack>
        )}
      </SectionCard>
    </Stack>
  );
}
