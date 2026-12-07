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
  StatusChip,
} from "@/components/ui";

export function PortalRevisionsView() {
  const [versions, setVersions] = React.useState<
    Array<{ id: string; version_number: number }>
  >([]);
  const [items, setItems] = React.useState<
    Array<{ id: string; summary: string; status: string; created_at: string }>
  >([]);
  const [versionId, setVersionId] = React.useState("");
  const [summary, setSummary] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const [vRes, rRes] = await Promise.all([
      fetch("/api/v1/portal/versions"),
      fetch("/api/v1/portal/revision-requests"),
    ]);
    const vBody = await vRes.json();
    const rBody = await rRes.json();
    if (!vRes.ok) throw new Error(vBody?.error?.message ?? "Failed");
    if (!rRes.ok) throw new Error(rBody?.error?.message ?? "Failed");
    setVersions(vBody.items ?? []);
    setItems(rBody.items ?? []);
  }, []);

  React.useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : "Failed"));
  }, [load]);

  const submit = async () => {
    setError(null);
    try {
      const res = await fetch("/api/v1/portal/revision-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ websiteVersionId: versionId, summary }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed");
      setNotice("Revision request submitted.");
      setSummary("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Revision requests"
        description="Request changes against a specific website version."
      />
      {error ? (
        <ErrorState title="Revisions error" description={error} onRetry={() => void load()} />
      ) : null}
      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <SectionCard title="New request">
        <Stack spacing={2}>
          <FormControl fullWidth size="small">
            <InputLabel id="rev-ver">Version</InputLabel>
            <Select
              labelId="rev-ver"
              label="Version"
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
            label="Summary"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            fullWidth
            multiline
            minRows={3}
          />
          <Button
            variant="contained"
            disabled={!versionId || !summary}
            onClick={() => void submit()}
          >
            Submit request
          </Button>
        </Stack>
      </SectionCard>

      <SectionCard title="Requests">
        {!items.length ? (
          <EmptyState title="No requests" description="Revision requests appear here." />
        ) : (
          <Stack spacing={1}>
            {items.map((i) => (
              <Stack
                key={i.id}
                direction="row"
                spacing={1}
                alignItems="center"
                sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}
              >
                <StatusChip status={i.status} />
                <span>{i.summary}</span>
              </Stack>
            ))}
          </Stack>
        )}
      </SectionCard>
    </Stack>
  );
}
